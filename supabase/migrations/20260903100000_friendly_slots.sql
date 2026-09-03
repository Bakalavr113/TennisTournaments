-- ============================================================================
-- Товариський матч зі СЛОТАМИ гравців (як у макеті):
--   • моя сторона (я + партнер для парного) і сторона суперників,
--     кожен слот або зайнятий гравцем, або вільний
--   • matches.is_open тепер = «публічний» (видно на дошці); приєднання завжди
--     через запит, який підтверджує хост
--   • matches.duration_minutes — 60 / 90 / 120
--   • create_friendly(...) приймає партнера і суперників, будь-хто може бути null
--   • add_friendly_player(match, user, side) — хост кличе гравця в конкретний слот
--   • respond_friendly_join сажає охочого в перший вільний слот
--   • матч стає 'scheduled', коли всі слоти зайняті й усі запрошення підтверджені
-- ============================================================================

alter table public.matches
  add column duration_minutes int check (duration_minutes in (60, 90, 120));

/** Скільки учасників має бути на одній стороні цього матчу. */
create or replace function private.side_capacity(p_match public.matches)
returns int language sql immutable set search_path = '' as $$
  select case when exists (
    select 1 from public.participants pa
    where pa.id = p_match.side1_id and pa.kind = 'pair'
  ) then 2 else 1 end
$$;

/** Вільних слотів у матчі (гостьова сторона вважається повною). */
create or replace function private.free_slots(p_match public.matches)
returns int language plpgsql stable set search_path = '' as $$
declare cap int; filled int; guest boolean;
begin
  cap := private.side_capacity(p_match);
  guest := p_match.side2_id is not null
    and not exists (select 1 from public.participant_members where participant_id = p_match.side2_id);
  select count(*) into filled from public.participant_members
    where participant_id in (p_match.side1_id, p_match.side2_id);
  if guest then return greatest(0, cap - filled); end if;
  return greatest(0, cap * 2 - filled);
end; $$;

/** Матч готовий, коли немає вільних слотів і немає незакритих запрошень. */
create or replace function private.friendly_try_schedule(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.matches%rowtype;
begin
  select * into m from public.matches where id = p_match_id;
  if m.status <> 'pending' then return; end if;
  if private.free_slots(m) > 0 then return; end if;
  if exists (select 1 from public.friendly_requests
             where match_id = m.id and kind = 'invite' and status = 'pending') then
    return;
  end if;
  update public.matches
    set status = 'scheduled',
        deadline_at = greatest(now(), coalesce(scheduled_at, now())) + interval '72 hours'
    where id = m.id;
end; $$;

-- ===== створення ============================================================
create or replace function public.create_friendly(
  p_doubles boolean default false,
  p_open boolean default true,
  p_rated boolean default true,
  p_note text default null,
  p_location text default null,
  p_court int default null,
  p_scheduled_at timestamptz default null,
  p_duration int default null,
  p_level_min int default null,
  p_level_max int default null,
  p_partner uuid default null,
  p_opponent uuid default null,
  p_opponent2 uuid default null,
  p_guest boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  kind public.participant_kind := case when p_doubles then 'pair' else 'single' end;
  s1 uuid; s2 uuid; mid uuid;
  invitees uuid[] := array[]::uuid[];
  u uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if p_level_min is not null and p_level_max is not null and p_level_min > p_level_max then
    raise exception 'invalid level range';
  end if;
  if p_guest and (p_partner is not null or p_opponent is not null or p_opponent2 is not null) then
    raise exception 'guest side takes no players';
  end if;
  if not p_doubles and p_opponent2 is not null then raise exception 'singles has one opponent'; end if;

  invitees := array_remove(array[p_partner, p_opponent, p_opponent2], null);
  if array_length(invitees, 1) is not null
     and array_length(array(select distinct x from unnest(invitees || uid) x), 1)
         <> array_length(invitees, 1) + 1 then
    raise exception 'players must be distinct';
  end if;
  foreach u in array invitees loop
    if exists (select 1 from public.profiles p where p.id = u and p.is_banned)
       or not exists (select 1 from public.profiles p where p.id = u and p.is_onboarding_finished) then
      raise exception 'player not found';
    end if;
  end loop;

  -- моя сторона (партнер отримує запрошення, слот доти вільний)
  insert into public.participants (tournament_id, kind) values (null, kind) returning id into s1;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain');
  if p_partner is not null then
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (s1, null, p_partner, 'player');
  end if;

  -- сторона суперників
  if p_guest then
    insert into public.participants (tournament_id, kind, name) values (null, kind, 'Гравець')
    returning id into s2;
  elsif p_opponent is not null or p_opponent2 is not null then
    insert into public.participants (tournament_id, kind) values (null, kind) returning id into s2;
    if p_opponent is not null then
      insert into public.participant_members (participant_id, tournament_id, user_id, role)
      values (s2, null, p_opponent, 'captain');
    end if;
    if p_opponent2 is not null then
      insert into public.participant_members (participant_id, tournament_id, user_id, role)
      values (s2, null, p_opponent2, case when p_opponent is null then 'captain' else 'player' end);
    end if;
  end if;

  insert into public.matches
    (tournament_id, stage, round, position, side1_id, side2_id, status,
     level_min, level_max, note, location, court, scheduled_at, duration_minutes,
     is_open, rated, deadline_at)
  values
    (null, 'main', 1, 0, s1, s2,
     case when p_guest then 'scheduled' else 'pending' end::public.match_status,
     p_level_min, p_level_max, nullif(trim(p_note), ''), nullif(trim(p_location), ''),
     p_court, p_scheduled_at, p_duration,
     case when p_guest then null else p_open end,
     case when p_guest then false else p_rated end,
     case when p_guest
          then greatest(now(), coalesce(p_scheduled_at, now())) + interval '72 hours' end)
  returning id into mid;

  foreach u in array invitees loop
    insert into public.friendly_requests (match_id, user_id, requested_by, kind)
    values (mid, u, uid, 'invite');
    perform private.notify(u, 'request', 'friendly_invite', null, mid,
      jsonb_build_object('proposed_by', uid));
  end loop;
  return mid;
end; $$;
revoke execute on function public.create_friendly(boolean, boolean, boolean, text, text, int, timestamptz, int, int, int, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.create_friendly(boolean, boolean, boolean, text, text, int, timestamptz, int, int, int, uuid, uuid, uuid, boolean) to authenticated;
drop function if exists public.create_friendly(text, boolean, boolean, text, text, int, timestamptz, int, int, uuid, uuid, uuid);

-- ===== хост додає гравця у конкретний слот ==================================
create or replace function public.add_friendly_player(p_match_id uuid, p_user uuid, p_side int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  target uuid;
  cap int;
  lvl int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  if m.status not in ('pending', 'scheduled') then raise exception 'match is closed'; end if;
  if not exists (select 1 from private.members_of(m.side1_id) s where s = uid) then
    raise exception 'not allowed';
  end if;
  if p_side not in (1, 2) then raise exception 'bad side'; end if;
  if p_user is null or exists (
    select 1 from public.participant_members
    where participant_id in (m.side1_id, m.side2_id) and user_id = p_user
  ) then raise exception 'invalid player'; end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_banned)
     or not exists (select 1 from public.profiles p where p.id = p_user and p.is_onboarding_finished) then
    raise exception 'player not found';
  end if;
  if p_side = 2 and (m.level_min is not null or m.level_max is not null) then
    select level_singles into lvl from public.profiles where id = p_user;
    if lvl is null or lvl < coalesce(m.level_min, 1) or lvl > coalesce(m.level_max, 7) then
      raise exception 'level out of range';
    end if;
  end if;

  cap := private.side_capacity(m);
  if p_side = 1 then
    target := m.side1_id;
  else
    target := m.side2_id;
    if target is null then
      insert into public.participants (tournament_id, kind)
      values (null, (select kind from public.participants where id = m.side1_id))
      returning id into target;
      update public.matches set side2_id = target where id = m.id;
    end if;
  end if;
  if (select count(*) from public.participant_members where participant_id = target) >= cap then
    raise exception 'side is full';
  end if;

  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (target, null, p_user,
          case when exists (select 1 from public.participant_members where participant_id = target)
               then 'player' else 'captain' end);
  insert into public.friendly_requests (match_id, user_id, requested_by, kind)
  values (m.id, p_user, uid, 'invite');
  perform private.notify(p_user, 'request', 'friendly_invite', null, m.id,
    jsonb_build_object('proposed_by', uid));
end; $$;
revoke execute on function public.add_friendly_player(uuid, uuid, int) from public, anon;
grant execute on function public.add_friendly_player(uuid, uuid, int) to authenticated;

-- ===== приєднання завжди через запит хостові ================================
create or replace function public.request_join_friendly(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  host uuid;
  rid uuid;
  lvl int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null or m.status <> 'pending' then
    raise exception 'match is not open';
  end if;
  if not coalesce(m.is_open, false) then raise exception 'match is private'; end if;
  if private.free_slots(m) = 0 then raise exception 'no free slots'; end if;
  if uid is null or exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if exists (select 1 from public.participant_members
             where participant_id in (m.side1_id, m.side2_id) and user_id = uid) then
    raise exception 'already in';
  end if;
  if m.level_min is not null or m.level_max is not null then
    select level_singles into lvl from public.profiles where id = uid;
    if lvl is null or lvl < coalesce(m.level_min, 1) or lvl > coalesce(m.level_max, 7) then
      raise exception 'level out of range';
    end if;
  end if;
  host := private.captain_of(m.side1_id);
  insert into public.friendly_requests (match_id, user_id, requested_by, kind)
  values (m.id, host, uid, 'join') returning id into rid;
  perform private.notify(host, 'request', 'friendly_join', null, m.id,
    jsonb_build_object('requested_by', uid, 'request_id', rid));
end; $$;

-- ===== хост підтверджує охочого → перший вільний слот =======================
create or replace function public.respond_friendly_join(p_request_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.friendly_requests%rowtype;
  m public.matches%rowtype;
  uid uuid := auth.uid();
  cap int;
  target uuid;
begin
  select * into r from public.friendly_requests where id = p_request_id for update;
  if not found or r.kind <> 'join' or r.status <> 'pending' or r.user_id is distinct from uid then
    raise exception 'nothing to respond';
  end if;
  select * into m from public.matches where id = r.match_id for update;

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null
      and payload->>'request_id' = r.id::text;

  if not p_accept then
    update public.friendly_requests set status = 'rejected' where id = r.id;
    perform private.notify(r.requested_by, 'info', 'friendly_declined', null, m.id,
      jsonb_build_object('responded_by', uid));
    return;
  end if;

  if private.free_slots(m) = 0 then raise exception 'no free slots'; end if;
  cap := private.side_capacity(m);
  -- спершу сторона суперників, потім вільне місце в моїй команді
  target := null;
  if m.side2_id is null then
    insert into public.participants (tournament_id, kind)
    values (null, (select kind from public.participants where id = m.side1_id))
    returning id into target;
    update public.matches set side2_id = target where id = m.id;
  elsif (select count(*) from public.participant_members where participant_id = m.side2_id) < cap then
    target := m.side2_id;
  elsif (select count(*) from public.participant_members where participant_id = m.side1_id) < cap then
    target := m.side1_id;
  end if;
  if target is null then raise exception 'no free slots'; end if;

  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (target, null, r.requested_by,
          case when exists (select 1 from public.participant_members where participant_id = target)
               then 'player' else 'captain' end);
  update public.friendly_requests set status = 'confirmed' where id = r.id;
  perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
    jsonb_build_object('responded_by', uid));
  perform private.friendly_try_schedule(m.id);
end; $$;

-- ===== згода/відмова на запрошення ==========================================
create or replace function public.respond_friendly_invite(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  r public.friendly_requests%rowtype;
  uid uuid := auth.uid();
  my_side uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  select * into r from public.friendly_requests
    where match_id = m.id and kind = 'invite' and user_id = uid and status = 'pending' for update;
  if not found then raise exception 'nothing to respond'; end if;

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null and user_id = uid;

  if p_accept then
    update public.friendly_requests set status = 'confirmed' where id = r.id;
    perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
      jsonb_build_object('responded_by', uid));
    perform private.friendly_try_schedule(m.id);
    return;
  end if;

  -- відмова: гравець просто звільняє свій слот, матч лишається
  update public.friendly_requests set status = 'rejected' where id = r.id;
  perform private.notify(r.requested_by, 'info', 'friendly_declined', null, m.id,
    jsonb_build_object('responded_by', uid));
  select participant_id into my_side from public.participant_members
    where participant_id in (m.side1_id, m.side2_id) and user_id = uid;
  if my_side is not null then
    delete from public.participant_members where participant_id = my_side and user_id = uid;
    -- порожня сторона суперників зникає, щоб матч знову шукав гравців
    if my_side = m.side2_id
       and not exists (select 1 from public.participant_members where participant_id = my_side) then
      update public.matches set side2_id = null where id = m.id;
      delete from public.participants where id = my_side;
    end if;
  end if;
  -- матч без жодного суперника і без запрошень лишається на дошці; приватний —
  -- лишається у власника, він може покликати іншого
end; $$;

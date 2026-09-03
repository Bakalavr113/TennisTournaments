-- ============================================================================
-- 1) Тривалість 1–12 годин (замість фіксованих 60/90/120).
-- 2) Немає окремого «режиму гостя»: якщо матч зіграно, а слот суперника ніхто
--    не зайняв — при внесенні рахунку сторона створюється як анонімний
--    «Гравець». У рейтинг така сторона не входить (recalc пропускає сторони
--    без учасників), решта логіки не змінюється.
-- ============================================================================

alter table public.matches drop constraint if exists matches_duration_minutes_check;
alter table public.matches
  add constraint matches_duration_minutes_check
  check (duration_minutes is null or (duration_minutes between 60 and 720 and duration_minutes % 30 = 0));

/** Дозаповнити відсутню сторону анонімним «Гравцем» (лише товариський матч). */
create or replace function private.friendly_fill_anonymous(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.matches%rowtype; s2 uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if m.tournament_id is not null or m.side2_id is not null then return; end if;
  insert into public.participants (tournament_id, kind, name)
  values (null, (select kind from public.participants where id = m.side1_id), 'Гравець')
  returning id into s2;
  update public.matches set side2_id = s2 where id = m.id;
end; $$;

/** Учасник товариського матчу вносить рахунок; вільні слоти стають «Гравцем». */
create or replace function public.submit_friendly_result(
  p_match_id uuid, p_i_won boolean, p_score text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  my_side uuid;
  winner uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  if m.status not in ('pending', 'scheduled') then raise exception 'match is closed'; end if;
  select participant_id into my_side from public.participant_members
    where participant_id in (m.side1_id, m.side2_id) and user_id = uid;
  if my_side is null then raise exception 'not allowed'; end if;

  -- нікого не знайшлося на другу сторону → анонімний «Гравець»
  perform private.friendly_fill_anonymous(m.id);
  select * into m from public.matches where id = m.id;
  update public.matches set status = 'scheduled' where id = m.id and status = 'pending';

  winner := case when p_i_won then my_side
                 when my_side = m.side1_id then m.side2_id else m.side1_id end;
  -- якщо на протилежній стороні нема кому підтверджувати — записуємо одразу,
  -- інакше йдемо звичайним шляхом «запропонував → суперник підтвердив»
  if exists (select 1 from public.participant_members
             where participant_id = case when my_side = m.side1_id then m.side2_id else m.side1_id end) then
    perform public.propose_match_result(m.id, winner, p_score);
  else
    perform set_config('app.internal', 'on', true);
    perform public.submit_match_result(m.id, winner, p_score);
    perform set_config('app.internal', 'off', true);
  end if;
end; $$;
revoke execute on function public.submit_friendly_result(uuid, boolean, text) from public, anon;
grant execute on function public.submit_friendly_result(uuid, boolean, text) to authenticated;

-- створення без окремого режиму гостя: p_guest більше не потрібен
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
  p_opponent2 uuid default null)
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

  insert into public.participants (tournament_id, kind) values (null, kind) returning id into s1;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain');
  if p_partner is not null then
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (s1, null, p_partner, 'player');
  end if;

  if p_opponent is not null or p_opponent2 is not null then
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
     level_min, level_max, note, location, court, scheduled_at, duration_minutes, is_open, rated)
  values
    (null, 'main', 1, 0, s1, s2, 'pending',
     p_level_min, p_level_max, nullif(trim(p_note), ''), nullif(trim(p_location), ''),
     p_court, p_scheduled_at, p_duration, p_open, p_rated)
  returning id into mid;

  foreach u in array invitees loop
    insert into public.friendly_requests (match_id, user_id, requested_by, kind)
    values (mid, u, uid, 'invite');
    perform private.notify(u, 'request', 'friendly_invite', null, mid,
      jsonb_build_object('proposed_by', uid));
  end loop;
  return mid;
end; $$;
revoke execute on function public.create_friendly(boolean, boolean, boolean, text, text, int, timestamptz, int, int, int, uuid, uuid, uuid) from public, anon;
grant execute on function public.create_friendly(boolean, boolean, boolean, text, text, int, timestamptz, int, int, int, uuid, uuid, uuid) to authenticated;
drop function if exists public.create_friendly(boolean, boolean, boolean, text, text, int, timestamptz, int, int, int, uuid, uuid, uuid, boolean);
drop function if exists public.create_guest_match();

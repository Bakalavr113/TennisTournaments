-- ============================================================================
-- Єдине створення товариського матчу: один RPC на всі варіанти, щоб екран
-- створення був однією формою (без степера і без окремих модалок).
--   p_mode: 'seek'    — шукаю суперника (дошка; p_open = відкритий/за запитом)
--           'invite'  — конкретний гравець (приватно, чекає згоди)
--           'guest'   — суперник поза системою (одразу scheduled, без рейтингу)
--           'doubles' — я + партнер vs двоє (три запрошення, згода всіх)
-- Усі варіанти несуть однакові поля івенту: час, клуб, корт, опис, рівні, rated.
-- ============================================================================

create or replace function public.create_friendly(
  p_mode text,
  p_open boolean default true,
  p_rated boolean default true,
  p_note text default null,
  p_location text default null,
  p_court int default null,
  p_scheduled_at timestamptz default null,
  p_level_min int default null,
  p_level_max int default null,
  p_opponent uuid default null,
  p_partner uuid default null,
  p_opponent2 uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  kind public.participant_kind := case when p_mode = 'doubles' then 'pair' else 'single' end;
  s1 uuid; s2 uuid; mid uuid;
  invitees uuid[];
  u uuid;
  note text := nullif(trim(p_note), '');
  loc text := nullif(trim(p_location), '');
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if p_mode not in ('seek', 'invite', 'guest', 'doubles') then raise exception 'bad mode'; end if;
  if p_level_min is not null and p_level_max is not null and p_level_min > p_level_max then
    raise exception 'invalid level range';
  end if;

  -- перевірка запрошених
  invitees := case p_mode
    when 'invite' then array[p_opponent]
    when 'doubles' then array[p_partner, p_opponent, p_opponent2]
    else array[]::uuid[] end;
  if array_position(invitees, null) is not null then raise exception 'players required'; end if;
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

  -- моя сторона
  insert into public.participants (tournament_id, kind) values (null, kind) returning id into s1;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain');
  if p_mode = 'doubles' then
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (s1, null, p_partner, 'player');
  end if;

  -- сторона суперника
  if p_mode = 'guest' then
    insert into public.participants (tournament_id, kind, name) values (null, 'single', 'Гравець')
    returning id into s2;
  elsif p_mode = 'invite' then
    insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (s2, null, p_opponent, 'captain');
  elsif p_mode = 'doubles' then
    insert into public.participants (tournament_id, kind) values (null, 'pair') returning id into s2;
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (s2, null, p_opponent, 'captain'), (s2, null, p_opponent2, 'player');
  end if;

  insert into public.matches
    (tournament_id, stage, round, position, side1_id, side2_id, status,
     level_min, level_max, note, location, court, scheduled_at, is_open, rated, deadline_at)
  values
    (null, 'main', 1, 0, s1, s2,
     case when p_mode = 'guest' then 'scheduled' else 'pending' end::public.match_status,
     p_level_min, p_level_max, note, loc, p_court, p_scheduled_at,
     case when p_mode = 'seek' then p_open else null end,
     -- гостьовий матч у рейтинг не входить (суперник невідомий)
     case when p_mode = 'guest' then false else p_rated end,
     case when p_mode = 'guest'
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
revoke execute on function public.create_friendly(text, boolean, boolean, text, text, int, timestamptz, int, int, uuid, uuid, uuid) from public, anon;
grant execute on function public.create_friendly(text, boolean, boolean, text, text, int, timestamptz, int, int, uuid, uuid, uuid) to authenticated;

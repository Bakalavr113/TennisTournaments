-- Івент може мати номер корту (клуб уже лежить у matches.location).
create or replace function public.create_friendly_event(
  p_open boolean,
  p_rated boolean default true,
  p_note text default null,
  p_location text default null,
  p_scheduled_at timestamptz default null,
  p_level_min int default null,
  p_level_max int default null,
  p_court int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s1 uuid; mid uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if p_level_min is not null and p_level_max is not null and p_level_min > p_level_max then
    raise exception 'invalid level range';
  end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s1;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain');
  insert into public.matches
    (tournament_id, stage, round, position, side1_id, status,
     level_min, level_max, note, location, court, scheduled_at, is_open, rated)
  values
    (null, 'main', 1, 0, s1, 'pending',
     p_level_min, p_level_max, nullif(trim(p_note), ''), nullif(trim(p_location), ''),
     p_court, p_scheduled_at, p_open, p_rated)
  returning id into mid;
  return mid;
end; $$;
revoke execute on function public.create_friendly_event(boolean, boolean, text, text, timestamptz, int, int, int) from public, anon;
grant execute on function public.create_friendly_event(boolean, boolean, text, text, timestamptz, int, int, int) to authenticated;

-- прибираємо попередню сигнатуру, щоб виклик не був неоднозначним
drop function if exists public.create_friendly_event(boolean, boolean, text, text, timestamptz, int, int);

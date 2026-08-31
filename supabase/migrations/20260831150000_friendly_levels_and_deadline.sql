-- ============================================================================
-- Friendly matches, step 3:
--   • level gate on open seeks: the host sets level_min/level_max («кошики»),
--     a joiner outside the range cannot ask in
--   • 72-hour score window: a confirmed friendly gets deadline_at = now()+72h;
--     the daily job reminds both sides (24h left) and finally expires the match
--     (deleted, никуди не рахується) if no result was recorded
-- ============================================================================

alter table public.matches
  add column level_min int check (level_min between 1 and 7),
  add column level_max int check (level_max between 1 and 7);

-- new signature (level range) → the old one must go to keep RPC resolution unambiguous
drop function public.create_friendly_match(uuid);
create or replace function public.create_friendly_match(
  p_opponent uuid default null, p_level_min int default null, p_level_max int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s1 uuid; s2 uuid; mid uuid;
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

  if p_opponent is null then
    insert into public.matches (tournament_id, stage, round, position, side1_id, status, level_min, level_max)
    values (null, 'main', 1, 0, s1, 'pending', p_level_min, p_level_max) returning id into mid;
    return mid;
  end if;

  if p_opponent = uid then raise exception 'invalid opponent'; end if;
  if exists (select 1 from public.profiles p where p.id = p_opponent and p.is_banned)
     or not exists (select 1 from public.profiles p where p.id = p_opponent and p.is_onboarding_finished) then
    raise exception 'opponent not found';
  end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s2, null, p_opponent, 'captain');
  insert into public.matches (tournament_id, stage, round, position, side1_id, side2_id, status)
  values (null, 'main', 1, 0, s1, s2, 'pending') returning id into mid;
  insert into public.friendly_requests (match_id, user_id, requested_by, kind)
  values (mid, p_opponent, uid, 'invite');
  perform private.notify(p_opponent, 'request', 'friendly_invite', null, mid,
    jsonb_build_object('proposed_by', uid));
  return mid;
end; $$;
revoke execute on function public.create_friendly_match(uuid, int, int) from public, anon;
grant execute on function public.create_friendly_match(uuid, int, int) to authenticated;

-- joiner must fit the level range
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
  if not found or m.tournament_id is not null or m.side2_id is not null or m.status <> 'pending' then
    raise exception 'match is not open';
  end if;
  if uid is null or exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if exists (select 1 from private.members_of(m.side1_id) s where s = uid) then
    raise exception 'own match';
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

-- a confirmed friendly opens the 72-hour score window
create or replace function public.respond_friendly_invite(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  r public.friendly_requests%rowtype;
  uid uuid := auth.uid();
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
    update public.matches set status = 'scheduled', deadline_at = now() + interval '72 hours' where id = m.id;
    perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
      jsonb_build_object('responded_by', uid));
  else
    perform private.notify(r.requested_by, 'info', 'friendly_declined', null, null,
      jsonb_build_object('responded_by', uid));
    delete from public.matches where id = m.id;
    delete from public.participants where id in (m.side1_id, m.side2_id);
  end if;
end; $$;

create or replace function public.respond_friendly_join(p_request_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.friendly_requests%rowtype;
  o public.friendly_requests%rowtype;
  m public.matches%rowtype;
  uid uuid := auth.uid();
  s2 uuid;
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

  if m.side2_id is not null or m.status <> 'pending' then raise exception 'match is not open'; end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s2, null, r.requested_by, 'captain');
  update public.matches set side2_id = s2, status = 'scheduled', deadline_at = now() + interval '72 hours'
    where id = m.id;
  update public.friendly_requests set status = 'confirmed' where id = r.id;
  perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
    jsonb_build_object('responded_by', uid));
  for o in select * from public.friendly_requests
           where match_id = m.id and kind = 'join' and status = 'pending' and id <> r.id loop
    update public.friendly_requests set status = 'rejected' where id = o.id;
    update public.notifications set resolved_at = now()
      where match_id = m.id and type = 'request' and resolved_at is null
        and payload->>'request_id' = o.id::text;
    perform private.notify(o.requested_by, 'info', 'friendly_declined', null, m.id,
      jsonb_build_object('responded_by', uid));
  end loop;
end; $$;

-- daily job: tournament deadlines as before + the friendly 72h window
create or replace function public.run_deadline_notifications()
returns int language plpgsql security definer set search_path = '' as $$
declare m record; member uuid; n int := 0;
begin
  -- tournament matches: remind 2 days ahead
  for m in
    select * from public.matches
    where tournament_id is not null
      and status = 'scheduled' and deadline_at is not null and deadline_reminded_at is null
      and deadline_at <= now() + interval '2 days' and deadline_at > now()
  loop
    for member in
      select * from private.members_of(m.side1_id)
      union select * from private.members_of(m.side2_id)
    loop
      perform private.notify(member, 'info', 'deadline_soon', m.tournament_id, m.id, jsonb_build_object('deadline_at', m.deadline_at));
    end loop;
    update public.matches set deadline_reminded_at = now() where id = m.id;
    n := n + 1;
  end loop;
  -- tournament matches: overdue → admins + players
  for m in
    select * from public.matches
    where tournament_id is not null
      and status = 'scheduled' and deadline_at is not null and overdue_notified_at is null and deadline_at < now()
  loop
    perform private.notify_admins('match_overdue', m.tournament_id, m.id, jsonb_build_object('deadline_at', m.deadline_at));
    for member in
      select * from private.members_of(m.side1_id)
      union select * from private.members_of(m.side2_id)
    loop
      perform private.notify(member, 'info', 'match_overdue', m.tournament_id, m.id, jsonb_build_object('deadline_at', m.deadline_at));
    end loop;
    update public.matches set overdue_notified_at = now() where id = m.id;
    n := n + 1;
  end loop;
  -- friendly: remind while less than a day is left on the 72h score window
  for m in
    select * from public.matches
    where tournament_id is null
      and status = 'scheduled' and deadline_at is not null and deadline_reminded_at is null
      and deadline_at <= now() + interval '24 hours' and deadline_at > now()
  loop
    for member in
      select * from private.members_of(m.side1_id)
      union select * from private.members_of(m.side2_id)
    loop
      perform private.notify(member, 'info', 'friendly_expiring', null, m.id, jsonb_build_object('deadline_at', m.deadline_at));
    end loop;
    update public.matches set deadline_reminded_at = now() where id = m.id;
    n := n + 1;
  end loop;
  -- friendly: window closed without a result → the match evaporates
  for m in
    select * from public.matches
    where tournament_id is null and status = 'scheduled' and deadline_at is not null and deadline_at < now()
  loop
    for member in
      select * from private.members_of(m.side1_id)
      union select * from private.members_of(m.side2_id)
    loop
      perform private.notify(member, 'info', 'friendly_expired', null, null, '{}'::jsonb);
    end loop;
    delete from public.matches where id = m.id;
    delete from public.participants where id in (m.side1_id, m.side2_id);
    n := n + 1;
  end loop;
  return n;
end; $$;
revoke execute on function public.run_deadline_notifications() from public, anon, authenticated;

-- ============================================================================
-- Participant abstraction, step M3 (see PLAN-participants.md): RPCs on sides.
--   • submit/propose/respond accept a participant id OR (legacy) a member's user
--     id as the winner — the old frontend keeps working unchanged
--   • final_place lives on participants; tournament_players mirrored until M5
--   • bracket progression writes side1_id/side2_id (M2 bridge derives player*)
--   • get_opponent_contact returns EVERY member of the opposing side
--   • pair-специфічний private.side_members(tournament, captain) → dropped,
--     replaced by private.members_of(participant)
-- Reserve triggers stay on tournament_players until the frontend registers
-- participants directly (M4) — the sync bridge keeps both in step meanwhile.
-- ============================================================================

/** All people behind a side. */
create or replace function private.members_of(p_participant uuid)
returns setof uuid language sql security definer set search_path = '' stable as $$
  select user_id from public.participant_members where participant_id = p_participant
$$;

/** Normalize "who won": a side id of this match, or (legacy) a user id of a member. */
create or replace function private.side_of(p_match public.matches, p_id uuid)
returns uuid language plpgsql security definer set search_path = '' stable as $$
begin
  if p_id is null then return null; end if;
  if p_id = p_match.side1_id or p_id = p_match.side2_id then return p_id; end if;
  if exists (select 1 from private.members_of(p_match.side1_id) s where s = p_id) then return p_match.side1_id; end if;
  if exists (select 1 from private.members_of(p_match.side2_id) s where s = p_id) then return p_match.side2_id; end if;
  return null;
end; $$;

/** 0 / 1 = which side of the match the user plays on, null = not a player. */
create or replace function private.player_side(p_match public.matches, p_uid uuid)
returns int language plpgsql security definer set search_path = '' stable as $$
begin
  if p_uid is null then return null; end if;
  if exists (select 1 from private.members_of(p_match.side1_id) s where s = p_uid) then return 0; end if;
  if exists (select 1 from private.members_of(p_match.side2_id) s where s = p_uid) then return 1; end if;
  return null;
end; $$;

/** Final place of a side: participants + legacy mirror on tournament_players (until M5). */
create or replace function private.set_final_place(p_participant uuid, p_place int)
returns void language sql security definer set search_path = '' as $$
  update public.participants set final_place = p_place where id = p_participant;
  update public.tournament_players tp set final_place = p_place
  from public.participant_members pm
  where pm.participant_id = p_participant
    and tp.tournament_id = pm.tournament_id and tp.user_id = pm.user_id;
$$;

-- ===== result entry (admin / internal) =======================================
create or replace function public.submit_match_result(p_match_id uuid, p_winner uuid, p_score text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  m public.matches%rowtype;
  nxt public.matches%rowtype;
  cur public.matches%rowtype;
  uid uuid := auth.uid();
  winner_side uuid;
  loser_side uuid;
  total_rounds int;
  upper_size int;
  place_offset int := 0;
  incoming int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  if m.status <> 'scheduled' then raise exception 'match is not open for a result'; end if;
  winner_side := private.side_of(m, p_winner);
  if winner_side is null then raise exception 'winner must be one of the sides'; end if;
  if not ((select private.is_admin()) or coalesce(current_setting('app.internal', true), '') = 'on') then
    raise exception 'not allowed';
  end if;

  update public.matches set winner_side_id = winner_side, score = nullif(trim(p_score), ''), status = 'finished' where id = m.id;
  update public.match_result_proposals set status = 'confirmed', responded_by = uid, updated_at = now()
    where match_id = m.id and status = 'pending';
  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null;
  if m.stage = 'group' then return; end if;

  loser_side := case when winner_side = m.side1_id then m.side2_id else m.side1_id end;
  select max(round) into total_rounds from public.matches
    where tournament_id = m.tournament_id and stage = m.stage and placement_from is not distinct from m.placement_from;
  select count(*) * 2 into upper_size from public.matches where tournament_id = m.tournament_id and stage = 'main' and round = 1;
  if m.stage = 'lower' then
    place_offset := coalesce(m.placement_from - 1, upper_size);
  end if;

  if m.loser_to_match_id is not null then
    select * into cur from public.matches where id = m.loser_to_match_id for update;
    if cur.status <> 'pending' then raise exception 'placement match % is already closed', cur.id; end if;
    if m.loser_to_slot = 0 then
      update public.matches set side1_id = loser_side where id = cur.id;
    else
      update public.matches set side2_id = loser_side where id = cur.id;
    end if;
    select
      (select count(*) from public.matches where loser_to_match_id = cur.id)
      + (select count(*) from public.matches x where x.next_match_id = cur.id and (x.status <> 'walkover' or x.winner_side_id is not null))
      into incoming;
    select * into cur from public.matches where id = m.loser_to_match_id;
    if incoming = 1 then
      update public.matches set winner_side_id = loser_side, status = 'walkover' where id = cur.id;
      if cur.next_match_id is not null then
        if cur.position % 2 = 0 then
          update public.matches set side1_id = loser_side where id = cur.next_match_id;
        else
          update public.matches set side2_id = loser_side where id = cur.next_match_id;
        end if;
        select * into nxt from public.matches where id = cur.next_match_id;
        if nxt.side1_id is not null and nxt.side2_id is not null then
          update public.matches set status = 'scheduled' where id = nxt.id;
        end if;
      else
        perform private.set_final_place(loser_side, cur.placement_from);
      end if;
    elsif cur.side1_id is not null and cur.side2_id is not null then
      update public.matches set status = 'scheduled' where id = cur.id;
    end if;
  else
    perform private.set_final_place(loser_side, place_offset + power(2, total_rounds - m.round)::int + 1);
  end if;

  if m.next_match_id is not null then
    if m.position % 2 = 0 then
      update public.matches set side1_id = winner_side where id = m.next_match_id;
    else
      update public.matches set side2_id = winner_side where id = m.next_match_id;
    end if;
    select * into nxt from public.matches where id = m.next_match_id;
    if nxt.side1_id is not null and nxt.side2_id is not null then
      update public.matches set status = 'scheduled' where id = nxt.id;
    end if;
    return;
  end if;

  perform private.set_final_place(winner_side, place_offset + 1);
  if not exists (
    select 1 from public.matches x
    where x.tournament_id = m.tournament_id and x.stage <> 'group' and x.next_match_id is null and x.id <> m.id and x.winner_side_id is null
  ) then
    update public.tournaments set status = 'finished' where id = m.tournament_id;
  end if;
end;
$$;

-- ===== player flow: propose → opponent confirms ==============================
create or replace function public.propose_match_result(p_match_id uuid, p_winner uuid, p_score text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  t public.tournaments%rowtype;
  uid uuid := auth.uid();
  side int;
  winner_side uuid;
  opponent_side uuid;
  member uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.status <> 'active' or m.status <> 'scheduled' then raise exception 'match is not open for a result'; end if;
  winner_side := private.side_of(m, p_winner);
  if winner_side is null then raise exception 'winner must be one of the sides'; end if;
  side := private.player_side(m, uid);
  if side is null then raise exception 'not allowed'; end if;

  -- proposals still store a user id (the winner side's captain) until the frontend migrates (M4)
  insert into public.match_result_proposals (match_id, tournament_id, proposed_by, winner_id, score)
  values (m.id, m.tournament_id, uid, private.captain_of(winner_side), nullif(trim(p_score), ''))
  on conflict (match_id) do update
    set proposed_by = excluded.proposed_by, winner_id = excluded.winner_id, score = excluded.score,
        status = 'pending', responded_by = null, updated_at = now();

  -- one open request per match: supersede earlier ones
  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null;
  opponent_side := case when side = 0 then m.side2_id else m.side1_id end;
  for member in select * from private.members_of(opponent_side) loop
    perform private.notify(member, 'request', 'result_confirm', m.tournament_id, m.id,
      jsonb_build_object('winner_id', private.captain_of(winner_side), 'score', nullif(trim(p_score), ''), 'proposed_by', uid));
  end loop;
end; $$;

create or replace function public.respond_match_result(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  pr public.match_result_proposals%rowtype;
  uid uuid := auth.uid();
  my_side int;
  proposer_side int;
  member uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  select * into pr from public.match_result_proposals where match_id = m.id for update;
  if not found or pr.status <> 'pending' then raise exception 'nothing to confirm'; end if;
  my_side := private.player_side(m, uid);
  proposer_side := private.player_side(m, pr.proposed_by);
  if my_side is null or my_side = proposer_side then raise exception 'not allowed'; end if;

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null;

  if p_accept then
    perform set_config('app.internal', 'on', true);
    perform public.submit_match_result(m.id, pr.winner_id, pr.score);
    perform set_config('app.internal', 'off', true);
    update public.match_result_proposals set status = 'confirmed', responded_by = uid, updated_at = now() where match_id = m.id;
    for member in select * from private.members_of(case when proposer_side = 0 then m.side1_id else m.side2_id end) loop
      perform private.notify(member, 'info', 'result_confirmed', m.tournament_id, m.id,
        jsonb_build_object('winner_id', pr.winner_id, 'score', pr.score, 'responded_by', uid));
    end loop;
  else
    update public.match_result_proposals set status = 'rejected', responded_by = uid, updated_at = now() where match_id = m.id;
    for member in select * from private.members_of(case when proposer_side = 0 then m.side1_id else m.side2_id end) loop
      perform private.notify(member, 'info', 'result_rejected', m.tournament_id, m.id,
        jsonb_build_object('winner_id', pr.winner_id, 'score', pr.score, 'responded_by', uid));
    end loop;
    perform private.notify_admins('result_dispute', m.tournament_id, m.id,
      jsonb_build_object('winner_id', pr.winner_id, 'score', pr.score, 'proposed_by', pr.proposed_by, 'rejected_by', uid));
  end if;
end; $$;

-- ===== opponent contact: every member of the opposing side ==================
create or replace function public.get_opponent_contact(p_match_id uuid)
returns table (user_id uuid, first_name text, last_name text, phone text)
language plpgsql security definer set search_path = '' stable as $$
declare
  v_uid uuid := (select auth.uid());
  m public.matches%rowtype;
  my_side int;
  opp uuid;
begin
  select * into m from public.matches
    where id = p_match_id and status in ('pending', 'scheduled');
  if not found then raise exception 'no access to this contact'; end if;
  my_side := private.player_side(m, v_uid);
  if my_side is null then raise exception 'no access to this contact'; end if;
  opp := case when my_side = 0 then m.side2_id else m.side1_id end;
  return query
    select p.id, p.first_name, p.last_name, u.phone::text
    from private.members_of(opp) mem
    join public.profiles p on p.id = mem
    join auth.users u on u.id = p.id;
end; $$;

-- ===== schedule / deadline notifications via sides ===========================
create or replace function private.match_schedule_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member uuid;
begin
  if (new.scheduled_at is distinct from old.scheduled_at or new.court is distinct from old.court)
     and new.side1_id is not null and new.side2_id is not null
     and new.status in ('pending', 'scheduled') then
    for member in
      select * from private.members_of(new.side1_id)
      union select * from private.members_of(new.side2_id)
    loop
      perform private.notify(member, 'info', 'match_scheduled', new.tournament_id, new.id,
        jsonb_build_object('scheduled_at', new.scheduled_at, 'court', new.court));
    end loop;
  end if;
  return new;
end; $$;

create or replace function public.run_deadline_notifications()
returns int language plpgsql security definer set search_path = '' as $$
declare m record; member uuid; n int := 0;
begin
  for m in
    select * from public.matches
    where status = 'scheduled' and deadline_at is not null and deadline_reminded_at is null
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
  for m in
    select * from public.matches
    where status = 'scheduled' and deadline_at is not null and overdue_notified_at is null and deadline_at < now()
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
  return n;
end; $$;

-- match_set_deadline: readiness = both sides present
create or replace function private.match_set_deadline()
returns trigger language plpgsql security definer set search_path = '' as $$
declare days int; starts timestamptz;
begin
  if new.status = 'scheduled' and (tg_op = 'INSERT' or old.status is distinct from 'scheduled')
     and new.side1_id is not null and new.side2_id is not null and new.deadline_at is null then
    select round_deadline_days, starts_at into days, starts from public.tournaments where id = new.tournament_id;
    if days is not null and starts is null then
      new.deadline_at := date_trunc('day', now()) + make_interval(days => days + 1) - interval '1 second'; -- end of day N
    end if;
  end if;
  return new;
end; $$;

-- the sync bridge must fire BEFORE match_set_deadline (alphabetical order of
-- BEFORE triggers), so sides are already derived when readiness is checked
alter trigger match_sync_sides on public.matches rename to match_0_sync_sides;

-- the pair-era helper is fully superseded by members_of
drop function private.side_members(uuid, uuid);

-- advisors: cover the winner_side_id FK like side1/side2
create index matches_winner_side_idx on public.matches (winner_side_id);

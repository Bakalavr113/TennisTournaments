-- ============================================================================
-- Participant abstraction, step M5 (see PLAN-participants.md): the cleanup.
--   • roster writes move to participants: register_participant / join_participant /
--     leave_tournament RPCs (admin edits go straight through participants RLS)
--   • reserve logic on participants (capacity counts SIDES; a forming pair holds a slot)
--   • analytics views via participant_members — doubles finally count for BOTH players
--   • match_result_proposals.winner_id (user) → winner_side_id (participant)
--   • drop: matches.player1_id/player2_id/winner_id, the sync bridges,
--     tournament_players, tournament_pairs, participants.legacy_pair_id
-- ============================================================================

-- ===== roster RPCs ===========================================================

/** Register a side: self ([me]) while registration is open, or admin with explicit members. */
create or replace function public.register_participant(p_tournament uuid, p_user_ids uuid[] default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments%rowtype;
  uid uuid := auth.uid();
  uids uuid[] := coalesce(p_user_ids, array[uid]);
  admin boolean := (select private.is_admin());
  pid uuid;
  u uuid;
  k public.participant_kind;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if not found then raise exception 'tournament not found'; end if;
  if admin then
    if t.status not in ('draft', 'registration') then raise exception 'registration closed'; end if;
  else
    if t.status <> 'registration' then raise exception 'registration closed'; end if;
    if uids <> array[uid] then raise exception 'not allowed'; end if;
    if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
      raise exception 'not allowed';
    end if;
  end if;
  k := case when t.discipline = 'doubles' then 'pair' else 'single' end::public.participant_kind;
  if array_length(uids, 1) is null
     or array_length(uids, 1) > (case when k = 'pair' then 2 else 1 end) then
    raise exception 'invalid members';
  end if;
  foreach u in array uids loop
    if exists (select 1 from public.participant_members pm
               where pm.tournament_id = p_tournament and pm.user_id = u) then
      raise exception 'already registered';
    end if;
  end loop;
  insert into public.participants (tournament_id, kind) values (p_tournament, k) returning id into pid;
  foreach u in array uids loop
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (pid, p_tournament, u, case when u = uids[1] then 'captain' else 'player' end);
  end loop;
  return pid;
end; $$;
revoke execute on function public.register_participant(uuid, uuid[]) from public, anon;
grant execute on function public.register_participant(uuid, uuid[]) to authenticated;

/** Join an incomplete pair while registration is open. */
create or replace function public.join_participant(p_participant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  pa public.participants%rowtype;
  t public.tournaments%rowtype;
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into pa from public.participants where id = p_participant for update;
  if not found or pa.tournament_id is null then raise exception 'side not found'; end if;
  select * into t from public.tournaments where id = pa.tournament_id;
  if t.status <> 'registration' and not (select private.is_admin()) then
    raise exception 'registration closed';
  end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if pa.kind <> 'pair' then raise exception 'not a pair'; end if;
  if exists (select 1 from public.participant_members pm
             where pm.tournament_id = pa.tournament_id and pm.user_id = uid) then
    raise exception 'already registered';
  end if;
  if (select count(*) from public.participant_members where participant_id = pa.id) >= 2 then
    raise exception 'side is full';
  end if;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (pa.id, pa.tournament_id, uid, 'player');
end; $$;
revoke execute on function public.join_participant(uuid) from public, anon;
grant execute on function public.join_participant(uuid) to authenticated;

/** Leave a tournament while registration is open; an emptied side disappears. */
create or replace function public.leave_tournament(p_tournament uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.tournaments%rowtype;
  pid uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if not found then raise exception 'tournament not found'; end if;
  if t.status <> 'registration' and not (select private.is_admin()) then
    raise exception 'registration closed';
  end if;
  select participant_id into pid from public.participant_members
    where tournament_id = p_tournament and user_id = uid;
  if pid is null then raise exception 'not registered'; end if;
  delete from public.participant_members where participant_id = pid and user_id = uid;
  delete from public.participants p where p.id = pid
    and not exists (select 1 from public.participant_members pm where pm.participant_id = p.id);
end; $$;
revoke execute on function public.leave_tournament(uuid) from public, anon;
grant execute on function public.leave_tournament(uuid) to authenticated;

-- ===== reserve on participants (capacity counts SIDES) =======================
create or replace function private.pa_assign_reserve()
returns trigger language plpgsql security definer set search_path = '' as $$
declare max_p int; cnt int;
begin
  if new.tournament_id is null then return new; end if;
  select max_participants into max_p from public.tournaments where id = new.tournament_id;
  if max_p is null then new.is_reserve := false; return new; end if;
  select count(*) into cnt from public.participants
    where tournament_id = new.tournament_id and not is_reserve;
  new.is_reserve := cnt >= max_p;
  return new;
end; $$;
create trigger pa_assign_reserve before insert on public.participants
  for each row execute function private.pa_assign_reserve();

create or replace function private.pa_promote_reserve()
returns trigger language plpgsql security definer set search_path = '' as $$
declare max_p int; cnt int; next_id uuid; member uuid;
begin
  if old.is_reserve or old.tournament_id is null then return old; end if;
  select max_participants into max_p from public.tournaments where id = old.tournament_id;
  if max_p is null then return old; end if;
  select count(*) into cnt from public.participants
    where tournament_id = old.tournament_id and not is_reserve;
  if cnt < max_p then
    select id into next_id from public.participants
      where tournament_id = old.tournament_id and is_reserve
      order by registered_at limit 1;
    if next_id is not null then
      update public.participants set is_reserve = false where id = next_id;
      for member in select * from private.members_of(next_id) loop
        perform private.notify(member, 'info', 'reserve_promoted', old.tournament_id, null, '{}'::jsonb);
      end loop;
    end if;
  end if;
  return old;
end; $$;
create trigger pa_promote_reserve after delete on public.participants
  for each row execute function private.pa_promote_reserve();

-- ===== tournament lifecycle notifications via members ========================
create or replace function private.tournament_status_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.status = 'active' and old.status <> 'active' then
    for r in select pm.user_id from public.participants pa
             join public.participant_members pm on pm.participant_id = pa.id
             where pa.tournament_id = new.id and not pa.is_reserve loop
      perform private.notify(r.user_id, 'info', 'draw_generated', new.id, null, jsonb_build_object('format', new.format));
    end loop;
  elsif new.status = 'finished' and old.status <> 'finished' then
    for r in select pm.user_id, pa.final_place from public.participants pa
             join public.participant_members pm on pm.participant_id = pa.id
             where pa.tournament_id = new.id and not pa.is_reserve loop
      perform private.notify(r.user_id, 'info', 'tournament_finished', new.id, null,
        jsonb_build_object('final_place', r.final_place, 'prize_places', new.prize_places));
    end loop;
  end if;
  return new;
end; $$;

-- ===== proposals: the winner is a side ======================================
alter table public.match_result_proposals
  add column winner_side_id uuid references public.participants(id);
update public.match_result_proposals pr
  set winner_side_id = private.side_of(m, pr.winner_id)
  from public.matches m where m.id = pr.match_id;
delete from public.match_result_proposals where winner_side_id is null; -- orphans (side left the tournament)
alter table public.match_result_proposals
  alter column winner_side_id set not null;
alter table public.match_result_proposals drop column winner_id;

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

  insert into public.match_result_proposals (match_id, tournament_id, proposed_by, winner_side_id, score)
  values (m.id, m.tournament_id, uid, winner_side, nullif(trim(p_score), ''))
  on conflict (match_id) do update
    set proposed_by = excluded.proposed_by, winner_side_id = excluded.winner_side_id, score = excluded.score,
        status = 'pending', responded_by = null, updated_at = now();

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null;
  opponent_side := case when side = 0 then m.side2_id else m.side1_id end;
  for member in select * from private.members_of(opponent_side) loop
    -- payload keeps a USER id (the captain) — the notifications screen resolves names by user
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
    perform public.submit_match_result(m.id, pr.winner_side_id, pr.score);
    perform set_config('app.internal', 'off', true);
    update public.match_result_proposals set status = 'confirmed', responded_by = uid, updated_at = now() where match_id = m.id;
    for member in select * from private.members_of(case when proposer_side = 0 then m.side1_id else m.side2_id end) loop
      perform private.notify(member, 'info', 'result_confirmed', m.tournament_id, m.id,
        jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'responded_by', uid));
    end loop;
  else
    update public.match_result_proposals set status = 'rejected', responded_by = uid, updated_at = now() where match_id = m.id;
    for member in select * from private.members_of(case when proposer_side = 0 then m.side1_id else m.side2_id end) loop
      perform private.notify(member, 'info', 'result_rejected', m.tournament_id, m.id,
        jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'responded_by', uid));
    end loop;
    perform private.notify_admins('result_dispute', m.tournament_id, m.id,
      jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'proposed_by', pr.proposed_by, 'rejected_by', uid));
  end if;
end; $$;

-- ===== analytics views via participant_members ===============================
-- (drop + create: the column set changes shape; doubles now count for both players)
drop view public.user_stats;
create view public.user_stats with (security_invoker = true) as
select
  p.id as user_id,
  count(m.id) as matches_played,
  count(m.id) filter (where m.winner_side_id = pm.participant_id) as wins,
  count(m.id) filter (where m.winner_side_id is not null and m.winner_side_id <> pm.participant_id) as losses,
  count(distinct m.tournament_id) as tournaments_played
from public.profiles p
left join public.participant_members pm on pm.user_id = p.id
left join public.matches m
  on m.status in ('finished', 'walkover') and pm.participant_id in (m.side1_id, m.side2_id)
group by p.id;

drop view public.user_awards;
create view public.user_awards with (security_invoker = true) as
select
  pm.user_id,
  count(*) filter (where pa.final_place = 1) as gold,
  count(*) filter (where pa.final_place = 2) as silver,
  count(*) filter (where pa.final_place = 3) as bronze,
  count(*) filter (where pa.final_place > 3 and pa.final_place <= t.prize_places) as other_prizes
from public.participants pa
join public.participant_members pm on pm.participant_id = pa.id
join public.tournaments t on t.id = pa.tournament_id
where t.status = 'finished' and pa.final_place is not null
group by pm.user_id;

drop view public.user_stats_monthly;
create view public.user_stats_monthly with (security_invoker = true) as
select
  pm.user_id,
  date_trunc('month', m.created_at)::date as month,
  count(*)::int as matches,
  (count(*) filter (where m.winner_side_id = pm.participant_id))::int as wins
from public.matches m
join public.participant_members pm on pm.participant_id in (m.side1_id, m.side2_id)
where m.status in ('finished', 'walkover')
group by pm.user_id, date_trunc('month', m.created_at)::date;

drop view public.user_stats_by_level;
create view public.user_stats_by_level with (security_invoker = true) as
select
  pm.user_id,
  opp.level_singles as opponent_level,
  (count(*) filter (where m.winner_side_id = pm.participant_id))::int as wins,
  (count(*) filter (where m.winner_side_id is not null and m.winner_side_id <> pm.participant_id))::int as losses
from public.matches m
join public.participant_members pm on pm.participant_id in (m.side1_id, m.side2_id)
left join lateral (
  select user_id from public.participant_members
  where participant_id = case when pm.participant_id = m.side1_id then m.side2_id else m.side1_id end
  order by case role when 'captain' then 0 else 1 end, user_id limit 1
) cap on true
join public.profiles opp on opp.id = cap.user_id
where m.status in ('finished', 'walkover')
group by pm.user_id, opp.level_singles;

drop view public.user_recent_matches;
create view public.user_recent_matches with (security_invoker = true) as
select
  pm.user_id,
  m.id as match_id,
  m.created_at,
  m.score,
  (m.winner_side_id = pm.participant_id) as won,
  cap.user_id as opponent_id,
  op.first_name as opponent_first_name,
  op.last_name as opponent_last_name,
  t.title as tournament_title,
  op.level_singles as opponent_level,
  m.tournament_id,
  t.discipline,
  m.stage
from public.matches m
join public.participant_members pm on pm.participant_id in (m.side1_id, m.side2_id)
left join lateral (
  select user_id from public.participant_members
  where participant_id = case when pm.participant_id = m.side1_id then m.side2_id else m.side1_id end
  order by case role when 'captain' then 0 else 1 end, user_id limit 1
) cap on true
left join public.profiles op on op.id = cap.user_id
join public.tournaments t on t.id = m.tournament_id
where m.status in ('finished', 'walkover');

-- ===== drop the legacy world =================================================
drop trigger match_0_sync_sides on public.matches;
drop function private.match_sync_sides();
drop table public.tournament_players; -- takes tp_* triggers and policies with it
drop table public.tournament_pairs;
drop function private.tp_sync_insert();
drop function private.tp_sync_update();
drop function private.tp_sync_delete();
drop function private.tp_assign_reserve();
drop function private.tp_promote_reserve();
drop function private.tp_cleanup_pair();
drop function private.participant_of(uuid, uuid);

alter table public.matches
  drop column player1_id,
  drop column player2_id,
  drop column winner_id;
alter table public.matches
  add constraint matches_winner_is_side
  check (winner_side_id is null or winner_side_id = side1_id or winner_side_id = side2_id);

alter table public.participants drop column legacy_pair_id;

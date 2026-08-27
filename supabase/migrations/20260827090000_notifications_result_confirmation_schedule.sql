-- ============================================================================
-- Roadmap stage 2:
--   • notifications (requests that need an action / informational)
--   • result entry by a player → confirmation by the opponent → dispute to admins
--   • schedule notifications (time / court set on a match)
--   • multi-day mode: per-round deadlines, reminders, overdue alerts
-- ============================================================================

-- ===== notifications ========================================================
create type public.notification_type as enum ('request', 'info');

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type public.notification_type not null,
  kind text not null,                 -- result_confirm | result_confirmed | result_rejected | result_dispute |
                                      -- reserve_promoted | draw_generated | match_scheduled | tournament_finished |
                                      -- deadline_soon | match_overdue
  tournament_id uuid references public.tournaments(id) on delete cascade,
  match_id uuid references public.matches(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  resolved_at timestamptz             -- requests only: set when the action was taken (by anyone)
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_match_idx on public.notifications (match_id) where match_id is not null;

alter table public.notifications enable row level security;
create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete_own on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function private.notify(
  p_user uuid, p_type public.notification_type, p_kind text,
  p_tournament uuid, p_match uuid, p_payload jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, kind, tournament_id, match_id, payload)
  values (p_user, p_type, p_kind, p_tournament, p_match, coalesce(p_payload, '{}'::jsonb));
$$;

create or replace function private.notify_admins(
  p_kind text, p_tournament uuid, p_match uuid, p_payload jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, kind, tournament_id, match_id, payload)
  select id, 'request', p_kind, p_tournament, p_match, coalesce(p_payload, '{}'::jsonb)
  from public.profiles where role = 'admin';
$$;

/** All people behind a "side" of a match: the player, or every member of the captain's pair. */
create or replace function private.side_members(p_tournament uuid, p_captain uuid)
returns setof uuid language sql security definer set search_path = '' stable as $$
  select coalesce(tp2.user_id, p_captain)
  from (select 1) one
  left join public.tournament_players tp on tp.tournament_id = p_tournament and tp.user_id = p_captain
  left join public.tournament_players tp2 on tp2.tournament_id = p_tournament and tp2.pair_id = tp.pair_id and tp.pair_id is not null
$$;

/** 0 / 1 = which side of the match the user plays on (pair members count), null = not a player. */
create or replace function private.player_side(p_match public.matches, p_uid uuid)
returns int language plpgsql security definer set search_path = '' stable as $$
begin
  if p_uid is null then return null; end if;
  if p_uid = p_match.player1_id then return 0; end if;
  if p_uid = p_match.player2_id then return 1; end if;
  if exists (select 1 from private.side_members(p_match.tournament_id, p_match.player1_id) s where s = p_uid) then return 0; end if;
  if exists (select 1 from private.side_members(p_match.tournament_id, p_match.player2_id) s where s = p_uid) then return 1; end if;
  return null;
end; $$;

-- ===== result proposals ======================================================
create type public.proposal_status as enum ('pending', 'confirmed', 'rejected');

create table public.match_result_proposals (
  match_id uuid primary key references public.matches(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  proposed_by uuid not null references public.profiles(id) on delete cascade,
  winner_id uuid not null,
  score text,
  status public.proposal_status not null default 'pending',
  responded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.match_result_proposals enable row level security;
-- everyone may see that a result is awaiting confirmation (the bracket shows it); writes only via RPC
create policy proposals_select_all on public.match_result_proposals for select to anon, authenticated using (true);

-- submit_match_result: admins only from now on (or the confirmation RPC below). Also closes
-- any pending proposal / open requests for the match — an admin entry resolves a dispute.
create or replace function public.submit_match_result(p_match_id uuid, p_winner uuid, p_score text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  m public.matches%rowtype;
  t public.tournaments%rowtype;
  nxt public.matches%rowtype;
  uid uuid := auth.uid();
  loser uuid;
  total_rounds int;
  upper_size int;
  place_offset int := 0;
  incoming int;
  cur public.matches%rowtype;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if m.status <> 'scheduled' then raise exception 'match is not open for a result'; end if;
  if p_winner is distinct from m.player1_id and p_winner is distinct from m.player2_id then
    raise exception 'winner must be one of the players';
  end if;
  if not ((select private.is_admin()) or coalesce(current_setting('app.internal', true), '') = 'on') then
    raise exception 'not allowed';
  end if;

  update public.matches set winner_id = p_winner, score = nullif(trim(p_score), ''), status = 'finished' where id = m.id;
  update public.match_result_proposals set status = 'confirmed', responded_by = uid, updated_at = now()
    where match_id = m.id and status = 'pending';
  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null;
  if m.stage = 'group' then return; end if;

  loser := case when p_winner = m.player1_id then m.player2_id else m.player1_id end;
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
      update public.matches set player1_id = loser where id = cur.id;
    else
      update public.matches set player2_id = loser where id = cur.id;
    end if;
    select
      (select count(*) from public.matches where loser_to_match_id = cur.id)
      + (select count(*) from public.matches x where x.next_match_id = cur.id and (x.status <> 'walkover' or x.winner_id is not null))
      into incoming;
    select * into cur from public.matches where id = m.loser_to_match_id;
    if incoming = 1 then
      update public.matches set winner_id = loser, status = 'walkover' where id = cur.id;
      if cur.next_match_id is not null then
        if cur.position % 2 = 0 then
          update public.matches set player1_id = loser where id = cur.next_match_id;
        else
          update public.matches set player2_id = loser where id = cur.next_match_id;
        end if;
        select * into nxt from public.matches where id = cur.next_match_id;
        if nxt.player1_id is not null and nxt.player2_id is not null then
          update public.matches set status = 'scheduled' where id = nxt.id;
        end if;
      else
        update public.tournament_players tp set final_place = cur.placement_from
          where tp.tournament_id = m.tournament_id
            and (tp.user_id = loser or (tp.pair_id is not null and tp.pair_id = (
                  select pair_id from public.tournament_players where tournament_id = m.tournament_id and user_id = loser)));
      end if;
    elsif cur.player1_id is not null and cur.player2_id is not null then
      update public.matches set status = 'scheduled' where id = cur.id;
    end if;
  else
    update public.tournament_players tp
      set final_place = place_offset + power(2, total_rounds - m.round)::int + 1
      where tp.tournament_id = m.tournament_id
        and (tp.user_id = loser or (tp.pair_id is not null and tp.pair_id = (
              select pair_id from public.tournament_players where tournament_id = m.tournament_id and user_id = loser)));
  end if;

  if m.next_match_id is not null then
    if m.position % 2 = 0 then
      update public.matches set player1_id = p_winner where id = m.next_match_id;
    else
      update public.matches set player2_id = p_winner where id = m.next_match_id;
    end if;
    select * into nxt from public.matches where id = m.next_match_id;
    if nxt.player1_id is not null and nxt.player2_id is not null then
      update public.matches set status = 'scheduled' where id = nxt.id;
    end if;
    return;
  end if;

  update public.tournament_players tp
    set final_place = place_offset + 1
    where tp.tournament_id = m.tournament_id
      and (tp.user_id = p_winner or (tp.pair_id is not null and tp.pair_id = (
            select pair_id from public.tournament_players where tournament_id = m.tournament_id and user_id = p_winner)));
  if not exists (
    select 1 from public.matches x
    where x.tournament_id = m.tournament_id and x.stage <> 'group' and x.next_match_id is null and x.id <> m.id and x.winner_id is null
  ) then
    update public.tournaments set status = 'finished' where id = m.tournament_id;
  end if;
end;
$$;

/** A player of the match proposes the result; the other side gets a request to confirm. */
create or replace function public.propose_match_result(p_match_id uuid, p_winner uuid, p_score text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  t public.tournaments%rowtype;
  uid uuid := auth.uid();
  side int;
  opponent uuid;
  member uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.status <> 'active' or m.status <> 'scheduled' then raise exception 'match is not open for a result'; end if;
  if p_winner is distinct from m.player1_id and p_winner is distinct from m.player2_id then
    raise exception 'winner must be one of the players';
  end if;
  side := private.player_side(m, uid);
  if side is null then raise exception 'not allowed'; end if;

  insert into public.match_result_proposals (match_id, tournament_id, proposed_by, winner_id, score)
  values (m.id, m.tournament_id, uid, p_winner, nullif(trim(p_score), ''))
  on conflict (match_id) do update
    set proposed_by = excluded.proposed_by, winner_id = excluded.winner_id, score = excluded.score,
        status = 'pending', responded_by = null, updated_at = now();

  -- one open request per match: supersede earlier ones
  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null;
  opponent := case when side = 0 then m.player2_id else m.player1_id end;
  for member in select * from private.side_members(m.tournament_id, opponent) loop
    perform private.notify(member, 'request', 'result_confirm', m.tournament_id, m.id,
      jsonb_build_object('winner_id', p_winner, 'score', nullif(trim(p_score), ''), 'proposed_by', uid));
  end loop;
end; $$;
revoke execute on function public.propose_match_result(uuid, uuid, text) from public, anon;
grant execute on function public.propose_match_result(uuid, uuid, text) to authenticated;

/** The opponent confirms (→ result is recorded) or rejects (→ admins get a dispute request). */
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
    for member in select * from private.side_members(m.tournament_id, case when proposer_side = 0 then m.player1_id else m.player2_id end) loop
      perform private.notify(member, 'info', 'result_confirmed', m.tournament_id, m.id,
        jsonb_build_object('winner_id', pr.winner_id, 'score', pr.score, 'responded_by', uid));
    end loop;
  else
    update public.match_result_proposals set status = 'rejected', responded_by = uid, updated_at = now() where match_id = m.id;
    for member in select * from private.side_members(m.tournament_id, case when proposer_side = 0 then m.player1_id else m.player2_id end) loop
      perform private.notify(member, 'info', 'result_rejected', m.tournament_id, m.id,
        jsonb_build_object('winner_id', pr.winner_id, 'score', pr.score, 'responded_by', uid));
    end loop;
    perform private.notify_admins('result_dispute', m.tournament_id, m.id,
      jsonb_build_object('winner_id', pr.winner_id, 'score', pr.score, 'proposed_by', pr.proposed_by, 'rejected_by', uid));
  end if;
end; $$;
revoke execute on function public.respond_match_result(uuid, boolean) from public, anon;
grant execute on function public.respond_match_result(uuid, boolean) to authenticated;

-- ===== reserve promotion → tell the player ===================================
create or replace function private.tp_promote_reserve()
returns trigger language plpgsql security definer set search_path to '' as $$
declare max_p int; main_count int; next_user uuid; disc public.discipline_type;
begin
  if old.is_reserve then return old; end if;
  select max_participants, discipline into max_p, disc from public.tournaments where id = old.tournament_id;
  if max_p is null then return old; end if;
  if disc = 'doubles' then max_p := max_p * 2; end if;
  select count(*) into main_count from public.tournament_players
    where tournament_id = old.tournament_id and not is_reserve;
  if main_count < max_p then
    select user_id into next_user from public.tournament_players
      where tournament_id = old.tournament_id and is_reserve order by registered_at limit 1;
    if next_user is not null then
      update public.tournament_players set is_reserve = false
        where tournament_id = old.tournament_id and user_id = next_user;
      perform private.notify(next_user, 'info', 'reserve_promoted', old.tournament_id, null, '{}'::jsonb);
    end if;
  end if;
  return old;
end; $$;

-- ===== tournament lifecycle → participants ==================================
create or replace function private.tournament_status_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.status = 'active' and old.status <> 'active' then
    for r in select user_id from public.tournament_players where tournament_id = new.id and not is_reserve loop
      perform private.notify(r.user_id, 'info', 'draw_generated', new.id, null, jsonb_build_object('format', new.format));
    end loop;
  elsif new.status = 'finished' and old.status <> 'finished' then
    for r in select user_id, final_place from public.tournament_players where tournament_id = new.id and not is_reserve loop
      perform private.notify(r.user_id, 'info', 'tournament_finished', new.id, null,
        jsonb_build_object('final_place', r.final_place, 'prize_places', new.prize_places));
    end loop;
  end if;
  return new;
end; $$;
create trigger tournament_status_notify
  after update of status on public.tournaments
  for each row execute function private.tournament_status_notify();

-- ===== schedule: time / court set on a match → both sides ===================
create or replace function private.match_schedule_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member uuid;
begin
  if (new.scheduled_at is distinct from old.scheduled_at or new.court is distinct from old.court)
     and new.player1_id is not null and new.player2_id is not null
     and new.status in ('pending', 'scheduled') then
    for member in
      select * from private.side_members(new.tournament_id, new.player1_id)
      union select * from private.side_members(new.tournament_id, new.player2_id)
    loop
      perform private.notify(member, 'info', 'match_scheduled', new.tournament_id, new.id,
        jsonb_build_object('scheduled_at', new.scheduled_at, 'court', new.court));
    end loop;
  end if;
  return new;
end; $$;
create trigger match_schedule_notify
  after update of scheduled_at, court on public.matches
  for each row execute function private.match_schedule_notify();

-- ===== multi-day mode: per-round deadlines ==================================
alter table public.tournaments
  add column round_deadline_days int check (round_deadline_days between 1 and 60);
alter table public.matches
  add column deadline_at timestamptz,
  add column deadline_reminded_at timestamptz,
  add column overdue_notified_at timestamptz;

/** When a match becomes playable in a multi-day tournament with deadlines, stamp its deadline. */
create or replace function private.match_set_deadline()
returns trigger language plpgsql security definer set search_path = '' as $$
declare days int; starts timestamptz;
begin
  if new.status = 'scheduled' and (tg_op = 'INSERT' or old.status is distinct from 'scheduled')
     and new.player1_id is not null and new.player2_id is not null and new.deadline_at is null then
    select round_deadline_days, starts_at into days, starts from public.tournaments where id = new.tournament_id;
    if days is not null and starts is null then
      new.deadline_at := date_trunc('day', now()) + make_interval(days => days + 1) - interval '1 second'; -- end of day N
    end if;
  end if;
  return new;
end; $$;
create trigger match_set_deadline
  before insert or update of status on public.matches
  for each row execute function private.match_set_deadline();

/** Daily job: remind both sides 2 days before the deadline; alert admins once a match is overdue. */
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
      select * from private.side_members(m.tournament_id, m.player1_id)
      union select * from private.side_members(m.tournament_id, m.player2_id)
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
      select * from private.side_members(m.tournament_id, m.player1_id)
      union select * from private.side_members(m.tournament_id, m.player2_id)
    loop
      perform private.notify(member, 'info', 'match_overdue', m.tournament_id, m.id, jsonb_build_object('deadline_at', m.deadline_at));
    end loop;
    update public.matches set overdue_notified_at = now() where id = m.id;
    n := n + 1;
  end loop;
  return n;
end; $$;
revoke execute on function public.run_deadline_notifications() from public, anon, authenticated;

-- daily at 06:00 UTC (09:00 Kyiv) when pg_cron is enabled on the project (Database → Extensions)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('deadline-notifications', '0 6 * * *', 'select public.run_deadline_notifications()');
  end if;
end $$;

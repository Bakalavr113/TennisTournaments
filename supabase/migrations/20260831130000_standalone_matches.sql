-- ============================================================================
-- Universal match: a match works with OR without a tournament (товариський матч).
--   • matches.tournament_id → nullable; the per-slot unique index treats NULL
--     tournaments as distinct rows, so standalone matches need no slot juggling
--   • create_friendly_match(opponent) → two standalone participants + a match;
--     the existing propose → confirm flow records the result
--   • cancel_friendly_match(match) → either player may cancel an unfinished one
--   • submit/propose guard the tournament-only logic (brackets, places, status)
--   • user_recent_matches: LEFT JOIN tournaments — friendly matches show with
--     a NULL tournament_title; player stats already count them naturally
-- ============================================================================

alter table public.matches alter column tournament_id drop not null;

/** Challenge another player to a friendly (standalone) singles match. */
create or replace function public.create_friendly_match(p_opponent uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s1 uuid; s2 uuid; mid uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_opponent is null or p_opponent = uid then raise exception 'invalid opponent'; end if;
  if exists (select 1 from public.profiles p where p.id in (uid, p_opponent) and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_opponent and p.is_onboarding_finished) then
    raise exception 'opponent not found';
  end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s1;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain'), (s2, null, p_opponent, 'captain');
  insert into public.matches (tournament_id, stage, round, position, side1_id, side2_id, status)
  values (null, 'main', 1, 0, s1, s2, 'scheduled') returning id into mid;
  perform private.notify(p_opponent, 'info', 'friendly_created', null, mid, jsonb_build_object('proposed_by', uid));
  return mid;
end; $$;
revoke execute on function public.create_friendly_match(uuid) from public, anon;
grant execute on function public.create_friendly_match(uuid) to authenticated;

/** Cancel an unfinished friendly match (either player); its sides go with it. */
create or replace function public.cancel_friendly_match(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  if m.status in ('finished', 'walkover') then raise exception 'match is finished'; end if;
  if private.player_side(m, uid) is null and not (select private.is_admin()) then
    raise exception 'not allowed';
  end if;
  delete from public.matches where id = m.id;
  delete from public.participants where id in (m.side1_id, m.side2_id);
end; $$;
revoke execute on function public.cancel_friendly_match(uuid) from public, anon;
grant execute on function public.cancel_friendly_match(uuid) to authenticated;

-- ===== tournament-only logic is guarded ======================================

-- submit: a standalone match just records the result — no brackets, no places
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
  if m.stage = 'group' or m.tournament_id is null then return; end if;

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

-- propose: the tournament-status gate applies only to tournament matches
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
  if m.tournament_id is not null then
    select * into t from public.tournaments where id = m.tournament_id;
    if t.status <> 'active' then raise exception 'match is not open for a result'; end if;
  end if;
  if m.status <> 'scheduled' then raise exception 'match is not open for a result'; end if;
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
    perform private.notify(member, 'request', 'result_confirm', m.tournament_id, m.id,
      jsonb_build_object('winner_id', private.captain_of(winner_side), 'score', nullif(trim(p_score), ''), 'proposed_by', uid));
  end loop;
end; $$;

-- proposals may belong to a standalone match now
alter table public.match_result_proposals alter column tournament_id drop not null;

-- friendly matches in the history: LEFT JOIN tournaments (title stays null)
create or replace view public.user_recent_matches with (security_invoker = true) as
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
left join public.tournaments t on t.id = m.tournament_id
where m.status in ('finished', 'walkover');

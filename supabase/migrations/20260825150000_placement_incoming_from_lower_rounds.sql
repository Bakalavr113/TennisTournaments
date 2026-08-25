-- placement brackets are generated like a real draw with byes: a drop link may point straight into
-- round 2. "Who else will arrive" must therefore count the placement matches below (next_match_id)
-- that will deliver a winner, and a player must never be delivered into an already closed match.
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
  if not (
    (select private.is_admin())
    or uid in (m.player1_id, m.player2_id)
    or exists (
      select 1 from public.tournament_players me
      join public.tournament_players cap on cap.tournament_id = me.tournament_id and cap.pair_id = me.pair_id
      where me.tournament_id = m.tournament_id and me.user_id = uid and me.pair_id is not null
        and cap.user_id in (m.player1_id, m.player2_id)
    )
  ) then raise exception 'not allowed'; end if;

  update public.matches set winner_id = p_winner, score = nullif(trim(p_score), ''), status = 'finished' where id = m.id;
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

-- ============================================================================
-- 1) Realtime для повідомлень: INSERT/UPDATE у notifications пушиться по
--    WebSocket (postgres_changes поважає RLS — кожен бачить лише свої).
-- 2) Матч із «гостем» (суперник поза системою): side2 без членів, рахунок
--    вносить сам хост; протягом вікна 72 год можна вказати реального гравця —
--    тоді сторона отримує члена і діє звичайне підтвердження результату.
--    Гостьові матчі не впливають на рейтинг (суперник невідомий).
-- ============================================================================

alter publication supabase_realtime add table public.notifications;

/** Товариський матч із гостем: одразу scheduled + вікно 72 год на рахунок. */
create or replace function public.create_guest_match()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s1 uuid; s2 uuid; mid uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s1;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain');
  insert into public.participants (tournament_id, kind, name) values (null, 'single', 'Гравець')
  returning id into s2;
  insert into public.matches (tournament_id, stage, round, position, side1_id, side2_id, status, deadline_at)
  values (null, 'main', 1, 0, s1, s2, 'scheduled', now() + interval '72 hours')
  returning id into mid;
  return mid;
end; $$;
revoke execute on function public.create_guest_match() from public, anon;
grant execute on function public.create_guest_match() to authenticated;

/** «Вказати, хто то був»: гостьова сторона отримує реального гравця. */
create or replace function public.assign_guest_opponent(p_match_id uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  guest uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  if m.status <> 'scheduled' then raise exception 'match is not open'; end if;
  if private.player_side(m, uid) is null then raise exception 'not allowed'; end if;
  guest := case
    when not exists (select 1 from public.participant_members x where x.participant_id = m.side2_id) then m.side2_id
    when not exists (select 1 from public.participant_members x where x.participant_id = m.side1_id) then m.side1_id
  end;
  if guest is null then raise exception 'no guest side'; end if;
  if p_user is null or p_user = uid then raise exception 'invalid opponent'; end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_banned)
     or not exists (select 1 from public.profiles p where p.id = p_user and p.is_onboarding_finished) then
    raise exception 'opponent not found';
  end if;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (guest, null, p_user, 'captain');
  update public.participants set name = null where id = guest;
  perform private.notify(p_user, 'info', 'friendly_assigned', null, m.id,
    jsonb_build_object('proposed_by', uid));
end; $$;
revoke execute on function public.assign_guest_opponent(uuid, uuid) from public, anon;
grant execute on function public.assign_guest_opponent(uuid, uuid) to authenticated;

-- submit: хост гостьового матчу вносить рахунок сам (немає кому підтверджувати)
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
  if not (
    (select private.is_admin())
    or coalesce(current_setting('app.internal', true), '') = 'on'
    or (m.tournament_id is null
        and private.player_side(m, uid) is not null
        and (not exists (select 1 from public.participant_members x where x.participant_id = m.side1_id)
             or not exists (select 1 from public.participant_members x where x.participant_id = m.side2_id)))
  ) then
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

-- рейтинг: матч із гостем (сторона без членів) не інформативний → пропускаємо
create or replace function private.recalc_rating(
  p_user uuid, p_discipline public.discipline_type, p_log boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare
  base numeric := coalesce(private.start_rating(p_user, p_discipline), 4);
  self_r numeric;
  num numeric := 0;
  den numeric := 0;
  cnt int := 0;
  rec record;
  opp uuid;
  g int[];
  share numeric;
  opp_r numeric;
  opp_matches numeric;
  mr numeric;
  w numeric;
  diff numeric;
  i_won boolean;
  pseudo numeric;
  last_match uuid;
  last_mr numeric;
  new_rating numeric;
begin
  select rating into self_r from public.player_ratings
    where user_id = p_user and discipline = p_discipline;
  self_r := coalesce(self_r, base);

  for rec in
    select m.*, pm.participant_id as my_side,
           t.sets_to_win as t_sets, t.games_per_set as t_games
    from public.matches m
    join public.participant_members pm
      on pm.participant_id in (m.side1_id, m.side2_id) and pm.user_id = p_user
    join public.participants pa on pa.id = pm.participant_id
    left join public.tournaments t on t.id = m.tournament_id
    where m.status in ('finished', 'walkover')
      and m.side1_id is not null and m.side2_id is not null
      and m.created_at > now() - interval '365 days'
      and pa.kind = (case p_discipline when 'singles' then 'single' else 'pair' end)::public.participant_kind
    order by m.created_at desc
    limit 30
  loop
    opp := case when rec.my_side = rec.side1_id then rec.side2_id else rec.side1_id end;
    if not exists (select 1 from public.participant_members x where x.participant_id = opp) then
      continue; -- гість: суперник невідомий
    end if;
    select coalesce(avg(coalesce(pr.rating, private.start_rating(om.user_id, p_discipline))), 4),
           coalesce(avg(coalesce(pr.matches, 0)), 0)
      into opp_r, opp_matches
      from public.participant_members om
      left join public.player_ratings pr
        on pr.user_id = om.user_id and pr.discipline = p_discipline
      where om.participant_id = opp;

    diff := self_r - opp_r;
    i_won := rec.winner_side_id = rec.my_side;
    if abs(diff) > 2.0 and ((diff > 0 and i_won) or (diff < 0 and not i_won)) then
      continue; -- правило 2.0
    end if;

    g := private.score_games(rec.score);
    if g is null then
      share := case when i_won then 1 else 0 end;
      w := 0.3;
    else
      share := case when rec.my_side = rec.side1_id
                    then g[1]::numeric / (g[1] + g[2])
                    else g[2]::numeric / (g[1] + g[2]) end;
      w := 1.0;
    end if;
    mr := greatest(1.0, least(7.0, opp_r + 2.0 * (2 * share - 1)));
    w := w
       * (case when rec.tournament_id is null then 0.8 else 1.0 end)
       * (1 / (1 + extract(epoch from now() - rec.created_at) / 86400.0 / 120))
       * (case when coalesce(rec.t_sets, 2) >= 2 then 1.0 else 0.7 end)
       * (case when coalesce(rec.t_games, 6) = 6 then 1.0 else 0.85 end)
       * (1 / (1 + 0.5 * diff * diff))
       * (0.5 + 0.5 * least(opp_matches, 6) / 6.0);
    num := num + mr * w;
    den := den + w;
    cnt := cnt + 1;
    if cnt = 1 then
      last_match := rec.id;
      last_mr := mr;
    end if;
  end loop;

  pseudo := greatest(0, 6 - cnt) * 0.4;
  num := num + base * pseudo;
  den := den + pseudo;
  if den = 0 then return; end if;
  new_rating := round(num / den, 2);
  insert into public.player_ratings (user_id, discipline, rating, matches, provisional, updated_at)
  values (p_user, p_discipline, new_rating, cnt, cnt < 5, now())
  on conflict (user_id, discipline) do update
    set rating = excluded.rating, matches = excluded.matches,
        provisional = excluded.provisional, updated_at = now();
  if p_log then
    insert into public.rating_history (user_id, discipline, match_id, match_rating, rating_after)
    values (p_user, p_discipline, last_match, last_mr, new_rating);
  end if;
end; $$;

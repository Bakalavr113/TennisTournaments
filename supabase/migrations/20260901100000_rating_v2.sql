-- ============================================================================
-- Рейтинг v2 — ближче до методології UTR (див. PLAN-rating.md):
--   • до 30 матчів за 365 днів (було 15)
--   • K = 2.0 («правило 2.0»: розрив ~2.0 ≈ очікувані 100% геймів)
--   • правило 2.0: |ΔR| > 2.0 і виграв фаворит → матч виключається
--   • нові ваги: формат матчу (Bo3 > один сет > короткі/про-сети),
--     близькість суперника (w_gap), надійність рейтингу суперника (w_rel)
--   • надійність: стартовий рейтинг домішується до 6 матчів; provisional < 5
-- Перерахунок бекфілом у два проходи.
-- ============================================================================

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
    select coalesce(avg(coalesce(pr.rating, private.start_rating(om.user_id, p_discipline))), 4),
           coalesce(avg(coalesce(pr.matches, 0)), 0)
      into opp_r, opp_matches
      from public.participant_members om
      left join public.player_ratings pr
        on pr.user_id = om.user_id and pr.discipline = p_discipline
      where om.participant_id = opp;

    diff := self_r - opp_r;
    i_won := rec.winner_side_id = rec.my_side;
    -- правило 2.0: очікувана перемога фаворита при розриві > 2.0 не інформативна
    if abs(diff) > 2.0 and ((diff > 0 and i_won) or (diff < 0 and not i_won)) then
      continue;
    end if;

    g := private.score_games(rec.score);
    if g is null then
      share := case when i_won then 1 else 0 end;
      w := 0.3; -- w/o
    else
      share := case when rec.my_side = rec.side1_id
                    then g[1]::numeric / (g[1] + g[2])
                    else g[2]::numeric / (g[1] + g[2]) end;
      w := 1.0;
    end if;
    mr := greatest(1.0, least(7.0, opp_r + 2.0 * (2 * share - 1)));
    w := w
       * (case when rec.tournament_id is null then 0.8 else 1.0 end)              -- товариський
       * (1 / (1 + extract(epoch from now() - rec.created_at) / 86400.0 / 120))   -- recency
       * (case when coalesce(rec.t_sets, 2) >= 2 then 1.0 else 0.7 end)           -- формат: Bo3 vs один сет
       * (case when coalesce(rec.t_games, 6) = 6 then 1.0 else 0.85 end)          -- короткі сети / про-сет
       * (1 / (1 + 0.5 * diff * diff))                                            -- близькість суперника
       * (0.5 + 0.5 * least(opp_matches, 6) / 6.0);                               -- надійність суперника
    num := num + mr * w;
    den := den + w;
    cnt := cnt + 1;
    if cnt = 1 then
      last_match := rec.id;
      last_mr := mr;
    end if;
  end loop;

  -- надійність: стартовий рейтинг згасає до 6 зарахованих матчів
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

-- ===== re-backfill with the v2 formula (two passes) ===========================
do $$
declare u record;
begin
  for u in select id from public.profiles loop
    perform private.recalc_rating(u.id, 'singles', false);
    perform private.recalc_rating(u.id, 'doubles', false);
  end loop;
  for u in select id from public.profiles loop
    perform private.recalc_rating(u.id, 'singles', false);
    perform private.recalc_rating(u.id, 'doubles', false);
  end loop;
end $$;

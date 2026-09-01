-- ============================================================================
-- UTR-подібний рейтинг (див. PLAN-rating.md), етап R1:
--   • player_ratings (singles/doubles, 1.00–7.00, вище = сильніше) + rating_history
--   • match rating = R_opp + 1.5·(2·share_геймів − 1); w/o = share 1/0 з вагою 0.3
--   • рейтинг = зважене середнє ≤15 матчів за 365 днів (recency + вид матчу),
--     < 3 матчів → provisional (стартовий 8−кошик домішується як псевдо-матчі)
--   • тригер на завершення матчу перераховує всіх учасників обох сторін
--   • бекфіл по наявних матчах (два проходи для збіжності)
-- ============================================================================

create table public.player_ratings (
  user_id uuid not null references public.profiles(id) on delete cascade,
  discipline public.discipline_type not null,
  rating numeric(4,2) not null,
  matches int not null default 0,
  provisional boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, discipline)
);
create table public.rating_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  discipline public.discipline_type not null,
  match_id uuid references public.matches(id) on delete set null,
  match_rating numeric(4,2),
  rating_after numeric(4,2) not null,
  created_at timestamptz not null default now()
);
create index rating_history_user_idx on public.rating_history (user_id, discipline, created_at);

alter table public.player_ratings enable row level security;
alter table public.rating_history enable row level security;
create policy player_ratings_select on public.player_ratings
  for select to authenticated using (true);
create policy rating_history_select on public.rating_history
  for select to authenticated using (true);
-- writes only via the security-definer recalc below

/** "6:4 3:6 10-7" → games [side1, side2]; null for w/o / no score. */
create or replace function private.score_games(p_score text)
returns int[] language plpgsql immutable set search_path = '' as $$
declare tok text; m text[]; g1 int := 0; g2 int := 0;
begin
  if p_score is null or p_score = 'w/o' then return null; end if;
  foreach tok in array regexp_split_to_array(trim(p_score), '\s+') loop
    tok := regexp_replace(tok, '\(.*\)$', '');
    m := regexp_match(tok, '^(\d+)[:\-–](\d+)$');
    if m is not null then
      g1 := g1 + m[1]::int;
      g2 := g2 + m[2]::int;
    end if;
  end loop;
  if g1 + g2 = 0 then return null; end if;
  return array[g1, g2];
end; $$;

/** Starting rating from the self-declared «кошик»: 8 − level (level 1 → 7.00). */
create or replace function private.start_rating(p_user uuid, p_discipline public.discipline_type)
returns numeric language sql security definer set search_path = '' stable as $$
  select coalesce(
    8 - (case p_discipline when 'singles' then p.level_singles else p.level_doubles end),
    4)::numeric
  from public.profiles p where p.id = p_user
$$;

/** Recompute one player's rating in one discipline (see PLAN-rating.md). */
create or replace function private.recalc_rating(
  p_user uuid, p_discipline public.discipline_type, p_log boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare
  base numeric := coalesce(private.start_rating(p_user, p_discipline), 4);
  num numeric := 0;
  den numeric := 0;
  cnt int := 0;
  rec record;
  opp uuid;
  g int[];
  share numeric;
  opp_r numeric;
  mr numeric;
  w numeric;
  last_match uuid;
  last_mr numeric;
  new_rating numeric;
begin
  for rec in
    select m.*, pm.participant_id as my_side
    from public.matches m
    join public.participant_members pm
      on pm.participant_id in (m.side1_id, m.side2_id) and pm.user_id = p_user
    join public.participants pa on pa.id = pm.participant_id
    where m.status in ('finished', 'walkover')
      and m.side1_id is not null and m.side2_id is not null
      and m.created_at > now() - interval '365 days'
      and pa.kind = (case p_discipline when 'singles' then 'single' else 'pair' end)::public.participant_kind
    order by m.created_at desc
    limit 15
  loop
    opp := case when rec.my_side = rec.side1_id then rec.side2_id else rec.side1_id end;
    select coalesce(avg(coalesce(pr.rating, private.start_rating(om.user_id, p_discipline))), 4)
      into opp_r
      from public.participant_members om
      left join public.player_ratings pr
        on pr.user_id = om.user_id and pr.discipline = p_discipline
      where om.participant_id = opp;
    g := private.score_games(rec.score);
    if g is null then
      share := case when rec.winner_side_id = rec.my_side then 1 else 0 end;
      w := 0.3; -- w/o: результат без гри
    else
      share := case when rec.my_side = rec.side1_id
                    then g[1]::numeric / (g[1] + g[2])
                    else g[2]::numeric / (g[1] + g[2]) end;
      w := 1.0;
    end if;
    mr := greatest(1.0, least(7.0, opp_r + 1.5 * (2 * share - 1)));
    w := w
       * (case when rec.tournament_id is null then 0.8 else 1.0 end)                 -- товариський
       * (1 / (1 + extract(epoch from now() - rec.created_at) / 86400.0 / 120));     -- recency
    num := num + mr * w;
    den := den + w;
    cnt := cnt + 1;
    if cnt = 1 then
      last_match := rec.id;
      last_mr := mr;
    end if;
  end loop;
  if cnt < 3 then
    -- provisional: стартовий рейтинг як 2 псевдо-матчі з вагою 0.5
    num := num + base * 1.0;
    den := den + 1.0;
  end if;
  if den = 0 then return; end if;
  new_rating := round(num / den, 2);
  insert into public.player_ratings (user_id, discipline, rating, matches, provisional, updated_at)
  values (p_user, p_discipline, new_rating, cnt, cnt < 3, now())
  on conflict (user_id, discipline) do update
    set rating = excluded.rating, matches = excluded.matches,
        provisional = excluded.provisional, updated_at = now();
  if p_log then
    insert into public.rating_history (user_id, discipline, match_id, match_rating, rating_after)
    values (p_user, p_discipline, last_match, last_mr, new_rating);
  end if;
end; $$;

/** A match reached a result → refresh every player on both sides. */
create or replace function private.match_rating_recalc()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member uuid; disc public.discipline_type;
begin
  if new.status not in ('finished', 'walkover') or old.status = new.status then return new; end if;
  if new.side1_id is null or new.side2_id is null then return new; end if; -- structural byes
  select (case kind when 'pair' then 'doubles' else 'singles' end)::public.discipline_type
    into disc from public.participants where id = new.side1_id;
  for member in
    select * from private.members_of(new.side1_id)
    union select * from private.members_of(new.side2_id)
  loop
    perform private.recalc_rating(member, disc);
  end loop;
  return new;
end; $$;
create trigger match_rating_recalc after update of status on public.matches
  for each row execute function private.match_rating_recalc();

-- ===== backfill: two passes so opponents' ratings converge ====================
do $$
declare u record;
begin
  for u in select id from public.profiles loop
    perform private.recalc_rating(u.id, 'singles', false);
    perform private.recalc_rating(u.id, 'doubles', false);
  end loop;
  for u in select id from public.profiles loop
    perform private.recalc_rating(u.id, 'singles');
    perform private.recalc_rating(u.id, 'doubles');
  end loop;
end $$;

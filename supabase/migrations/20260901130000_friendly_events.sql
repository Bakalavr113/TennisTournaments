-- ============================================================================
-- Товариський матч як «івент» (v2):
--   • matches: note (опис), location, is_open (відкритий = хто перший;
--     закритий = хост підтверджує запити), rated (чи впливає на рейтинг)
--   • create_friendly_event(...) — створення з описом/місцем/часом/рівнями
--   • request_join_friendly: для відкритого івенту приєднання миттєве
--   • вікно рахунку рахується від часу гри: greatest(now, scheduled_at) + 72h
--   • нерейтингові матчі виключені з перерахунку рейтингу
-- ============================================================================

alter table public.matches
  add column note text check (char_length(note) <= 500),
  add column location text check (char_length(location) <= 120),
  add column is_open boolean,
  add column rated boolean not null default true;

create or replace function public.create_friendly_event(
  p_open boolean,
  p_rated boolean default true,
  p_note text default null,
  p_location text default null,
  p_scheduled_at timestamptz default null,
  p_level_min int default null,
  p_level_max int default null)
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
     level_min, level_max, note, location, scheduled_at, is_open, rated)
  values
    (null, 'main', 1, 0, s1, 'pending',
     p_level_min, p_level_max, nullif(trim(p_note), ''), nullif(trim(p_location), ''),
     p_scheduled_at, p_open, p_rated)
  returning id into mid;
  return mid;
end; $$;
revoke execute on function public.create_friendly_event(boolean, boolean, text, text, timestamptz, int, int) from public, anon;
grant execute on function public.create_friendly_event(boolean, boolean, text, text, timestamptz, int, int) to authenticated;

-- відкритий івент: перший охочий одразу в грі; закритий — запит хостові
create or replace function public.request_join_friendly(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  host uuid;
  rid uuid;
  lvl int;
  s2 uuid;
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

  if coalesce(m.is_open, false) then
    insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (s2, null, uid, 'captain');
    update public.matches
      set side2_id = s2, status = 'scheduled',
          deadline_at = greatest(now(), coalesce(scheduled_at, now())) + interval '72 hours'
      where id = m.id;
    perform private.notify(host, 'info', 'friendly_accepted', null, m.id,
      jsonb_build_object('responded_by', uid));
    return;
  end if;

  insert into public.friendly_requests (match_id, user_id, requested_by, kind)
  values (m.id, host, uid, 'join') returning id into rid;
  perform private.notify(host, 'request', 'friendly_join', null, m.id,
    jsonb_build_object('requested_by', uid, 'request_id', rid));
end; $$;

-- закритий івент: вікно рахунку від часу гри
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
  update public.matches
    set side2_id = s2, status = 'scheduled',
        deadline_at = greatest(now(), coalesce(scheduled_at, now())) + interval '72 hours'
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

-- нерейтингові матчі не входять у перерахунок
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
      and m.rated
      and m.side1_id is not null and m.side2_id is not null
      and m.created_at > now() - interval '365 days'
      and pa.kind = (case p_discipline when 'singles' then 'single' else 'pair' end)::public.participant_kind
    order by m.created_at desc
    limit 30
  loop
    opp := case when rec.my_side = rec.side1_id then rec.side2_id else rec.side1_id end;
    if not exists (select 1 from public.participant_members x where x.participant_id = opp) then
      continue;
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
      continue;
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

-- ===== games per set (4 = short set, 6 = standard, 8 = pro set) → drives the score input
alter table public.tournaments
  add column games_per_set int not null default 6 check (games_per_set in (4, 6, 8));

-- ===== doubles pairs
create table public.tournament_pairs (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.tournament_pairs enable row level security;
create policy pairs_select_all on public.tournament_pairs for select to anon, authenticated using (true);
create policy pairs_insert_auth on public.tournament_pairs for insert to authenticated
  with check (exists (select 1 from public.tournaments t where t.id = tournament_id and t.status = 'registration')
              or (select private.is_admin()));
create policy pairs_admin_all on public.tournament_pairs for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

alter table public.tournament_players
  add column pair_id uuid references public.tournament_pairs(id) on delete set null;

-- remove an empty pair when its last member leaves
create or replace function private.tp_cleanup_pair()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if old.pair_id is not null and not exists (
    select 1 from public.tournament_players where pair_id = old.pair_id
  ) then
    delete from public.tournament_pairs where id = old.pair_id;
  end if;
  return old;
end; $$;
create trigger tp_cleanup_pair after delete on public.tournament_players
  for each row execute function private.tp_cleanup_pair();

-- reserve capacity: doubles max_participants counts PAIRS → players capacity is ×2
create or replace function private.tp_assign_reserve()
returns trigger language plpgsql security definer set search_path to '' as $$
declare max_p int; main_count int; disc public.discipline_type;
begin
  select max_participants, discipline into max_p, disc from public.tournaments where id = new.tournament_id;
  if max_p is null then new.is_reserve := false; return new; end if;
  if disc = 'doubles' then max_p := max_p * 2; end if;
  select count(*) into main_count from public.tournament_players
    where tournament_id = new.tournament_id and not is_reserve;
  new.is_reserve := main_count >= max_p;
  return new;
end; $$;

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
    end if;
  end if;
  return old;
end; $$;

-- ===== consolation ("провал"): where a round-1 loser of the main draw drops to
alter table public.matches
  add column loser_to_match_id uuid references public.matches(id) on delete set null,
  add column loser_to_slot smallint check (loser_to_slot in (0, 1));

-- ===== result entry by admins OR the players of the match (doubles: any pair member)
-- (first version; superseded by 20260825143035 / 20260825144031 / 20260825150000)
create or replace function public.submit_match_result(p_match_id uuid, p_winner uuid, p_score text)
returns void
language plpgsql security definer set search_path to ''
as $$
begin
  raise exception 'superseded — see later migrations';
end;
$$;
revoke execute on function public.submit_match_result(uuid, uuid, text) from public, anon;
grant execute on function public.submit_match_result(uuid, uuid, text) to authenticated;

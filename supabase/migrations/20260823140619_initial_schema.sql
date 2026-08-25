-- ============ enums ============
create type public.gender_type as enum ('male', 'female');
create type public.user_role as enum ('user', 'admin');
create type public.tournament_status as enum ('draft', 'registration', 'active', 'finished', 'cancelled');
create type public.match_status as enum ('pending', 'scheduled', 'finished', 'walkover');

-- ============ private helpers schema ============
create schema if not exists private;

-- ============ profiles ============
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text,
  last_name text,
  gender public.gender_type,
  level smallint check (level between 1 and 7),
  role public.user_role not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_level_idx on public.profiles (level);

-- auto-create empty profile on signup
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- admin check helper (used in policies)
create or replace function private.is_admin()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- ============ tournaments ============
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status public.tournament_status not null default 'draft',
  starts_at timestamptz,
  location text,
  max_participants int check (max_participants > 1),
  prize_places int not null default 3 check (prize_places >= 0),
  level_min smallint check (level_min between 1 and 7),
  level_max smallint check (level_max between 1 and 7),
  gender_filter public.gender_type,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index tournaments_status_idx on public.tournaments (status);

-- ============ tournament_players ============
create table public.tournament_players (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  seed int check (seed > 0),
  final_place int check (final_place > 0),
  registered_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

create index tournament_players_user_id_idx on public.tournament_players (user_id);

-- ============ matches ============
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  round int not null,
  position int not null,
  player1_id uuid references public.profiles (id),
  player2_id uuid references public.profiles (id),
  winner_id uuid references public.profiles (id),
  score text,
  status public.match_status not null default 'pending',
  next_match_id uuid references public.matches (id),
  created_at timestamptz not null default now(),
  unique (tournament_id, round, position)
);

create index matches_tournament_id_idx on public.matches (tournament_id);
create index matches_player1_id_idx on public.matches (player1_id);
create index matches_player2_id_idx on public.matches (player2_id);

-- ============ RLS ============
alter table public.profiles enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_players enable row level security;
alter table public.matches enable row level security;

-- profiles: everyone authenticated can read public fields
create policy profiles_select on public.profiles
  for select to authenticated using (true);

-- profiles: user updates own row; level/role changes guarded by trigger below
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()))
  with check (id = (select auth.uid()) or (select private.is_admin()));

-- guard: only admin may change level/role
create or replace function private.guard_profile_restricted_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.role is distinct from old.role
      or (old.level is not null and new.level is distinct from old.level))
     and not private.is_admin() then
    raise exception 'only admin can change level or role';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger guard_profile_restricted
  before update on public.profiles
  for each row execute function private.guard_profile_restricted_columns();

-- tournaments: read all, write admin
create policy tournaments_select on public.tournaments
  for select to authenticated using (true);
create policy tournaments_admin_write on public.tournaments
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- tournament_players: read all
create policy tournament_players_select on public.tournament_players
  for select to authenticated using (true);

-- self-register while registration open; users cannot set seed/final_place
create policy tournament_players_self_insert on public.tournament_players
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and seed is null
    and final_place is null
    and exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.status = 'registration'
    )
  );

-- self-unregister while registration open
create policy tournament_players_self_delete on public.tournament_players
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.status = 'registration'
    )
  );

-- admin: full control (seeds, final places, add/remove players)
create policy tournament_players_admin_all on public.tournament_players
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- matches: read all, write admin
create policy matches_select on public.matches
  for select to authenticated using (true);
create policy matches_admin_write on public.matches
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ============ opponent contact (phone reveal) ============
-- Caller sees opponent phone ONLY for their own unfinished match.
create or replace function public.get_opponent_contact(p_match_id uuid)
returns table (user_id uuid, first_name text, last_name text, phone text)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_uid uuid := (select auth.uid());
  v_opponent uuid;
begin
  select case
           when m.player1_id = v_uid then m.player2_id
           when m.player2_id = v_uid then m.player1_id
         end
    into v_opponent
  from public.matches m
  where m.id = p_match_id
    and m.status in ('pending', 'scheduled')
    and v_uid in (m.player1_id, m.player2_id);

  if v_opponent is null then
    raise exception 'no access to this contact';
  end if;

  return query
    select p.id, p.first_name, p.last_name, u.phone::text
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = v_opponent;
end;
$$;

revoke execute on function public.get_opponent_contact(uuid) from public, anon;
grant execute on function public.get_opponent_contact(uuid) to authenticated;

-- ============ awards & stats views ============
create view public.user_awards
with (security_invoker = true) as
select
  tp.user_id,
  count(*) filter (where tp.final_place = 1) as gold,
  count(*) filter (where tp.final_place = 2) as silver,
  count(*) filter (where tp.final_place = 3) as bronze,
  count(*) filter (where tp.final_place > 3 and tp.final_place <= t.prize_places) as other_prizes
from public.tournament_players tp
join public.tournaments t on t.id = tp.tournament_id
where t.status = 'finished' and tp.final_place is not null
group by tp.user_id, t.prize_places;

create view public.user_stats
with (security_invoker = true) as
select
  p.id as user_id,
  count(m.id) as matches_played,
  count(m.id) filter (where m.winner_id = p.id) as wins,
  count(m.id) filter (where m.winner_id is not null and m.winner_id <> p.id) as losses,
  count(distinct m.tournament_id) as tournaments_played
from public.profiles p
left join public.matches m
  on m.status in ('finished', 'walkover')
 and p.id in (m.player1_id, m.player2_id)
group by p.id;

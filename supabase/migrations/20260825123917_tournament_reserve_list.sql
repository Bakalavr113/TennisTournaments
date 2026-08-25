-- waitlist («резерв»): when the tournament is full, new registrations go to reserve;
-- when a main participant leaves, the earliest reserve is promoted automatically.
alter table public.tournament_players
  add column is_reserve boolean not null default false;

create or replace function private.tp_assign_reserve()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  max_p int;
  main_count int;
begin
  select max_participants into max_p from public.tournaments where id = new.tournament_id;
  if max_p is null then
    new.is_reserve := false;
    return new;
  end if;
  select count(*) into main_count
    from public.tournament_players
    where tournament_id = new.tournament_id and not is_reserve;
  new.is_reserve := main_count >= max_p;
  return new;
end;
$$;

create trigger tp_assign_reserve
  before insert on public.tournament_players
  for each row execute function private.tp_assign_reserve();

create or replace function private.tp_promote_reserve()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  max_p int;
  main_count int;
  next_user uuid;
begin
  if old.is_reserve then
    return old;
  end if;
  select max_participants into max_p from public.tournaments where id = old.tournament_id;
  if max_p is null then
    return old;
  end if;
  select count(*) into main_count
    from public.tournament_players
    where tournament_id = old.tournament_id and not is_reserve;
  if main_count < max_p then
    select user_id into next_user
      from public.tournament_players
      where tournament_id = old.tournament_id and is_reserve
      order by registered_at
      limit 1;
    if next_user is not null then
      update public.tournament_players
        set is_reserve = false
        where tournament_id = old.tournament_id and user_id = next_user;
    end if;
  end if;
  return old;
end;
$$;

create trigger tp_promote_reserve
  after delete on public.tournament_players
  for each row execute function private.tp_promote_reserve();

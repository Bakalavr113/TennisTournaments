-- format-aware tournaments + singles/doubles discipline
create type tournament_format as enum ('single_elim', 'double_elim', 'groups_knockout', 'swiss');
create type discipline_type as enum ('singles', 'doubles');

alter table public.tournaments
  add column format tournament_format not null default 'single_elim',
  add column format_config jsonb not null default '{}',
  add column discipline discipline_type not null default 'singles';

-- user ban flag (admin-only change, enforced by guard trigger below)
alter table public.profiles add column is_banned boolean not null default false;

create or replace function private.guard_profile_restricted_columns()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if (new.role is distinct from old.role
      or new.is_banned is distinct from old.is_banned
      or (old.level_singles is not null and new.level_singles is distinct from old.level_singles)
      or (old.level_doubles is not null and new.level_doubles is distinct from old.level_doubles))
     and auth.uid() is not null
     and not private.is_admin() then
    raise exception 'only admin can change level, role or ban status';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- banned users cannot register to tournaments
drop policy tournament_players_self_insert on public.tournament_players;
create policy tournament_players_self_insert on public.tournament_players
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and seed is null
    and final_place is null
    and exists (
      select 1 from public.tournaments t
      where t.id = tournament_players.tournament_id and t.status = 'registration'
    )
    and not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_banned
    )
  );

-- admins may delete contact messages after handling them
create policy "contact_delete_admin" on public.contact_messages
  for delete to authenticated using ((select private.is_admin()));

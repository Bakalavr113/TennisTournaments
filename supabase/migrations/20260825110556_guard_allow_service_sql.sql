-- allow direct/service SQL (no auth context) to change level/role;
-- API users are still restricted (RLS + this guard)
create or replace function private.guard_profile_restricted_columns()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if (new.role is distinct from old.role
      or (old.level_singles is not null and new.level_singles is distinct from old.level_singles)
      or (old.level_doubles is not null and new.level_doubles is distinct from old.level_doubles))
     and auth.uid() is not null
     and not private.is_admin() then
    raise exception 'only admin can change level or role';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

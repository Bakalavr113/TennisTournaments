-- 1. gender: add 'other'
alter type gender_type add value if not exists 'other';

-- 2. split level into singles + doubles
alter table public.profiles rename column level to level_singles;
alter table public.profiles add column level_doubles int check (level_doubles between 1 and 7);

-- 3. explicit onboarding flag (instant gate, no field-derivation)
alter table public.profiles add column is_onboarding_finished boolean not null default false;

-- backfill: anyone already fully filled counts as onboarded
update public.profiles
set is_onboarding_finished = true
where first_name is not null and last_name is not null and gender is not null and level_singles is not null;

-- 4. guard trigger: protect both levels (first set allowed, later changes admin-only)
create or replace function private.guard_profile_restricted_columns()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if (new.role is distinct from old.role
      or (old.level_singles is not null and new.level_singles is distinct from old.level_singles)
      or (old.level_doubles is not null and new.level_doubles is distinct from old.level_doubles))
     and not private.is_admin() then
    raise exception 'only admin can change level or role';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

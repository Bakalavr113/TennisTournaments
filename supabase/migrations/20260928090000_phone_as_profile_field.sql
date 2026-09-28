-- Phone is no longer a login credential: nobody signs in or signs up by number,
-- and nothing is verified by SMS. It is a plain profile field the player fills
-- in (or not). It lives in its own table rather than on profiles, because every
-- authenticated user can read profiles and the number must stay private —
-- only the owner, the admin list and the opponent-contact RPC may see it.

create table public.profile_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text check (phone is null or phone ~ '^\+380[0-9]{9}$'),
  updated_at timestamptz not null default now()
);

alter table public.profile_contacts enable row level security;

create policy profile_contacts_select_own on public.profile_contacts
  for select to authenticated using (user_id = (select auth.uid()));
create policy profile_contacts_insert_own on public.profile_contacts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy profile_contacts_update_own on public.profile_contacts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- keep the numbers people already verified by SMS
insert into public.profile_contacts (user_id, phone)
select id, '+' || regexp_replace(phone, '\D', '', 'g')
from auth.users
where phone is not null and phone <> ''
on conflict (user_id) do nothing;

-- admin-only: list phone numbers for the users list
create or replace function public.admin_list_user_phones()
returns table (user_id uuid, phone text)
language sql
security definer
set search_path to ''
as $$
  select c.user_id, c.phone
  from public.profile_contacts c
  where c.phone is not null and (select private.is_admin());
$$;

-- opponent contact: every member of the opposing side (phone may be null now)
create or replace function public.get_opponent_contact(p_match_id uuid)
returns table (user_id uuid, first_name text, last_name text, phone text)
language plpgsql security definer set search_path = '' stable as $$
declare
  v_uid uuid := (select auth.uid());
  m public.matches%rowtype;
  my_side int;
  opp uuid;
begin
  select * into m from public.matches
    where id = p_match_id and status in ('pending', 'scheduled');
  if not found then raise exception 'no access to this contact'; end if;
  my_side := private.player_side(m, v_uid);
  if my_side is null then raise exception 'no access to this contact'; end if;
  opp := case when my_side = 0 then m.side2_id else m.side1_id end;
  return query
    select p.id, p.first_name, p.last_name, c.phone
    from private.members_of(opp) mem
    join public.profiles p on p.id = mem
    left join public.profile_contacts c on c.user_id = p.id;
end; $$;

-- admin-only: list phone numbers for the users list
create or replace function public.admin_list_user_phones()
returns table (user_id uuid, phone text)
language sql
security definer
set search_path to ''
as $$
  select u.id, u.phone::text
  from auth.users u
  where (select private.is_admin());
$$;

revoke execute on function public.admin_list_user_phones() from public, anon;
grant execute on function public.admin_list_user_phones() to authenticated;

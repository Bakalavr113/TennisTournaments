-- An admin may add a player who has no account yet: somebody who plays but never signed up.
-- The player gets an auth user with no email and no phone login — nobody can sign in as it —
-- and a finished profile, so they show up in lists and can be registered into a tournament
-- right away. When the real person signs up later, the two accounts are merged by hand.
create or replace function public.admin_create_player(
  p_first_name text,
  p_last_name text,
  p_gender public.gender_type,
  p_phone text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := gen_random_uuid();
  fn text := nullif(trim(p_first_name), '');
  ln text := nullif(trim(p_last_name), '');
begin
  if not (select private.is_admin()) then raise exception 'not allowed'; end if;
  if fn is null or ln is null then raise exception 'name required'; end if;
  if p_phone is not null and p_phone !~ '^\+380[0-9]{9}$' then raise exception 'invalid phone'; end if;

  insert into auth.users (id, instance_id, aud, role, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at)
  values (uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          '{"provider":"manual","providers":["manual"]}', '{}', now(), now());

  -- the signup trigger has created the empty profile row
  update public.profiles
  set first_name = fn, last_name = ln, gender = p_gender,
      is_onboarding_finished = true, updated_at = now()
  where id = uid;

  if p_phone is not null then
    insert into public.profile_contacts (user_id, phone) values (uid, p_phone);
  end if;
  return uid;
end; $$;

revoke execute on function public.admin_create_player(text, text, public.gender_type, text) from public, anon;
grant execute on function public.admin_create_player(text, text, public.gender_type, text) to authenticated;

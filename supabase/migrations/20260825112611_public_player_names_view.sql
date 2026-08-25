-- narrow guest-safe projection of profiles (name + avatar only, no level/gender/role)
-- owner-rights view (no security_invoker) so anon can read names for brackets/participant lists
create view public.public_player_names as
select id, first_name, last_name, avatar_url from public.profiles;

grant select on public.public_player_names to anon, authenticated;

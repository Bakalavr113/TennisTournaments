-- Two holes in who may do what. No existing row changes.
--
-- 1. `public_player_names` runs with the rights of its owner, so that guests can read names past
--    the policies on `profiles`. A view over one table can also be written to, and new objects in
--    `public` come with every privilege for everybody: a guest could rename or delete any player
--    through it. Reading is all it is for.
revoke all on public.public_player_names from public, anon, authenticated;
grant select on public.public_player_names to anon, authenticated;

-- 2. `get_opponent_contact` gave the phone of anyone on the other side of a pending match. In a
--    friendly match a player picks that person alone, so a challenge was enough to read any
--    phone. Now it answers for tournament matches only, where the draw picks the opponent.
--    When friendly matches come back (src/lib/features.ts), sharing a phone there needs the
--    consent of its owner.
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
    where id = p_match_id and tournament_id is not null and status in ('pending', 'scheduled');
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

revoke execute on function public.get_opponent_contact(uuid) from public, anon;
grant execute on function public.get_opponent_contact(uuid) to authenticated;

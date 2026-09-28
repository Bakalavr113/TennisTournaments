-- An admin may confirm or reject a pending result proposal, not only the opponent.
--   • confirm → the result is recorded, both sides are told
--   • reject  → the proposal is closed, the proposer is told; no dispute is raised,
--               the admin has already made the call and enters the result by hand
create or replace function public.respond_match_result(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  pr public.match_result_proposals%rowtype;
  uid uuid := auth.uid();
  adm boolean := (select private.is_admin());
  my_side int;
  proposer_side int;
  member uuid;
  proposer_captain uuid;
  other_captain uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  select * into pr from public.match_result_proposals where match_id = m.id for update;
  if not found or pr.status <> 'pending' then raise exception 'nothing to confirm'; end if;
  my_side := private.player_side(m, uid);
  proposer_side := private.player_side(m, pr.proposed_by);
  -- the opponent answers as a player; an admin may answer for either side
  if not adm and (my_side is null or my_side = proposer_side) then raise exception 'not allowed'; end if;
  proposer_captain := case when proposer_side = 0 then m.side1_id else m.side2_id end;
  other_captain    := case when proposer_side = 0 then m.side2_id else m.side1_id end;

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null;

  if p_accept then
    perform set_config('app.internal', 'on', true);
    perform public.submit_match_result(m.id, pr.winner_side_id, pr.score);
    perform set_config('app.internal', 'off', true);
    update public.match_result_proposals set status = 'confirmed', responded_by = uid, updated_at = now() where match_id = m.id;
    for member in select * from private.members_of(proposer_captain) loop
      if member <> uid then
        perform private.notify(member, 'info', 'result_confirmed', m.tournament_id, m.id,
          jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'responded_by', uid));
      end if;
    end loop;
    -- an admin decided instead of the opponent: the opponent should know too
    if adm and my_side is distinct from (1 - proposer_side) then
      for member in select * from private.members_of(other_captain) loop
        if member <> uid then
          perform private.notify(member, 'info', 'result_confirmed', m.tournament_id, m.id,
            jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'responded_by', uid));
        end if;
      end loop;
    end if;
  else
    update public.match_result_proposals set status = 'rejected', responded_by = uid, updated_at = now() where match_id = m.id;
    if adm and my_side is distinct from (1 - proposer_side) then
      for member in select * from private.members_of(proposer_captain) loop
        if member <> uid then
          perform private.notify(member, 'info', 'result_rejected_admin', m.tournament_id, m.id,
            jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'responded_by', uid));
        end if;
      end loop;
    else
      for member in select * from private.members_of(proposer_captain) loop
        perform private.notify(member, 'info', 'result_rejected', m.tournament_id, m.id,
          jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'responded_by', uid));
      end loop;
      perform private.notify_admins('result_dispute', m.tournament_id, m.id,
        jsonb_build_object('winner_id', private.captain_of(pr.winner_side_id), 'score', pr.score, 'proposed_by', pr.proposed_by, 'rejected_by', uid));
    end if;
  end if;
end; $$;
revoke execute on function public.respond_match_result(uuid, boolean) from public, anon;
grant execute on function public.respond_match_result(uuid, boolean) to authenticated;

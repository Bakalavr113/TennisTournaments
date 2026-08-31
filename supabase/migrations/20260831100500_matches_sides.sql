-- ============================================================================
-- Participant abstraction, step M2 (see PLAN-participants.md):
--   • matches get two sides (side1_id / side2_id / winner_side_id → participants)
--   • backfill from player1_id / player2_id / winner_id
--   • two-way bridge trigger: legacy player columns ⇄ side columns stay in sync
--     while RPCs and the frontend migrate (dropped at M5)
-- ============================================================================

alter table public.matches
  add column side1_id uuid references public.participants(id),
  add column side2_id uuid references public.participants(id),
  add column winner_side_id uuid references public.participants(id);
create index matches_side1_idx on public.matches (side1_id);
create index matches_side2_idx on public.matches (side2_id);

update public.matches m set
  side1_id = private.participant_of(m.tournament_id, m.player1_id),
  side2_id = private.participant_of(m.tournament_id, m.player2_id),
  winner_side_id = private.participant_of(m.tournament_id, m.winner_id)
where m.player1_id is not null or m.player2_id is not null or m.winner_id is not null;

-- ===== transition bridge =====================================================
-- BEFORE trigger mutates only NEW → no recursion. Whichever column family changed
-- is the source of truth for this write; the other is derived (captain = mirror user).
create or replace function private.match_sync_sides()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.side1_id is null then new.side1_id := private.participant_of(new.tournament_id, new.player1_id);
    elsif new.player1_id is null then new.player1_id := private.captain_of(new.side1_id); end if;
    if new.side2_id is null then new.side2_id := private.participant_of(new.tournament_id, new.player2_id);
    elsif new.player2_id is null then new.player2_id := private.captain_of(new.side2_id); end if;
    if new.winner_side_id is null then new.winner_side_id := private.participant_of(new.tournament_id, new.winner_id);
    elsif new.winner_id is null then new.winner_id := private.captain_of(new.winner_side_id); end if;
  else
    if new.player1_id is distinct from old.player1_id then
      new.side1_id := private.participant_of(new.tournament_id, new.player1_id);
    elsif new.side1_id is distinct from old.side1_id then
      new.player1_id := private.captain_of(new.side1_id);
    end if;
    if new.player2_id is distinct from old.player2_id then
      new.side2_id := private.participant_of(new.tournament_id, new.player2_id);
    elsif new.side2_id is distinct from old.side2_id then
      new.player2_id := private.captain_of(new.side2_id);
    end if;
    if new.winner_id is distinct from old.winner_id then
      new.winner_side_id := private.participant_of(new.tournament_id, new.winner_id);
    elsif new.winner_side_id is distinct from old.winner_side_id then
      new.winner_id := private.captain_of(new.winner_side_id);
    end if;
  end if;
  return new;
end; $$;
-- renamed to match_0_sync_sides in 20260831101000 (must fire before match_set_deadline)
create trigger match_sync_sides before insert or update on public.matches
  for each row execute function private.match_sync_sides();

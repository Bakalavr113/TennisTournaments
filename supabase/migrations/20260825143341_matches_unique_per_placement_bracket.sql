-- several placement brackets share stage='lower' → uniqueness per (stage, placement bracket, round, position)
alter table public.matches drop constraint matches_tournament_stage_round_position_key;
create unique index matches_unique_slot
  on public.matches (tournament_id, stage, coalesce(placement_from, 0), round, position);

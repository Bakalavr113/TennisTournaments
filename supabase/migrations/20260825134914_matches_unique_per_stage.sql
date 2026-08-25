-- uniqueness must be per stage: group matches and bracket matches both start at round 1 / position 0
alter table public.matches drop constraint matches_tournament_id_round_position_key;
alter table public.matches add constraint matches_tournament_stage_round_position_key
  unique (tournament_id, stage, round, position);

-- group assignment per participant (0 = «плюс»: skips the group stage, straight to the upper bracket)
alter table public.tournament_players add column group_no int;
-- court assigned to a match (group matches: one court per group)
alter table public.matches add column court int;

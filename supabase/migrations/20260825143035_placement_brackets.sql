-- placement brackets («за 3 / 5 / 9 / 17 місце»): the top place this lower bracket fights for
alter table public.matches add column placement_from int;
-- (the RPC body of this migration is superseded by 20260825150000_placement_incoming_from_lower_rounds)

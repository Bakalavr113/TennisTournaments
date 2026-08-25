-- format-aware matches: main/lower bracket or group stage
create type match_stage as enum ('main', 'lower', 'group');
alter table public.matches
  add column stage match_stage not null default 'main',
  add column group_no int;

-- admins bulk-insert a whole draw; make lookups cheap
create index if not exists matches_tournament_round_idx on public.matches (tournament_id, stage, round, position);

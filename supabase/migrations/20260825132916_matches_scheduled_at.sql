-- estimated start time of a match (group-stage scheduler: courts × ~60-min slots from tournament start)
alter table public.matches add column scheduled_at timestamptz;

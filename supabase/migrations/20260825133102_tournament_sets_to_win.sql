-- match format: sets needed to win a match (1 = one set, 2 = best of 3, 3 = best of 5)
alter table public.tournaments
  add column sets_to_win int not null default 2 check (sets_to_win between 1 and 3);

-- ============================================================================
-- Тренування (roadmap етап 3, п.6): особистий журнал активності.
-- Пишеться самим гравцем, у рейтинг НЕ входить (див. PLAN-rating.md) —
-- лише аналітика активності.
-- ============================================================================

create table public.trainings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  trained_at date not null default current_date,
  minutes int not null check (minutes between 15 and 480),
  kind text not null default 'other' check (kind in ('technique', 'sparring', 'fitness', 'other')),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index trainings_user_idx on public.trainings (user_id, trained_at desc);

alter table public.trainings enable row level security;
create policy trainings_own on public.trainings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and trained_at <= current_date);

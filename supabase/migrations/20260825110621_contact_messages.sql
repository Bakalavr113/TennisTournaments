create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  contact text check (char_length(contact) <= 200),
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

-- anyone (incl. guests) may send a message; only admins may read
create policy "contact_insert_all" on public.contact_messages
  for insert to anon, authenticated with check (true);
create policy "contact_select_admin" on public.contact_messages
  for select to authenticated using ((select private.is_admin()));

-- Avatar uploads fail with 400 "new row violates row-level security policy".
-- The storage API inserts with RETURNING * (and upsert needs to see the
-- conflicting row), and Postgres applies SELECT policies to returned rows.
-- The bucket is public, but there was no SELECT policy on storage.objects
-- for it, so every upload was rejected even though the INSERT policy passed.
create policy "avatars_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars');

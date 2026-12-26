---
name: migration
description: Change the database of this project - a table, a column, a policy, an RPC, a trigger or a scheduled job. Use before writing any SQL file in supabase/migrations.
---

# A new migration

1. Find the version in force. A function is redefined many times: `grep -ln "function public.NAME" supabase/migrations/*.sql | tail -1`. Start from that body, not from the first one.
2. Write the test first, in `supabase/tests`, and see it red. `db.as(user, sql)` runs as a player, an admin or `'guest'`. For access, test both sides: who may and who may not.
3. Add `supabase/migrations/<YYYYMMDDHHMMSS>_<what_it_does>.sql`, later than every existing file. Never edit an applied one.
   - `security definer` functions: `set search_path = ''`, full names, a check of who is calling.
   - `create or replace` with other parameters makes a second function: drop the old one.
   - A new function is open to everyone: `revoke execute ... from public, anon`, then `grant` to those who need it.
   - A new table: enable RLS and write its policies in the same file.
   - Existing rows: say what happens to them. A `not null` column needs a default or a backfill.
   - A function body is not checked when a table it uses is dropped: search the bodies too.
4. `submit_match_result` has a copy in `src/lib/__tests__/engine.ts`: change both.
5. Update `src/lib/database.types.ts` by hand and add a note to `supabase/README.md`: what changes, dev and prod not applied yet.
6. `npm run verify`.
7. Do not apply it. Tell the owner the file name, what it does to existing data and how to undo it. Dev goes first and only after a yes; production is applied by the owner. Afterwards `npm run db:compare` shows whether the live database matches.

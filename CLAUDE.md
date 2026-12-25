# Transcarpatia Tennis

PWA for club tennis tournaments: React 19, Vite, TanStack Query, Supabase. Draw rules: README.md. Decisions: PLAN*.md.

## Done means

- `npm run verify` is green: types, lint and tests in parallel, about 10 seconds. A Stop hook runs it too.
- A bug fix comes with a test that fails without the fix. Run the test before the fix and see it red.
- If you cannot fix something, say so. Do not skip a test, loosen a type or silence a lint rule to get green.

## Database

- There is no local database and no test for SQL: a green `verify` says nothing about migrations, RLS or RPCs. State that in your summary whenever you touch them.
- Migrations are applied by hand, dev first. Never edit an applied file, add a new one with a later timestamp.
- An RPC is redefined in several migrations. The one in force is in the last file that mentions it.
- After a schema change update `src/lib/database.types.ts` by hand and note the migration in `supabase/README.md`.
- All data work goes to the dev project. Production is touched only by the owner.

## Conventions

- The interface is Ukrainian. Every string goes through `t()` and `src/i18n/uk.json`. The key test cannot see keys built at runtime, so check those yourself.
- Draw, group and timetable rules live in `src/lib` as pure functions with tests. Put logic there, not in `TournamentPage.tsx`, which has no test of its own.
- Draws are random. Test a rule over many draws, not one.
- `src/lib/features.ts` hides rating and friendly matches on purpose. Do not remove that code as unused.
- Commit subject: what changes for the user, in plain English. The body says why.

# Transcarpatia Tennis

PWA for club tennis tournaments: React 19, Vite, TanStack Query, Supabase. Draw rules: README.md. Decisions: PLAN*.md.

## Done means

- `npm run verify` is green: types, lint and tests in parallel, about 10 seconds. A Stop hook runs it too.
- A bug fix comes with a test that fails without the fix. Run the test before the fix and see it red.
- If you cannot fix something, say so. Do not skip a test, loosen a type or silence a lint rule to get green.

- What a user sees is checked in a browser by `e2e-local`, on a local backend built from the migrations: no keys, no dev data. A new screen or button gets a scenario there. The Stop hook runs it; from the shell of a sandboxed agent `npm run verify:ui` cannot open a port. `npm run dev:local` starts the same app to click through.

## Database

- `supabase/tests` applies every migration to an empty in-memory Postgres (PGlite) and tests results, draws and access. A change to an RPC, a policy or a table needs a test there. Cron, HTTP, storage and realtime are stubs: say so if you touch them.
- `src/lib/__tests__/engine.ts` is a copy of `submit_match_result`. Change both together.
- Migrations are applied by hand, dev first. Never edit an applied file, add a new one with a later timestamp.
- An RPC is redefined in several migrations. The one in force is in the last file that mentions it.
- After a schema change update `src/lib/database.types.ts` by hand and note the migration in `supabase/README.md`.
- All data work goes to the dev project. Production is touched only by the owner.

## Conventions

- The interface is Ukrainian. Every string goes through `t()` and `src/i18n/uk.json`. A missing key shows the user its technical name.
- Draw, group and timetable rules live in `src/lib` as pure functions with tests. Put logic there, not in `TournamentPage.tsx`, which has no test of its own.
- Draws are random. Test a rule over many draws, not one.
- `src/lib/features.ts` hides rating and friendly matches on purpose. Do not remove that code as unused.
- Commit subject: what changes for the user, in plain English. The body says why.

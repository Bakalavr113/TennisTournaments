---
name: lesson
description: Turn a mistake an agent made in this project into a guard, so it does not happen twice. Use when the owner says the agent broke something, claimed "done" wrongly, or repeated an old mistake.
---

# A mistake becomes a guard

1. Say in one sentence what went wrong, with evidence: a commit, a log line, a failing case.
2. Name what was missing: a fact nobody could see from the code, a check, or a stop.
3. Reproduce it first. Write the test and see it red. No red, no guard.
4. Pick the weakest place that holds:
   - a rule of the app → a test in `src/lib/__tests__` or `supabase/tests`
   - something seen on the screen → a scenario in `e2e-local/app.spec.ts`
   - a pattern in code → a rule in `harness/*.grit`
   - an action that must not happen → `.claude/hooks/guard.mjs`, with one case that is stopped and one similar case that passes in `harness/__tests__/guard.test.mjs`
   - only a wish, nothing to check → one line in `CLAUDE.md` (it stays under 40 lines: remove one if needed)
5. See the test from step 3 green and run `npm run verify`.
6. Add a row to `docs/harness-log.md`: date, mistake, what changed, before, after. Write it in Ukrainian.
7. If the change affects every task (`CLAUDE.md`, hooks, settings), suggest the exam. `npm run harness:exam -- control` is free; `run` costs money, so give the price and wait for a yes.

Do not commit: the owner decides whether the guard stays.

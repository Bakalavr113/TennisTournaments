# TennisApp — Transcarpatia Tennis

PWA for local tennis tournaments: phone-based registration, singles and doubles, three formats (classic knockout draw, draw with every place contested, groups + brackets), court scheduling, results entered by players, profile with statistics, admin panel.

**Stack:** React 19 · Vite · TypeScript · Tailwind CSS v4 · TanStack Query · Supabase (Postgres, RLS, RPC) · Vitest.

## Getting started

```bash
npm install
cp .env.example .env.development   # fill in the keys of the dev Supabase project
npm run dev
```

- `npm test` — unit, scenario and component tests
- `npm run build` — production build (`.env.production`), `npm run build:dev` — build with dev keys
- `npm run lint` — Biome

Database schema and deployment order — [supabase/README.md](supabase/README.md); product documentation and decisions — [PLAN.md](PLAN.md).

## Seeding and draw rules

Implementation: [`src/lib/bracket.ts`](src/lib/bracket.ts) and [`src/lib/groups.ts`](src/lib/groups.ts); tests: [`src/lib/__tests__/`](src/lib/__tests__/). The rules follow the ITF regulations (links at the bottom), adapted to a club setting: where the ITF relies on rankings, we use the player's **level** («кошик», 1 = strongest) from their profile.

### Seeds

- **Who and when.** An admin marks seeds (⭐ 1, 2, 3 …) while the tournament is a draft or registration is open. Seeds cannot be changed once the draw has been made.
- **How many.** Classic draw and "draw with a lower bracket": up to 16 seeds, never more than the number of participants. Groups + brackets: **no more seeds than groups** (one seed per group).
- **Unique numbers.** A seed number is held by one player per tournament; assigning a taken number swaps the two players' seeds.
- **Reserve list** players cannot be seeded; in doubles the seed is set on the pair's captain, and the pair's level is the sum of both players' doubles levels.
- **Implicit seeding.** If no seeds are marked (or fewer than the draw needs), the remaining players are ranked by level (ties broken by lot). This keeps the strongest players apart even in an unseeded draw. A player without a level in their profile is treated as the weakest.

### Making a single draw

1. **Seeding order.** Explicit seeds by seed number → everyone else by level. This decides each player's *tier*: 1, 2, [3–4], [5–8], [9–16] …
2. **Placement of seeds** (ITF): seeds 1 and 2 go to opposite halves; tier 3–4 to the two remaining quarters; 5–8 to separate eighths, and so on. **Positions inside a tier are drawn by lot** — which of seeds 3/4 lands in the top half, or which eighth seed 5 gets, is random. Within a tier, seeded players are always placed ahead of unseeded ones.
3. **Draw size** is the next power of two (N = 24 → 32 slots).
4. **Byes («плюс»).** Free slots = draw size − N. They go to the top of the seeding order: seeds first in seed order, then the strongest by level (lot among equals). A bye is a walkover — the player starts in round 2; a bye never meets a bye.
5. **Third-place match** is always played. The "contest every place" option adds placement brackets for the losers of each round (for 5th, 9th, 17th …); without it the losers of a round share the place (5, 9, 17 — as in ITF draws).
6. The draw is generated on the admin's client; **"Regenerate"** deletes all matches and redraws — the result is different every time.

### Making the draw in the groups + brackets format

1. **Group split.** Players are ranked strictly (seeds → level, no lot between tiers). If N is not divisible by the group size, the remainder become **byes**: the strongest players (seeds first) skip the group stage and go straight into the upper bracket. The rest are dealt into groups in **snake order** (1→k, then k→1 …), so seeds land one per group and group strength is balanced.
2. **Groups** play round-robin (circle method); matches are scheduled across courts so no player is double-booked.
3. **Group standings** (ITF/ATP round-robin rule): most wins → two players tied: head-to-head → three or more tied: highest % of sets won, then highest % of games won; if exactly two remain tied, head-to-head.
4. **Brackets.** The top two of each group plus the byes go to the **upper bracket**, everyone else to the **lower bracket**. Group finish becomes the implicit seed (byes above all, then group winners, then runners-up; lot among equals) — explicit seeds are no longer used at this stage. Players from the same group are kept apart in round 1.
5. Lower-bracket places start after the upper bracket (upper of 16 → lower plays for 17+). Prize places are only those contested in the upper bracket.

### Sources

- ITF — [Rules and Regulations](https://www.itftennis.com/en/about-us/governance/rules-and-regulations/) hub; [ITF Rules of Tennis 2026 (PDF)](https://www.itftennis.com/media/7221/2026-rules-of-tennis-english.pdf).
- ITF — [World Tennis Tour Regulations 2026 (PDF)](https://www.itftennis.com/media/15546/2026-wtt-regulations.pdf): *Seeds*, *Byes*, *Making the Draw* (seeds 1–2 in opposite halves, 3–4 and 5–8 drawn by lot within their tiers, byes to the highest seeds first), *Round Robin* (ordering of tied players).
- ATP — [Official Rulebook](https://www.atptour.com/en/corporate/rulebook): *Round Robin* section (wins → head-to-head → % sets → % games).
- USTA — [Friend at Court 2026 (PDF)](https://www.usta.com/content/dam/usta/coach-organize/content-fragments/resource-library/assets/pdfs/friend-at-court.pdf): USTA Regulations on the number of seeds and awarding byes to seeds.

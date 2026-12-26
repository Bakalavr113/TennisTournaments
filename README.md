<div align="center">

<img src="public/logo.png" alt="Transcarpatia Tennis logo" width="96">

# Transcarpatia Tennis

**A tournament engine for tennis clubs, in an app that runs on the organiser's phone.**

It makes the draw, fills the courts, keeps the standings and moves every player to their next match.

[Watch the demo](#one-tournament-in-35-seconds) · [Why clubs use it](#what-you-get) · [Screenshots](#screenshots) · [Try it locally](#try-it-in-a-minute) · [Draw rules](#seeding-and-draw-rules)

</div>

## One tournament in 35 seconds

![Demo: 16 players are split into groups, matches get courts and times, the bracket draws itself after the first group, and the final result opens the podium](docs/media/demo.gif)

Sixteen players, four groups, four courts, one champion. The same demo as a [video file](docs/media/demo.mp4). The interface is in Ukrainian; the players are made up.

## What you get

| On tournament day | With the engine |
| --- | --- |
| Drawing by hand, then redrawing when somebody spots a mistake | One tap makes the draw: seeds apart, byes to the strongest, everyone else by lot |
| "Which court? When do I play?" | Every match has a court and an approximate time, visible to everyone |
| Courts stand empty until the last group is over | The bracket is drawn once the first group place is settled, and the rest fill in |
| A match ends early and the plan is wrong | Each result re-packs the rest of the day into the free courts |
| Lose once and go home | An optional lower bracket plays for every place, from first to last |
| Working out a three-way tie on paper | Standings follow the round-robin tie-break: head-to-head, then sets, then games |

## Formats

| Format | How it works | Good for |
| --- | --- | --- |
| **Knockout** | One bracket, plus a match for third place | A short day, a large field |
| **Knockout with a lower bracket** | Losers of each round keep playing until every place is decided | Players who came for more than one match |
| **Groups, then brackets** | Round-robin groups; the top two go to the upper bracket, the rest to the lower one | A full club day |

Each format works for **singles and doubles**. Matches can be one set, best of three or best of five, with sets to 4, 6 or 8 games.

A tournament can also run **without a date**. Players then have a set number of days per round, agree on a time in the app and contact each other through Telegram, WhatsApp or Viber.

## Screenshots

### The bracket is ready before the groups are finished

A place that is still being played for waits in the bracket as "Group 3, 1st place". The engine puts the player in as soon as no remaining result can change that place. The bracket is drawn once and never redrawn.

![Bracket with two quarter-finals filled and two waiting for group places](docs/media/bracket-waiting.png)

### Groups with live standings

![Two finished groups with standings, courts, times and scores](docs/media/groups.png)

### The whole day, court by court

No player is on two courts at once, and nobody is asked to play three matches in a row. If a pair is late, the organiser postpones their match and the others move up.

![Timetable with four courts and a row for each start time](docs/media/timetable.png)

### A knockout draw with every place contested

Stars mark the seeds. The tabs lead to the brackets for 3rd, 5th and 9th place.

![Sixteen-player bracket during the quarter-finals](docs/media/bracket.png)

### On the phone

| Create a tournament | Enter a score | Agree on a match | Celebrate |
| :---: | :---: | :---: | :---: |
| <img src="docs/media/phone-create.png" alt="Tournament form with formats and group size" width="200"> | <img src="docs/media/phone-result.png" alt="Score entry for a three-set match" width="200"> | <img src="docs/media/phone-next.png" alt="Next opponent with contacts and a proposed time" width="200"> | <img src="docs/media/phone-podium.jpg" alt="Podium with trophies and all places" width="200"> |

### Every player has a history

Win rate, form, results by opponent level, frequent rivals and a trophy shelf.

![Player profile with statistics and trophies](docs/media/profile.jpg)

### Paper still works

Group sheets, brackets and the timetable print from PDF. The full tournament exports to Excel.

![Printable group sheet with scores filled in](docs/media/print-groups.png)

## And the small things

- **Reserve list.** When a player drops out, the first one in reserve takes the place.
- **Calendar.** Add a tournament to Google Calendar or download an `.ics` file.
- **Notifications** in the app, with reminders before a round deadline.
- **No app store.** It installs from the browser on Android, iPhone and desktop.
- **Open to guests.** Anyone can follow a tournament without an account.

## Why you can trust the draw

- **Every size is checked.** Tests make draws for every field up to 64 players in every format. With every place contested, they check that each place is awarded exactly once.
- **Full tournaments are played in tests** through the real database functions, on a Postgres built from the project's migrations.
- **Access is enforced in the database.** Row-level security is on for every table, and tests check what guests, players and admins can do.
- **The main paths run in a real browser** at phone and desktop sizes when a change touches what users see.

## Try it in a minute

You need Node.js 22. No keys, no account, no cloud project:

```bash
npm install
npm run dev:local
```

Open <http://localhost:5180> and sign in as `admin@local.test`, or as a player from `player1@local.test` to `player16@local.test`. Any password of six or more characters works. The database lives in memory and is gone when you stop the command.

Photo uploads, live updates and email do not work in this mode.

## Development

**Stack:** React 19 · TypeScript · Vite · Tailwind CSS 4 · TanStack Query · Supabase (Postgres, row-level security, SQL functions) · Vitest · Playwright

To work against a Supabase project:

```bash
cp .env.example .env.development   # fill in the keys of the dev project
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run verify` | Types, lint and tests in one go |
| `npm run verify:ui` | Browser checks on the local backend |
| `npm test` | Unit, scenario, component and database tests |
| `npm run build` | Production build; `npm run build:dev` uses the dev keys |

How coding agents are kept in check here, with numbers and limits: [case study](docs/harness-case.html), [journal](docs/harness-log.md) (Ukrainian).

| Where | What is there |
| --- | --- |
| [`src/lib/bracket.ts`](src/lib/bracket.ts) | Seeding, byes, brackets, placement matches |
| [`src/lib/groups.ts`](src/lib/groups.ts) | Group split, round robin, standings |
| [`src/lib/bracketSlots.ts`](src/lib/bracketSlots.ts) | Bracket places that wait for a group |
| [`src/lib/schedule.ts`](src/lib/schedule.ts) | Courts and times |
| [`supabase/README.md`](supabase/README.md) | Database and deployment order (in Ukrainian) |
| [`PLAN.md`](PLAN.md) | Product decisions (in Ukrainian) |

## Seeding and draw rules

The rules follow the ITF regulations, adapted to a club. Where the ITF uses rankings, a club can use the player's **level** («кошик», 1 = strongest).

<details>
<summary><b>Seeds</b></summary>

- **Who and when.** An admin marks seeds (⭐ 1, 2, 3 …) while the tournament is a draft or registration is open.
- **How many.** A knockout draw takes any number of seeds, up to the number of participants. Groups + brackets take **no more seeds than groups**, one per group.
- **Unique numbers.** One player holds each seed number. Assigning a taken number swaps the two players' seeds.
- **Reserve list** players cannot be seeded.
- **Level as seeding** is a choice the admin makes when starting the tournament. It is off by default: only marked seeds count and everyone else is drawn by lot. When it is on, unseeded players are ranked by level, with ties broken by lot; a player without a level ranks last. In doubles, a pair's level is the sum of both players' doubles levels.

</details>

<details>
<summary><b>Knockout draw</b></summary>

1. **Seeding order.** Marked seeds by number, then everyone else: by level if that option is on, otherwise by lot. The order gives each player a *tier*: 1, 2, [3–4], [5–8], [9–16] …
2. **Placement.** Seeds 1 and 2 go to opposite halves, tier 3–4 to the two remaining quarters, 5–8 to separate eighths, and so on. **Positions inside a tier are drawn by lot.** Within a tier, seeded players are placed ahead of unseeded ones.
3. **Draw size** is the next power of two: 24 players make a draw of 32.
4. **Byes («плюс»).** Free places = draw size − players. They go to the top of the seeding order. When the last bye falls inside a tier, the lot runs separately on each side of that line, so a bye always goes to the stronger player by rank. A bye never meets a bye.
5. **The third-place match** is always played. With "contest every place" on, the losers of each round get a bracket of their own, down to the last place. Without it, players who lose in the same round share a place (5, 9, 17 …).
6. **Redrawing** is possible only before the first result. It deletes the matches and makes a new random draw.

</details>

<details>
<summary><b>Groups, then brackets</b></summary>

1. **Group split.** Players are ranked: seeds, then everyone else by level or by lot. If the number does not divide by the group size, the players left over get **byes**: the top of the ranking skips the groups and goes straight to the upper bracket. The rest are dealt in **snake order** (1→k, then k→1 …), so seeds land one per group.
2. **Groups** play round robin. Matches are spread across courts so that nobody is booked twice at the same time.
3. **Standings.** Most wins. Two players tied: head-to-head. Three or more tied: highest share of sets won, then of games won; if exactly two are still tied, head-to-head.
4. **Brackets.** The top two of each group and the byes go to the **upper bracket**, everyone else to the **lower bracket**. The finish in the group becomes the seeding: byes, then group winners, then runners-up, by lot among equals.
5. **Players from one group are kept apart.** They do not meet in round 1 and go to opposite halves where the field allows it, so they can meet again only in the final.
6. **When the bracket is drawn.** As soon as the first place in a group that leads to the upper bracket is settled. Undecided places stay in the bracket under their group's name and are filled automatically. One exception: if a bye would go to a place that is still undecided, the draw waits for that group.
7. **Lower-bracket places** start after the upper bracket: with an upper bracket of 16, the lower one plays for 17th and below.

</details>

<details>
<summary><b>Timetable</b></summary>

1. A match starts only after the matches that decide its players.
2. A court holds one match at a time, and a player is in one match at a time.
3. Two matches in a row are allowed, a third is not.
4. Group matches go first, then the main bracket, then the placement matches. Within each, the pair that has waited longest goes first.
5. After each result, the matches still to come are re-packed. A match already on court is not moved.

</details>

<details>
<summary><b>Sources</b></summary>

- ITF: [Rules and Regulations](https://www.itftennis.com/en/about-us/governance/rules-and-regulations/) hub; [ITF Rules of Tennis 2026 (PDF)](https://www.itftennis.com/media/7221/2026-rules-of-tennis-english.pdf).
- ITF: [World Tennis Tour Regulations 2026 (PDF)](https://www.itftennis.com/media/15546/2026-wtt-regulations.pdf): *Seeds*, *Byes*, *Making the Draw*, *Round Robin*.
- ATP: [Official Rulebook](https://www.atptour.com/en/corporate/rulebook): *Round Robin* section.
- USTA: [Friend at Court 2026 (PDF)](https://www.usta.com/content/dam/usta/coach-organize/content-fragments/resource-library/assets/pdfs/friend-at-court.pdf): the number of seeds and byes for seeds.

</details>

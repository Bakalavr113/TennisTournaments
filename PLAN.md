# Transcarpatia Tournaments — Plan (План розробки)

**App name: "Transcarpatia Tournaments"** (brand name in English; UI stays Ukrainian).

Simple SPA/PWA for organizing local tennis tournaments — replaces Viber/Telegram chaos with self-service registration, live brackets, results archive, awards, and player analytics. **Entire UI in Ukrainian (uk-UA).**

---

## 1. Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend | React 19 + Vite + TypeScript | SPA |
| Routing | React Router v7 | client-side routes |
| State/data | TanStack Query + Supabase JS client | cache, optimistic updates |
| Styling | CSS variables (design tokens) + Tailwind CSS v4 | tokens layer on top, see §8 |
| Lint/format | **Biome** | single tool replaces ESLint + Prettier |
| PWA | `vite-plugin-pwa` | installable, offline shell, app icons |
| Backend | Supabase (Postgres, Auth, RLS, Edge Functions, Realtime) | project `tennis-tournaments`, ref `wwltezcpizbhlroletjx`, region `eu-central-1` (Frankfurt), free tier |
| i18n | `i18next` (single `uk` locale for now, structure allows more later) | all strings via keys |
| Hosting (web) | Vercel / Netlify / Cloudflare Pages (decide later) | static SPA |

## 2. Authentication & Onboarding

- **Phone number sign-in** via Supabase Auth Phone OTP (SMS code).
  - ⚠️ Requires an SMS provider (Twilio Verify / Vonage / MessageBird) configured in Supabase — paid per SMS. For dev/testing use Supabase "test phone numbers" (free, no real SMS).
- Onboarding wizard after first login (all in UA):
  1. Телефон + SMS-код
  2. Ім'я, Прізвище
  3. Стать (чоловіча / жіноча / інша)
  4. Рівень гри: **1–7 («кошик»), окремо для одиночного та парного розрядів** — self-declared at signup, later editable **only by admin**
  5. Фото профілю (optional) — circle preview with icon placeholder when unset; client-side center-crop + resize to 512px JPEG before upload
- Profile completeness gate: cannot register to tournaments until profile is complete.

## 3. Roles & Permissions

- **guest (not signed in)** — read-only public view, no account needed:
  - can see: active tournaments list, tournament pages, brackets/results, archive, FAQ, contact form. Player **names** appear in brackets/participant lists (unavoidable for a readable bracket), shown as plain text — not links.
  - cannot: register to tournaments, open user profiles / player list / stats / head-to-head, see any phone numbers, see levels on players.
  - UI: public routes render without sidebar user sections; every gated action shows «Увійдіть, щоб зареєструватися» CTA → login.
- **user** — register/unregister to open tournaments, view tournaments, brackets, own profile & analytics, other users' public profiles, full user list.
- **admin** — everything a user can, plus:
  - create/edit/cancel/archive tournaments, add description
  - edit participant list (add/remove players)
  - **mark seeded players before the draw**
  - generate draw / start tournament
  - enter/edit match results
  - change any user's level (1–7), edit user data
- Role stored in `profiles.role`, enforced by RLS + checked in UI (admin mode is same app, extra controls appear for admins).

### Phone number visibility (key privacy rule)
- Your own phone: visible to you.
- **Opponent's phone: visible only when you have a scheduled (not yet finished) match against them in an active tournament** — so you can contact them. **UI shows «Зв'язатися» only for multi-day tournaments** (no fixed start date) — on a single-day event everyone is on-site (decided).
- Everyone else: profile only, no phone.
- Enforced server-side: phone lives in a protected table/column; exposed via a Postgres function/view (`get_opponent_contact(match_id)`) with RLS — never shipped to client in general profile queries.

## 4. Data Model (Postgres)

```
profiles          id (=auth.uid), first_name, last_name, gender ('male'|'female'|'other'),
                  level_singles (1-7), level_doubles (1-7) — окремі «кошики» для
                  одиночного та парного розрядів,
                  is_onboarding_finished bool (instant onboarding gate, no field-derivation),
                  avatar_url text null (optional photo; Storage bucket 'avatars',
                  public read, users write only own {uid}/ folder, 2MB limit),
                  role ('user'|'admin'), created_at
                  -- phone is in auth.users; exposed only via secure RPC

tournaments       id, title, description, status
                  ('draft'|'registration'|'active'|'finished'|'cancelled'),
                  starts_at, location, max_participants,
                  prize_places int (DERIVED: last contested place of the upper draw,
                  set at draw generation),
                  level_min, level_max, gender_filter, created_by, created_at

tournament_players tournament_id, user_id, seed int null (set by admin before draw),
                   registered_at, final_place int null,
                   is_reserve bool — waitlist («резерв»): BEFORE INSERT trigger puts new
                   registrations into reserve once max_participants is reached; AFTER DELETE
                   trigger promotes the earliest reserve when a main participant leaves
                   PK (tournament_id, user_id)

matches           id, tournament_id, round int, position int,
                  player1_id, player2_id, winner_id null,
                  score text (e.g. '6:4 3:6 10-7'),
                  status ('pending'|'scheduled'|'finished'|'walkover'),
                  next_match_id (bracket linkage)

awards            (view/materialized) — derived from tournament_players.final_place
                  + tournaments.prize_places:
                  place 1 → gold, 2 → silver, 3 → bronze,
                  places 4..prize_places → 'prize' (призове місце)
```

- **Prize places**: per-tournament `prize_places` (e.g. 33 of 60) — everyone with `final_place <= prize_places` is shown as a prize winner; 1/2/3 additionally get gold/silver/bronze medals on profile.
- **Awards on profile**: aggregate view `user_awards` → 🥇×N 🥈×N 🥉×N + count of other prize places.
- **Analytics** (SQL views, no extra tables):
  - `user_stats`: matches played, won, lost, win %, tournaments played, best result.
  - `user_stats_monthly`: matches/wins per month — feeds the win-rate trend line chart.
  - `user_stats_by_level(user_id)`: W-L split by opponent level (1–7) — feeds the bar chart.
  - `user_recent_matches(user_id, n)`: last N results (W/L form guide).
  - `head_to_head(user_a, user_b)`: W-L record + list of past matches — shown on another user's profile ("Ви проти нього/неї").

## 5. Tournament Lifecycle

```
draft → registration (open, users self-register)
      → admin marks seeds → admin generates draw → active
      → results entered per match, bracket advances
      → finished (final places computed, awards granted, moved to archive)
   (cancelled possible from any pre-finished state)
```

### Tournament formats (admin picks at creation)

Format selection step in the create-tournament wizard — card grid UI ("Choose how your tournament is structured"), one card per format with icon + short description:

| Format | UA label | Status |
|---|---|---|
| Single elimination | Класична сітка (програв — вибув) | **v1 — selectable; draw generation done first** |
| Elimination + placement drop-down | Сітка з нижньою сіткою — боротьба за кожне місце; програш у 1-му колі обмежує стелю (60 гравців → макс. 33-тє) | v1 — selectable at creation; draw logic Phase 3 |
| Groups → upper/lower brackets | Групи + сітки — з групи виходять у верхню або нижню сітку | v1 — selectable at creation; draw logic Phase 3 |

**These are the club's 3 real formats** (decided). Other formats (round robin, swiss, americano, mexicano, compass, ladder) remain in the DB enum but are not offered in the UI.

**Groups format settings:** «Гравців у групі» — numeric input right after Макс. учасників, with **suggestion chips** = sizes 3–6 that split N evenly into ≥6 groups (24 → 3, 4; 60 → 3, 4, 5, 6; no even split → the two sizes with the smallest remainder). Validation: hard error if fewer than 2 full groups fit; a remainder is allowed — those players get a **«плюс»** (bye out of the group). **Seeding rule for groups:** at most one seed per group (seeds ≤ number of groups), seeds are spread across groups, and «плюс» goes to seeds. The form live-previews the split. `format_config` stores `{group_size, advance_per_group: 2}`.

**Format cards** carry an ⓘ tooltip with a full explanation of each format. **Start date** uses a proper picker (`react-datepicker`, uk locale, 15-min steps, tokens-themed) and **cannot be in the past** (blocks create).

**Tournament settings added (v1):**
- `starts_at` optional — no date → shown as **«Багатоденний»** on cards and details.
- `courts` — how many courts the admin reserves; later drives **group-split suggestions** (e.g. 24 players / 4 courts → suggest 4–6 groups) — suggestion logic lands with the groups format.
- `rules` (Регламент) — free-text scoring rules (no-ad «без переваги», super tie-break instead of 3rd set, …); structured scoring presets — v2.
- **Doubles level control**: `pair_level_min` — minimum SUM of both partners' doubles «кошики» (e.g. 10 → 3+7 ok, 3+6 too strong). Replaces level_min/max for doubles tournaments. When pair registration lands, pairs below the sum are **marked «конфліктна пара»** on the tournament details (registration still allowed, admin decides).
- **Призові місця = places contested in the upper draw — derived, not entered** (decided). No prize input in the form. `lib/bracket.ts`: `placeLadder()` → classic: full draw ladder (24 → 1, 2, 3, 5, 9, 17); groups: **upper bracket ladder only** (24, по 3 → 16 → 1, 2, 3, 5, 9; lower bracket plays for 17+ — not призові); consolation: every place 1..N. `prizeCutoff()` = last contested place → written to `tournaments.prize_places` **at draw time from the real player count** (creation stores a preview from Макс. учасників, else 3). Awards view keeps `final_place <= prize_places` ⇒ «призер». Form shows the ladder line under the format cards; details header shows «Призові місця: 1, 2, 3, 5, 9».
- **Courts UX**: field shown only when a start date is set (multi-day tournaments skip it); its purpose is court-per-group scheduling — group generation will attach a court to each group.

Format-specific settings the admin configures: number of groups / group size (groups), how many advance from each group to playoff, number of Swiss rounds, 3rd-place match yes/no, and **prize places count** (existing `prize_places`). Data model is format-aware from v1: `tournaments.format` enum + `format_config jsonb`, and `matches.stage` ('group'|'main'|'consolation') + `group_id`, so adding formats later doesn't require migrations of the bracket logic tables.

- **Format v1: single-elimination (olympic system)** with seeded placement (seeds spread standardly: 1 vs lowest, 1 & 2 opposite halves), byes for non-power-of-2 counts.
- Placement/consolation rounds explain large prize counts (e.g. 33/60); v1 computes final places from elimination round reached + optional 3rd-place match. Consolation brackets ("турнір втішання") — v2.
- Draw generation: Edge Function (or client-side by admin with server validation) — deterministic given seeds + random shuffle of unseeded.

## 6. Screens (all UA)

Layout: **left sidebar** (navigation + filters + search) / main content.

### Sidebar navigation (✅ implemented)

Reference: [UX Planet — sidebar navigation case study](https://uxplanet.org/case-study-research-sidebar-navigation-b41272026c6d). Applied patterns:
- Brand block on top (tennis-ball logo mark + app name), search below it.
- Nav items **grouped into labeled sections**: Турніри (активні, архів) / Спільнота (гравці, мій профіль) / Керування (адмін).
- Line-style SVG icons (custom set in `ui/icons.tsx`, no emoji), 19–20px, `currentColor`.
- **Collapsible rail**: collapsed to a 76px icon rail by default, expands to 280px on hover (overlays content with a soft shadow); labels collapse to zero width so icons stay perfectly centered on the rail, then fade/slide in on expand. (Sidebar search was removed — it was inert; search returns with the list pages in Phase 2.)
- Active item: tinted primary pill (no indicator bar); hover state on the rest.
- **Bottom utility section**: FAQ (public), Налаштування (members), then avatar + name + logout (or «Увійти» CTA for guests), separated by a divider.
- On mobile the groups flatten into the bottom nav; settings reachable via a gear icon in the profile header.

### Empty states (✅ implemented)

- `EmptyState` component: tennis racket + ball SVG illustration (token-colored, adapts to dark/light), **no border/card** — big centered text (`text-2xl`) vertically centered in the viewport (`min-h-[65dvh]`), optional description + action button slot.
- **One generic message for all screens**: `common.empty` («Нічого не знайдено»); custom title/action passed only where a CTA makes sense (e.g. admin «Створити турнір»).

**Responsive — first-class support for mobile / tablet / laptop / big screens** (Tailwind breakpoints):

| Breakpoint | Target | Layout |
|---|---|---|
| `< 640px` | Mobile (PWA primary) | sidebar → bottom nav + filter drawer, single-column lists, bracket scrolls horizontally |
| `sm–md` (640–1024) | Tablet | collapsible icon sidebar, 2-column cards |
| `lg–xl` (1024–1536) | Laptop | full left sidebar, main content max-width |
| `≥ 2xl` (1536+) | Big screens | sidebar + content + optional right panel (e.g. bracket preview / match details), wider grids |

Touch-friendly hit areas (≥44px), fluid typography via `clamp()`, bracket component virtualized/scrollable at any size.

**Public (guest-accessible) screens: 2, 3 (read-only), 4.** Screens 5–9 require login; guests hitting them get the login CTA.

1. **Вхід / Реєстрація** — phone + OTP + onboarding wizard.
2. **Активні турніри** (home) — list, filters (рівень, стать, статус), search; card → tournament page. **Public** — works without login.
3. **Турнір** — description, participant list (seeds marked ⭐), bracket ("сітка"), my next opponent highlighted with **"Зв'язатися" (shows phone)**, register/unregister button, **"Додати в календар"** (see §6.1).
4. **Архів** — finished tournaments + results.
5. **Гравці** — full user list with search/filter by level/gender (visible to all users).
6. **Профіль гравця** — name, level, awards (🥇🥈🥉 + prize places), stats, head-to-head vs me.
7. **Мій профіль** — own data, my tournaments, my matches history.
8. **Аналітика (Моя статистика)** — dashboard-style screen (see §8 dashboard reference):
   - **Stat cards row**: matches played, win % (with trend vs last 3 months ▲/▼), tournaments played, current level, best result, win/loss streak.
   - **Win-rate trend** — line/area chart per month.
   - **Wins vs losses by opponent level** — grouped bar chart (levels 1–7).
   - **Form guide** — last 10 matches as W/L chips.
   - **Awards summary** — 🥇🥈🥉 + prize places with donut/progress ring of "prize finishes / tournaments".
   - **Head-to-head widget** — pick a player (search select) → W-L record, past matches list, per-set stats vs them.
   - Charts library: **Recharts** (small, React-native API, theme-token colors); all charts dark/light aware, responsive (stack to single column on mobile).
   - Same components reused (read-only subset) on other players' profiles.
9. **Адмін** (admins only): create/edit tournament, manage participants, mark seeds, generate draw, start/cancel, enter results, manage users (change level/role).

### 6.1 Add to calendar

- On tournament page (and later on a scheduled match): **"Додати в календар"** button.
- Client-side, no backend needed: generate an `.ics` file download (works with Apple/Outlook/most Android) **+** a "Google Календар" deep link (`calendar.google.com/calendar/render?action=TEMPLATE&...`).
- Event contains: tournament title, `starts_at`, `location`, link back to the tournament page.

## 7. Security (RLS sketch)

- **Guest access via `anon` role**: `tournaments`, `tournament_players`, `matches` get SELECT for `anon` too; profile data for guests only through a narrow view `public_player_names(id, first_name, last_name)` (no level/gender/role) used by bracket queries.
- `profiles`: SELECT public fields for **authenticated only** (guests use the names view above); UPDATE own row (except `level`, `role`); admin updates anything.
- `tournaments`: SELECT all (incl. anon); INSERT/UPDATE/DELETE admin only.
- `tournament_players`: SELECT all (incl. anon); INSERT/DELETE own row while `status='registration'`; admin full; `seed` writable by admin only.
- `matches`: SELECT all (incl. anon); write admin only (v1; self-reported scores with confirmation — v2).
- Phone: only via `SECURITY DEFINER` RPC that verifies caller has an unfinished match vs that opponent.
- Admin checks in a `is_admin()` SQL helper used by all policies.

## 8. Design System & Theming

### Liquid glassmorphism (✅ applied)
- `glass` / `glass-strong` utilities: translucent panels (`--glass-bg`, `--glass-border`) with `backdrop-filter: blur + saturate`; used by Card, sidebar, mobile nav, Modal, FAQ items, level pill.
- Ambient body background: fixed radial "court" blobs — optic-yellow + court-green (+ clay) in light mode; deep-navy depths with faint yellow/green glows in dark mode.
- **Tennis palette**: light = court green primary `oklch(0.52 0.12 150)` + optic-yellow accent + clay token (`--color-clay`); **dark theme surfaces are navy (hue ~258), not green** — green remains only the primary action color. (Exact user palette color-hex/42638 unverifiable — site blocks bots; swap hexes in tokens if provided.)

- **Design tokens as CSS variables** (`--color-bg`, `--color-surface`, `--color-text`, `--color-primary`, `--color-accent`, spacing/radius/typography scales) defined once, consumed by Tailwind theme config.
- **Dark/light follows the browser**: `prefers-color-scheme` media query flips token values; optional manual override stored in `localStorage` later.
- Simple, clean look. **Visual references:**
  - Bracket: [Tournament draw concept (Dribbble)](https://dribbble.com/shots/26516365-Tournament-draw-concept-2) and [Playrez tennis bracket generator](https://playrez.com/tools/tennis-bracket-generator) — clean connector lines, round headers with dates, compact match cards with scores per set, winner highlighted, champion callout on the right (like NCAA printed draws).
  - Format picker: card grid with icon, title, one-line description, selected card gets primary-color border (see §5 formats table).
  - Analytics dashboard: modern admin-dashboard style (SoftCircles-like reference) — white cards on soft background, rounded corners, soft shadows, stat cards with mini-sparklines, one accent color for primary series + muted secondaries, generous whitespace.
- Ukrainian typography-friendly font (e.g. Inter/e-Ukraine).

### 8.1 Shared UI component library (`src/components/ui/`)

**✅ Base built (design-base pass, pre-Phase 1)**: Button, Input, PhoneInput, OtpInput, Card, Badge, Spinner, EmptyState, icon set (`icons.tsx`). Remaining (built when first needed): Select/RadioCards, Avatar, Modal/Drawer, Tabs, Skeleton, Toast.

Reuse everywhere — no ad-hoc styled elements in screens:

- **Button** — variants: primary / secondary / ghost / danger; sizes sm/md/lg; loading state.
- **Input** — text input with label, error message, hint; same shell for textarea.
- **PhoneInput** — **Ukraine-only**: a separated left block showing 🇺🇦 flag + fixed non-editable `+380` prefix, then the number input (9 digits, auto-formatted `XX XXX XX XX`). No country selector — UA hardcoded. Stored/sent as full E.164 `+380XXXXXXXXX`.
- **OtpInput** — 6 separate digit boxes, auto-advance, paste support.
- **Select / RadioCards** — RadioCards is the big-card single-choice control (used for gender, tournament format).
- **Card, Badge/Chip** (level, status, seed ⭐), **Avatar** (initials), **Modal/Drawer**, **Tabs**, **EmptyState**, **Spinner/Skeleton**, **Toast**.
- All components: token-based colors only, ≥44px touch targets, focus-visible rings, dark/light aware.

## 9. PWA

- `vite-plugin-pwa`: manifest (UA name, icons, standalone), service worker with app-shell caching + runtime caching of Supabase GETs (stale-while-revalidate).
- Push notifications ("ваш наступний матч") — v2.

## 10. Build Phases

1. ✅ **Phase 0 — Setup** *(done: scaffold, Tailwind tokens, Biome, PWA, i18n uk, typed Supabase client; DB schema + RLS + views + phone-reveal RPC applied)*: Supabase project (✅ via MCP), Vite + React + TS scaffold, Tailwind + tokens, Biome config, router, PWA plugin, i18n with `uk`. *(No git repo for now — per user request.)*
   - ✅ **Design-base pass** *(done)*: app renamed to Transcarpatia Tournaments (title, manifest, i18n), grouped sidebar with SVG icons + active indicator + bottom logout, UI kit base (Button/Input/PhoneInput/OtpInput/Card/Badge/Spinner/EmptyState/icons), centered borderless empty states with racket illustration.
2. **Phase 1 — UI kit + Auth & profiles** *(in progress)*:
   - ✅ shared component library (§8.1, incl. UA PhoneInput + OtpInput + RadioCards)
   - ✅ phone OTP login page (`/login`: phone step → 6-digit code step, resend/change-phone)
   - ✅ onboarding gate (`/onboarding`: name, gender, level 1–7; blocks members-only routes until complete)
   - ✅ auth provider (`lib/auth.tsx`: session + profile query, `isAdmin`, `profileComplete`, signOut)
   - ✅ route guards (`RequireAuth`, `RequireAdmin`) + guest mode nav (guests see Турніри/Архів + «Увійти» CTA; admin group hidden for non-admins)
   - ✅ **Мій профіль** screen (stats only): header (avatar/name/admin badge) + module blocks (soft-shadow cards): level (singles/doubles), wins, losses, win%, achievements; with matches — form guide (last 10 W/L chips), W/L donut with center win%, W/L by opponent level (bar), monthly stacked W/L bars — Recharts, CVD-validated green/red pair (`--chart-win`/`--chart-loss`: #0f7b4f/#d0342c light, #279e63/#a83228 dark); without matches — the same modules zeroed + a hint module (no hollow charts)
   - ✅ **/settings** page (sidebar bottom item): avatar/name/gender editing, read-only levels (admin-only note), danger zone with delete-account confirm modal → `delete_own_account()` RPC (SECURITY DEFINER: removes avatar files + auth user; profiles cascade; match history kept via ON DELETE SET NULL)
   - ✅ **/faq** page (public, sidebar bottom item): accordion of soft-shadow cards (registration, levels, opponent contact, awards, account deletion)
   - ✅ **/contact** page (public, sidebar bottom item): name + optional contact + message → `contact_messages` table (insert for all incl. anon, select admin-only) — migration applied
   - ✅ profile polish: level pill «Одиночний N / Парний N» in header, trophy-shelf awards column (🏆🥈🥉🎖️ on shelf planks, right side on xl screens)
   - ✅ analytics views: `user_stats_monthly`, `user_stats_by_level`, `user_recent_matches` (security_invoker)
   - ✅ UI kit additions: Tabs, Modal
   - ⬜ users list page, other-player profile page
   - ⚠️ **needs manual step**: add test phone numbers in Supabase Dashboard → Authentication → Sign In / Up → Phone (no SMS provider configured yet; not settable via MCP)
3. **Phase 2 — Tournaments core** *(in progress)*:
   - ✅ **DB**: `tournaments.format` (enum, default single_elim) + `format_config jsonb` + **`discipline` ('singles'|'doubles')**; `profiles.is_banned` (admin-only via guard trigger; banned users blocked from registration by RLS)
   - ✅ **Admin actions are inline (⋯ kebab menus), not a separate console** — per user decision:
     - Гравці list: admin ⋯ menu with action list — «Редагувати» (name/gender/levels modal), «Заблокувати» (confirm) / «Розблокувати»; banned rows render dimmed (opacity + grayscale) with the Заблокований badge
     - Tournament cards & details page: admin ⋯ → відкрити реєстрацію (draft) / скасувати / видалити (finished/cancelled, confirm modal)
     - **Адмін page** = only «Створити турнір» (form: title, description, discipline singles/doubles, format cards — single-elim active, others «Незабаром» disabled, date/location/max/prize places/level range/gender filter; save as draft or open registration) + «Повідомлення» inbox («Опрацьовано — видалити»)
   - ✅ user-facing pages with real data: Активні турніри (drafts visible to admin only), Архів, Гравці (search), **tournament details** `/tournaments/:id` — badges, meta, description, participants list (via new `public_player_names` owner-view so guests see names), **register/unregister** (guest → login CTA; banned → badge; full → «Немає вільних місць»)
   - ✅ guest RLS: anon SELECT on tournaments / tournament_players / matches (was authenticated-only)
   - ✅ UI kit: DropdownMenu (kebab), Dots/Location icons
   - ✅ Гравці toolbar: search + level filter (matches singles or doubles) + sort (за іменем / за рівнем одиночний / парний)
   - ⬜ filters/search on tournament lists, add-to-calendar (§6.1)
   - 📝 **Admin v-next (noted, not built)**: edit tournament details after creation (reschedule ✅ done), edit/correct an entered match score, remove players/pairs from an active tournament (with bracket walkover handling), doubles **pair registration** model (tournament_players is currently individual — doubles needs team pairing: partner invite or admin pairing), user reports/complaints inside tournaments (report list per tournament in admin).
4. **Phase 3 — Draw & matches** *(in progress — classic single elim end-to-end)*:
   - ✅ `matches.stage` ('main'|'lower'|'group') + `group_no` for format-aware draws
   - ✅ seeding UI: admin picks ⭐ 1..min(N,16) per participant while registration is open (`lib/bracket.ts`)
   - ✅ draw generation (client-side by admin, RLS admin-write) — **seeding & «плюс» rules (ITF/USTA-based, decided):**
     - explicit seeds go first in seed order; **everyone else is ranked by «кошик»** (1 = strongest, random tie-break) — so strong players are spread apart even when the admin marked no seeds;
     - standard slots: 1 & 2 in opposite halves, 3–4 in opposite quarters, 5–8 in separate eighths; **positions inside tiers 3–4, 5–8, 9–16 are drawn by lot** (ITF);
     - **«плюс» (bye) = size − N free slots, awarded to the top of the seeding order** — seeds first in seed order, then the strongest by level (lot among equals); a bye auto-advances (walkover);
     - all rounds pre-created with `next_match_id`; tournament → active
     - groups format (to build): seeds one per group, byes to seeds, groups balanced by level snake-order
   - ✅ bracket rendering: horizontal columns per round (1/16 → Фінал) with **connector lines** (slot heights double per round so pair midpoints meet the next card), glass match cards, winner bold / loser struck, empty side of a bye shows «плюс», my matches highlighted, scores, «без гри» for walkovers; horizontal scroll on small screens; **32+ draws split into tabs** «Верхня половина» / «Нижня половина» (through QF) / «Фінальна стадія» (SF + F)
   - ✅ format chip (Класична сітка / Сітка з нижньою сіткою / Групи + сітки) on cards and details next to status + discipline
   - ✅ result entry (admin, active tournament): click a scheduled match → winner + score → winner advances (next match becomes scheduled when both sides known), loser gets shared place (17/9/5/3/2), final → champion place 1 + tournament finished; participants list sorts by final place with place badges
   - ✅ «Ваш наступний суперник» card with «Зв'язатися» → `get_opponent_contact` RPC reveals phone (tel: link)
   - ✅ add-to-calendar (§6.1): calendar icon on details → Google Calendar link / .ics download (3h default duration)
   - ✅ tournament list filters: search + discipline (active & archive)
   - ✅ **reserve list**: full tournament → «Записатися в резерв»; reserve shown as its own list with order; «Ви в резерві (№n)»; auto-promotion on leave (DB triggers, SECURITY DEFINER); draw generation uses main participants only
   - ✅ admin **«Перегенерувати сітку»** under the bracket (active/finished): confirm → deletes matches, clears final places, regenerates from current main participants, status back to active
   - ✅ admin **«Перенести»** (reschedule) in the ⋯ menu (list + details) — date picker modal, clearing the date makes the tournament «Багатоденний»
   - ✅ list cards: calendar icon before the date, 2-line description excerpt, «Регламент» with ⓘ tooltip showing the rules
   - ✅ **«Групи + сітки» end-to-end** (`lib/groups.ts`): «Сформувати групи» → snake distribution by seeding order (seeds → level), remainder = «плюс» (strongest) straight to the upper bracket; round-robin per group (circle method); **scheduler** places all group matches across `courts` in slots sized by match format (1 set ≈ 45 min, best-of-3 ≈ 75, best-of-5 ≈ 120) from `starts_at`, never double-booking a player → each match shows «Матч N · Корт K · ~09:00»; **standings** (wins → set diff → game diff → head-to-head, score parsed from winner's perspective); when all group matches are finished → «Сформувати сітки»: top-2 per group + «плюс» → upper bracket (group rank = implicit seed, same-group round-1 clashes swapped apart), the rest → lower bracket; lower-bracket places offset by upper size (17+); tournament finishes when all bracket finals are done. UI: **tabs «Групи» | «Сітка»**, group cards with standings table + match list, «Перегенерувати групи».
   - ✅ `tournaments.sets_to_win` (1 / 2 / 3) — «Формат матчу» in the create form, chip on details, drives slot length
   - ✅ **ITF round-robin tie-break** in group standings: wins → head-to-head (2 tied) → % sets won → % games won → head-to-head once two remain (3+ tied); standings show sets as won:lost; hint line under the groups
   - ✅ **demo data**: 40 test users (level 6, `raw_user_meta_data.test = true`) + 14 demo tournaments = 3 formats × {реєстрація, триває, завершено, скасовано} with simulated draws/groups/results, plus «групи зіграно, сітки» (active, groups done, QF played in both brackets) and «Парний кубок Закарпаття 2026» (doubles, registration, pair_level_min 10)
   - ✅ list cards: **participants chip** «👥 12 / 16» (accent when full), regulation removed from cards (details only) — remove with `delete from tournaments where description like 'Демо-турнір%'` and `delete from auth.users where raw_user_meta_data->>'test' = 'true'`
   - ✅ **«Сітка з нижньою сіткою» = every place contested**: `generateConsolationDraw` builds the main draw plus **one placement bracket per main round** — semifinal losers play «За 3 місце», quarterfinal losers a bracket «За 5 місце», R16 losers «За 9 місце», R32 losers «За 17 місце» (sized by the real, non-bye matches of the round; `matches.placement_from` = the place its winner takes). Every main match carries `loser_to_match_id/slot`; the RPC drops each loser into its placement slot **immediately** — a placement match becomes playable as soon as both players are known, no waiting for the whole round (walkover when the paired feeder was a bye; a lone feeder in a 1-match bracket gets the place directly). Places inside a placement bracket are offset from `placement_from`. UI: switcher «Верхня сітка | за 3 місце | за 5 місце | за 9 місце …» (the lower draw of the groups format is just «за N місце» too); **horizontally scrollable** when there are many brackets («за 33», «за 45»…), active tab auto-scrolls into view; hint when your next match is in another bracket. **Places 1–3 are always contested** — every main draw gets a 3rd-place match (`depth: 1`), in all formats. **«Розігрувати всі місця»** — a create-form option (`format_config.placement_matches`) for the classic and groups formats: the same placement machinery applies to the upper draw («за 3 / 5 / 9») and, in the groups format, to the lower draw too (its places start after the upper size: lower champion 17, placements «за 19», «за 21» …). Without the option losers of a round share the place (ITF-style tied places). «Сітка з нижньою сіткою» always contests every place.
   - ✅ **results by players**: `submit_match_result(match, winner, score)` SECURITY DEFINER RPC — allowed for admins, the two players, or (doubles) any member of a playing pair; does placing/advancing/consolation drop/pair places/tournament finish server-side. UI: players click their own scheduled match; «Ваш наступний суперник» card has «Внести результат»
   - ✅ **score input** (`ScoreInput`, `lib/score.ts`): set-by-set masked entry — «6» → «6:», sides capped at games+1, `g:g` demands a tie-break, decider may be a super tie-break (≥10, +2), next set appears only after a complete one, winner derived automatically; `tournaments.games_per_set` (4/6/8) set in the create form
   - ✅ **doubles pairs** (`tournament_pairs`, `tournament_players.pair_id`): register as a new pair / join an incomplete pair («+ Приєднатися») / leave; admin adds a pair (two players) or removes one; pair rows show **Σ sum of doubles levels** (members only — guests have no level access), **red border + ⓘ tooltip when Σ < pair_level_min**; a pair is represented by its **captain** (first registered) in matches/groups/brackets and labelled «A / B»; places/group numbers apply to both members; reserve capacity = pairs × 2 (trigger)
   - ✅ admin **roster editing**: «Додати гравця» (search among onboarded, non-banned profiles) and ✕ remove — during draft/registration
   - ✅ **start confirmation modal** before «Сформувати сітку / групи» («турнір перейде у статус „Триває", реєстрацію буде закрито»); «Перегенерувати» hidden once any result exists
   - ✅ **finished tournaments**: 🥈🥇🥉 podium above the description + remaining prize places (5, 9, …) grouped by place **only when a lower bracket exists** (in a plain single-elim draw those places are shared by a whole round and are not contested); confetti on the first 3 visits (localStorage counter per tournament)
   - ✅ lists: whole card is the link; **status filter** on both Активні and Архів; demo titles no longer repeat the format
   - ✅ upper/lower brackets shown via a **sub-switcher** «Верхня сітка · n | Нижня сітка · n» (n = open matches) instead of stacking; defaults to the upper draw, hints when your next match is in the lower one
   - ⬜ standings/bracket «пари» visuals beyond the «A / B» label (avatars of both partners in bracket cards)
   - ⬜ Realtime bracket updates; admin correction of an entered score (v-next note)
5. **Phase 4 — Awards & analytics**: final places, awards views, analytics dashboard screen (stat cards + Recharts charts: win-rate trend, W/L by opponent level, form guide, awards donut), head-to-head widget.
6. **Phase 5 — Polish**: apply provided design, PWA polish, empty/error states, Realtime bracket updates.
7. **v2 — More formats**: group stage + knockout, Swiss, double elimination (schema already format-aware).

## Open Questions

1. SMS provider & budget for phone OTP in production (Twilio Verify ~ $0.05/SMS to UA)?
2. Match scheduling — do matches have date/court, or players just agree by phone? (v1 assumes: agree by phone. Affects add-to-calendar for individual matches — v1 calendar event is tournament-level only.)
3. Should results entry be admin-only (v1) or player-reported with opponent confirmation?
4. ~~Group stage / round-robin formats needed?~~ **Decided**: single-elimination in v1, format picker + format-aware schema from day one; groups+knockout / Swiss / double-elim in v2 (see §5).

## Тести (Vitest)

`npm test` — юніт + сценарні тести чистої логіки (`src/lib/__tests__`):

- `bracket.test.ts` — посів ITF (`seedOrder`: 1 і 2 в різних половинах, 3–4 по чвертях, у 1-му колі k проти size+1−k), `generateSingleElimDraw` для N=2…40 (повна зв'язна сітка, bye не зустрічає bye, bye спершу сіяним, потім за рівнем; найсильніші розкидані по чвертях; гравці однієї групи не грають між собою в 1-му колі), `placeLadder`/`prizeCutoff`, і головне — `generateConsolationDraw` для N=2…40 ×3 випадкових розіграшів: кожен програвший має куди «падати», всі отримують місце, 1/2/3 місця унікальні, жоден матч не залишається наполовину заповненим («ніхто не чекає суперника, який не прийде»).
- `groups.test.ts` — snake-розподіл і «плюс» найсильнішим, круговий розклад (кожна пара один раз), планувальник по кортах (не більше матчів, ніж кортів, гравець не грає двічі в один слот), `parseScore`, тай-брейк ITF (2 гравці → особиста зустріч; 3 → % сетів → % геймів).
- `score.test.ts` — маска вводу («6»→«6:», ліміт games+1), валідність сетів для 4/6/8 геймів, тай-брейк при g:g, супер-тайбрейк (10+, різниця 2), `matchWinner`/`formatScore`.
- `engine.ts` — TS-дзеркало SQL-функції `submit_match_result` (просування переможця, «падіння» програвшого, walkover, місця, завершення турніру). Тримати синхронно з RPC при змінах.

Знайдено і виправлено тестами: сітка розміщення з «нерівною» кількістю годувальників (напр., 13 гравців → 5 матчів 1-го кола → «за 9» на 8 слотів) могла залишити гравця без суперника назавжди. Тепер сітка розміщення будується як звичайна сітка з bye: `loser_to` може вести одразу в 2-е коло, порожні bye-матчі позначені `walkover` без гравців (у UI — притемнена картка «—»), а RPC рахує «хто ще прийде» з урахуванням матчів нижнього кола (`next_match_id`) і відмовляється класти гравця в уже закритий матч. Перевірено також на живій БД: тимчасовий турнір на 13 гравців розіграно через RPC — статус `finished`, місця 1,2,3,4,5,6,7,7,9,10,11,11,13, застряглих матчів 0.

Не покрито автотестами (ручна перевірка / наступний крок): React-компоненти та сторінки (можна додати @testing-library + jsdom), реєстрація/резерв/пари (тригери в БД), парний розряд у RPC (місця обом партнерам).

## Компонентні тести, експорт, оточення (25.08.2026)

- **Компонентні тести** (jsdom + Testing Library, `vitest.config.ts`, setup у `src/test/setup.ts`): `ScoreInput` (маска, тай-брейк, супер-тайбрейк, формат в один сет), `ResultModal` (кнопка «Зберегти» вимкнена без переможця; RPC викликається з відформатованим рахунком і правильним переможцем; supabase замокано), `CreateTournamentForm` (конфлікт розміру групи, підказка «Вийде N груп», обов'язкова назва).
- **SQL-сценарії на живій dev-БД** (виконано вручну через MCP, тимчасові турніри видалені): резерв — 6 реєстрацій при ліміті 4 → 2 у резерві, вихід учасника → підняття найранішого з резерву, вихід резервіста нічого не змінює; парний — ліміт 2 пари = 4 гравці, 5-й у резерві, вихід обох партнерів видаляє пару і піднімає резервіста.
- **PWA-кеш**: запити до Supabase REST — `NetworkFirst` (кеш лише як офлайн-фолбек, таймаут 5 с), сторедж аватарів — `StaleWhileRevalidate`. Застарілі результати після оновлення більше не показуються.
- **Експорт в Excel** (`src/lib/export.ts`, `xlsx`): пункт «Експорт в Excel» у ⋯-меню турніру (адмін). Аркуші: Турнір (параметри), Учасники (місце, гравець, посів, група, пара, резерв — відсортовано за місцем), Матчі (етап/сітка «за N місце», коло, гравці, рахунок, переможець, корт, час).
- **Оточення**: `.env.development` (dev-проєкт `wwltezcpizbhlroletjx`), `.env.production` (prod — заповнити після створення проєкту; org зараз на ліміті 2 безкоштовних проєктів: `tennis-tournaments` + `smashly`). Скрипти: `npm run dev` / `build` (prod) / `build:dev` / `preview:dev`. Історія міграцій задампована в `supabase/migrations/*.sql`, інструкція розгортання — `supabase/README.md`.

### Повідомлення (план, не реалізовано)
Мінімальний варіант без пушів: таблиця `notifications (id, user_id, kind, payload jsonb, read_at, created_at)` + тригери в БД, що створюють записи на події: (1) «Ваш матч призначено» — коли матч стає `scheduled` і ви в ньому; (2) «Реєстрацію відкрито» — новий турнір у статусі registration (всім, хто підходить за рівнем); (3) «Ви піднялися з резерву»; (4) «Турнір завершено — ваше місце N»; (5) «Дату турніру змінено». UI — дзвіночок у сайдбарі з лічильником непрочитаних, список у випадайці, Supabase Realtime для миттєвого оновлення. Наступний крок — Web Push через PWA (service worker + VAPID + Edge Function), коли базові in-app повідомлення заживуть.

### Ще варто додати (мінімальний набір, за пріоритетом)
1. Редагування турніру після створення (назва/опис/регламент/корти) і виправлення введеного рахунку адміном.
2. Зняття гравця посеред турніру (walkover суперникові).
3. Повідомлення (див. вище).
4. Публічне посилання «поділитися турніром» + Open Graph-прев'ю.
5. Рейтинг клубу (таблиця очок за сезон за місцями в турнірах) — з тих же даних, окрема сторінка.
6. Історія турніру у профілі гравця з посиланнями на сітки.

## Профіль: аналітика за період, публічні профілі (25.08.2026)

- **Публічний профіль** `/players/:id` (лише для учасників): той самий заголовок і аналітика, що й у «Моєму профілі»; картка гравця у списку відкриває профіль цілком (⋯-меню адміна лишається клікабельним поверх). Власний id редіректить на `/me`. Суперники в блоці «Найчастіші суперники» — посилання на їхні профілі.
- **Період аналітики**: вкладки Місяць (за замовчуванням) · 3 місяці · Півроку · Рік · Увесь час · Свій (два поля дати). Фільтрація на клієнті з `user_recent_matches` (view розширено: `opponent_level`, `tournament_id`, `discipline`, `stage`), обчислення в `src/lib/analytics.ts` (тести в `__tests__/analytics.test.ts`). Полиця нагород — завжди за весь час.
- **Нові метрики** (усе з рахунків матчів, рейтингу поки нема): турнірів у періоді; % виграних сетів і геймів (супер-тайбрейк — як сет, не як гейми); тай-брейки В–П; вирішальні сети В–П (матчі з 3 сетів / супер-тайбрейком); камбеки (перемога після програного 1-го сету); «у двох сетах»; поточна серія і найкраща серія перемог; баланс одиночний / парний; найчастіші суперники з особистим рахунком; історія турнірів з місцями (🏆🥈🥉🎖️) та посиланнями.
- **DropdownMenu** тепер рендериться через портал з `position: fixed` (z-100) — меню більше не ховається за сусідніми glass-картками (у них власний stacking context).
- **Демо-історія Стаса** (`tournaments.id` з префіксом `00000000-0000-4000-9000-…`, матчі `md5('hist-N')::uuid`): 9 завершених турнірів вер-2025…лип-2026 (8/16 гравців, одиночні + один парний), місця 1,2,1,3,5,2,1,5,1 → 🏆4 🥈2 🥉1 🎖️1; тестовим користувачам 01–05 рівень 5, 06–10 — 7, 11–15 — 4 (для графіка «за рівнем суперника»). Генератор — `history.cjs` у scratchpad (бібліотека сіток + тестовий engine).

### Профіль v2 (після відгуку 25.08.2026)
- Пікер періоду — компактна «пілюля» `📅 Останні 30 днів` праворуч від заголовка «Статистика» (`RangePicker`): пресети 30 днів / 3 міс / півроку / рік / увесь час / свій період (два поля дати всередині).
- Огляд стиснуто: 4 плитки → картка «Форма» (останні 10, серії, компактний список деталей: турніри, сети %, гейми %, тай-брейки, вирішальні, камбеки, «у двох сетах», одиночний/парний) + донат → два графіки → суперники (топ-5) + історія (5 останніх). Усі списки мають «Усі →».
- Підмаршрути профілю: `/me/awards` · `/me/matches` · `/me/rivals` (і те саме під `/players/:id/…`). Нагороди — групи 🏆🥈🥉🎖️ зі списками турнірів + повна історія; матчі — таблиця з періодом; суперники — повний H2H-список зі смужкою балансу. Полиця нагород клікабельна → awards.
- «Особисті зустрічі з вами» на чужому профілі: рахунок ви:суперник + останні матчі.
- Колір поразок м'якший (`--chart-loss` #e0655c / темна #c85a52).
- Термінологія: «Рівень» → «Кошик» у всіх текстах (фільтри, сортування, онбординг, FAQ, адмін-меню).
- Dev-вхід без SMS для перевірок: тестовому користувачу +380 50 000 00 01 (Андрій Мельник) встановлено пароль `Test-1234-demo` (лише dev-БД); сесію можна отримати через `POST /auth/v1/token?grant_type=password` і покласти в `localStorage['sb-<ref>-auth-token']`.

### Мобільний аудит (25.08.2026)
- Перевірено ширини 390 / 768 / 1024 на всіх сторінках: горизонтального скролу сторінки немає (`main` має `overflow-x-clip`; скролиться лише сітка всередині свого контейнера). Єдиний знайдений overflow — таблиця груп (фіксовані колонки) — виправлено: вужчі колонки на телефоні, аватар прихований, ім'я обрізається.
- Нижня навігація — плаваюча glass-капсула в стилі iOS 26 tab bar: лише іконки (aria-label для доступності), активна вкладка — піднята капсула; safe-area знизу. Вкладки: Турніри · Архів · Гравці · «Ще» (гостю — ще Увійти).
- «Ще» (`/more`) — окремий екран, як у iOS: картка користувача (→ профіль), Мій профіль, Налаштування, Адмін (для адмінів), FAQ, Зв'язатися, **Вийти** (раніше на мобільному виходу не було); гостю — кнопка Увійти. Вкладка «Ще» підсвічена на всіх цих маршрутах.
- Панелі фільтрів (турніри, гравці) на телефоні — сітка 2 колонки, пошук на всю ширину.
- Дрібні мобільні правки: чипи посіву/групи в учасниках не переносяться (ім'я обрізається); матчі груп — двома рядками (мета «Матч 1 · Корт 3 · ~09:15», гравець 1, гравець 2, рахунок праворуч, переможець жирним, для відкритого матчу — «Внести →»); пари на телефоні — партнери один під одним з роздільником замість «/»; тултіп конфлікту пари не виходить за екран; підсторінка матчів профілю на телефоні — картки замість таблиці; «← Назад» на Налаштуваннях, FAQ, Контактах, Адмінці та профілі (лише мобільний); на екрані «Ще» прибрано дубль «Мій профіль» (картка користувача веде в профіль).

# План: абстракція учасника (participant) замість прямих посилань на гравця

Мета: `match` і `tournament` більше не привʼязані жорстко до `profiles`. Між ними зʼявляється
сутність **participant** («сторона»): singles → 1 гравець, doubles → 2, команда → N.
У матчу завжди рівно дві сторони. Побічно закриваємо: `tournament_pairs`+`pair_id` (зникають),
дублювання pair-логіки в RPC (`side_members`, розсилка final_place по парі), і готуємо ґрунт для
standalone-матчів (без турніру) та командних зустрічей.

Статус зараз: `matches.player1_id/player2_id/winner_id → profiles`, парність прикручена через
`tournament_players.pair_id → tournament_pairs`, RPC скрізь розкидають результат по членах пари вручну.

---

## 1. Цільова схема

```sql
create type public.participant_kind as enum ('single', 'pair', 'team');

create table public.participants (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid references public.tournaments(id) on delete cascade,  -- NULL = поза турніром (задел на майбутнє)
  kind           public.participant_kind not null default 'single',
  name           text,                    -- назва команди; для single/pair виводиться з членів
  seed           int check (seed > 0),
  final_place    int check (final_place > 0),
  is_reserve     boolean not null default false,
  group_no       int,
  registered_at  timestamptz not null default now()
);

create table public.participant_members (
  participant_id uuid not null references public.participants(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  role           text not null default 'player',   -- 'captain' | 'player'
  primary key (participant_id, user_id)
);

-- matches: сторони замість гравців
alter table public.matches
  add column side1_id  uuid references public.participants(id),
  add column side2_id  uuid references public.participants(id),
  add column winner_side_id uuid references public.participants(id);
-- ... після переносу: player1_id / player2_id / winner_id видаляються
```

Інваріанти (тригери):
- один user — в одному participant на турнір (unique index на `participant_members` через join, або
  дублюємо `tournament_id` в members і робимо `unique (tournament_id, user_id)` — обираємо друге, простіше);
- кількість членів відповідає `kind` — перевіряється **на момент генерації сітки / старту турніру**
  (constraint-тригер на insert не працює: члени додаються після створення рядка);
- `winner_side_id in (side1_id, side2_id)`.

Що НЕ робимо зараз (але схема готова):
- standalone-матчі: `tournament_id` в participants/matches уже nullable — вмикається окремим етапом
  (partial unique `where tournament_id is not null` + власний RLS-шлях через `match_result_proposals`);
- командні зустрічі: `matches.parent_match_id + rubber_no`, батько між двома team-participant,
  діти — одиночки/пари; рахунок батька = виграні діти. Окремий етап після стабілізації.

Рейтинг (майбутній): результат живе на рівні сторін; рейтингова логіка читає `participant_members`
і розподіляє дельту по гравцях. Нові формати рейтинг не чіпають.

---

## 2. Міграції (поетапно, кожен етап деплоїться окремо)

### M1 — additive: нові таблиці + бекфіл (`20260831100000_participants_core.sql`) ☑ dev 31.08
1. `participant_kind`, `participants`, `participant_members` (+ `tournament_id` у members, RLS: select всім, insert під тими ж умовами, що зараз `tournament_players`/`tournament_pairs`).
2. Бекфіл:
   - singles-турніри: по одному participant на рядок `tournament_players` (перенос seed, final_place, is_reserve, group_no, registered_at) + один member;
   - doubles: по одному participant (`kind='pair'`) на `tournament_pairs`, члени = гравці з цим `pair_id`; seed/final_place/group_no — з рядка капітана (min по парі), `role='captain'` для першого за `registered_at`.
3. Мапінг не потрібен окремою таблицею: `participant_members` (з денормалізованим `tournament_id`) і є мапінг user→participant; пари мапляться через `participants.legacy_pair_id` (видаляється в M5). Додатково M1 містить sync-тригери tournament_players → participants (місток на час переходу).

### M2 — additive: сторони в matches + бекфіл + синхронізація (`20260831100500_matches_sides.sql`) ☑ dev 31.08
1. `side1_id/side2_id/winner_side_id` + індекси.
2. Бекфіл з `player1_id/player2_id/winner_id` через мапінг M1 (для doubles гравець у матчі — капітан пари → його participant).
3. **Тригер синхронізації на перехід**: while старий фронт ще живий — before-тригер на `matches`,
   який при зміні `player1_id/...` проставляє `side*`, і навпаки (для singles — 1:1, для doubles —
   капітан пари). Тримається до M5.

### M3 — RPC на сторонах (`20260831101000_rpc_participants.sql`) ☑ dev 31.08
Переписуються на `side1_id/side2_id`:
- `private.side_members(participant_id)` — тепер тривіальний select з `participant_members` (замість join по pair_id);
- `private.player_side(match, uid)` — по members;
- `public.submit_match_result(p_match_id, p_winner_side uuid, p_score)` — **сигнатура міняється**:
  winner = participant_id, а не user_id. `final_place` пишеться в `participants.final_place` одним
  update (зникають три копії розсилки по парі). Просування по сітці (`next_match_id`,
  `loser_to_match_id/slot`) — той самий код, тільки `side*` замість `player*`;
- `propose_match_result` / `respond_match_result` — аналогічно (`winner_id` у
  `match_result_proposals` стає `winner_side_id → participants`);
- `get_opponent_contact` — контакти всіх членів сторони-суперника;
- reserve-тригери (`tp_assign_reserve`, `tp_promote_reserve`, `tp_cleanup_pair`) → на
  `participants.is_reserve`: doubles більше не множить `max_participants` на 2 — місткість рахується
  У СТОРОНАХ (це і зараз семантика «max = кількість пар», просто без костиля ×2);
- `run_deadline_notifications` — notify по members обох сторін.
Реалізовано без обгорток: сигнатури НЕ мінялись — `p_winner` приймає participant_id АБО (легасі) user_id члена сторони (`private.side_of` нормалізує; колізія неможлива — різні простори uuid). `match_result_proposals.winner_id` до M4 зберігає user_id (капітана сторони-переможця), щоб старий UI показував імʼя. Reserve-тригери лишились на tournament_players до M4 (реєстрація ще пише легасі; синхронізація містком).

### M4 — фронт (див. §3) ☑ 31.08, потім:
Реалізовані відступи від §3 (свідомі, до M5):
- **читання** скрізь на participants/members (`useTournament`, сітки, групи, розклад, подіум, експорт, лічильники списку турнірів), matches — на `side1/side2/winner_side_id`; `myCaptainId` → `myParticipantId`;
- **записи ростеру лишились на легасі-таблицях** (реєстрація, пари, seed, remove — `tournament_players`/`tournament_pairs`): місток M1 синхронізує, reserve-тригери працюють. Переїзд записів + `register_participant` RPC — у M5;
- `proposals.winner_id` досі user id капітана → у UI хелпер `sideNameOfUser`;
- `buildPairs` тепер з participants (`kind='pair'`), `Pair.legacyPairId` — для записів;
- бонус: `max_participants`/лічильники для парних тепер рахують СТОРОНИ (без ×2).

### M5 — cleanup (`20260831120000_drop_legacy_players.sql`) ☑ 31.08
Додатково до списку нижче: переїзд ЗАПИСІВ ростеру на participants (реєстрація/пари/seed/remove + RPC `register_participant`), reserve-тригери на participants, `proposals.winner_id` → side id, `useProfileData` (історія по гравцю) → через `participant_members`.
- переписати analytics-в'юхи (`user_stats`, `user_awards`, `user_stats_monthly`, `user_stats_by_level`,
  `user_recent_matches`) через `participant_members` — статистика лишається ПО ГРАВЦЯХ,
  просто join через members (парні матчі нарешті рахуються обом гравцям, зараз — тільки капітанам ✔ бонус);
- drop: `matches.player1_id/player2_id/winner_id`, тригер синхронізації, обгортки RPC,
  `tournament_players`, `tournament_pairs`, `_migr_participant_of`;
- добити constraints: `winner_side_id in (side1_id, side2_id)`, not-null де можливо.

Прод зараз майже порожній → M1+M2 бекфіл дешевий; головний ризик не дані, а розсинхрон
фронт/бек — тому тригер-місток у M2 і обгортки в M3 обовʼязкові.

**Статус: усі етапи M1–M5 виконані й застосовані на dev 31.08.2026.** Легасі-світ
(`tournament_players`, `tournament_pairs`, `matches.player1_id/player2_id/winner_id`, містки)
повністю видалений; ростер пишеться через `register_participant` / `join_participant` /
`leave_tournament`, адмінські правки — напряму в `participants` (RLS). Наступні етапи за
потребою: командні зустрічі (`parent_match_id`).

### M6 — standalone-матчі (`20260831130000_standalone_matches.sql`) ☑ 31.08
`matches.tournament_id` nullable; `create_friendly_match(opponent)` / `cancel_friendly_match(match)`;
результат — через існуючий propose→confirm (в submit/propose турнірна логіка захищена guard'ом);
`user_recent_matches` через LEFT JOIN tournaments; в історії профілю такий матч показується як
«Товариський матч» і рахується в статистиці гравця. UI створення виклику (кнопка на профілі гравця,
скасування, «мої товариські») — окремий продуктовий етап, БД готова.

---

## 3. Перенос фронту по файлах (порядок = порядок роботи)

**Крок 0.** ☑ `npx supabase gen types` → `src/lib/database.types.ts` (після M2).

**lib (спочатку — все інше сипеться від типів):**
| Файл | Зміни |
|---|---|
| `src/lib/bracket.ts` | `DrawPlayer` → `DrawSide { participant_id, seed, level }` (level пари = середнє членів); генератор пише `side1_id/side2_id/winner_side_id`. Алгоритми (seedOrder, seedingOrder, placement-сітки, loser_to_*) не міняються — тільки назви полів. |
| `src/lib/groups.ts` | те саме: standings по participant_id; `groupOf` — по сторонах |
| `src/lib/export.ts` | `name(participant_id)` через members; колонка «пара» зникає — імʼя сторони і є пара |
| `src/lib/notifications.ts` | payload'и вже містять user_id одержувача — без змін; `winner_id` у meta → імʼя сторони |

**Спільне:** хелпер `sideName(participant, members, names)` + хук `useMyParticipant(tournamentId)`
(замінює розкидані `myCaptainId`-обчислення в TournamentPage) — покласти в `src/lib/participants.ts`.

**pages/tournaments:**
| Файл | Зміни |
|---|---|
| `TournamentPage.tsx` (найбільший) | roster-запит: `participants` + `participant_members` замість `tournament_players(+pair_id)`; `myCaptainId` → `myParticipantId`; знятие з турніру — delete participant (каскад членів); генерація сітки — передає сторони |
| `PairsPanel.tsx` | створення/вступ у пару → insert `participants(kind='pair')` + member; вихід — delete member (+тригер чистить порожню сторону). UI без змін |
| `ParticipantsPanel.tsx`, `AddPlayerModal.tsx` | insert singles-учасника = participant + member (зробити маленький RPC `register_participant(tournament, user_ids[])`, щоб не робити два insert з клієнта) |
| `Bracket.tsx` | `PlayerCell` → `SideCell` (рядок з 1–2 імен); `isMe` = членство; решта — рейменинг полів |
| `ResultModal.tsx` + тест | переможець = сторона (participant_id), виклик RPC з новою сигнатурою |
| `GroupsView.tsx`, `ScheduleView.tsx`, `ScheduleModal.tsx`, `Podium.tsx`, `TournamentCard.tsx` | рейменинг полів + `sideName` |

**Тести:** `lib/__tests__/engine.ts` (спільний двигун симуляції) → сторони; `bracket.test.ts`,
`draws.invariants.test.ts`, `groups.test.ts`, `ResultModal.test.tsx` — механічний рейменинг.
Інваріанти draw-тестів не міняються (кожна сторона рівно раз у R1, матчів N−1 тощо).
E2E-смоук — без змін (гостьовий шлях читає імена).

---

## 4. Порядок і чекпойнти

1. **M1+M2** на dev → старий фронт працює через тригер-місток (перевірити: реєстрація, пара, результат).
2. **M3** → старий фронт далі працює через обгортки.
3. **Фронт** одною гілкою: lib → tests зелені → pages → e2e.
4. Деплой фронту, тиждень спостереження.
5. **M5** cleanup (+ прод: усі файли по порядку, як у supabase/README.md).

Після цього окремими етапами (за потреби): standalone-матчі; `parent_match_id` для командних зустрічей.

# Supabase: dev / prod

- **dev** — проєкт `tennis-tournaments` (`wwltezcpizbhlroletjx`), ключі в `.env.development`. Містить тестових користувачів (+380 50 000 00 01…40) і демо-турніри.
- **prod** — окремий проєкт; ключі в `.env.production`. Створити в Supabase Dashboard (org має ліміт 2 безкоштовних проєкти — треба видалити/призупинити інший або перейти на Pro), потім:
  1. Виконати SQL з `supabase/migrations/*.sql` по черзі (за назвою файлу) у SQL Editor або `supabase db push` через CLI (`supabase link --project-ref <prod-ref>`).
  2. Увімкнути Phone auth (Twilio) у Authentication → Providers, додати test numbers за потреби.
  3. Зробити першого адміна: `update public.profiles set role='admin' where id = (select id from auth.users where phone='380…')`.
  4. Вписати `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` у `.env.production`, зібрати `npm run build` (dev-збірка: `npm run build:dev`).

Файли міграцій — дамп історії з dev (таблиця `supabase_migrations.schema_migrations`); застарілі версії RPC `submit_match_result` замінені маркерами, чинна версія — в останньому файлі.

## Міграції після 26.08 (етап 2 роадмапу)

`20260827090000_notifications_result_confirmation_schedule.sql` — повідомлення, підтвердження результатів, розклад, дедлайни.
Застосувати на dev **і** prod: Supabase Dashboard → SQL Editor → вставити файл → Run (або `supabase db push`).
Що змінюється в поведінці:
- `submit_match_result` тепер лише для адмінів; гравці вносять результат через `propose_match_result`, суперник підтверджує `respond_match_result(match, true/false)`; відмова створює запит адміну.
- Нагадування/прострочені дедлайни: `select public.run_deadline_notifications()` — раз на день. Якщо увімкнено `pg_cron`, job `deadline-notifications` (06:00 UTC) створюється автоматично; інакше викликати вручну або з зовнішнього cron.
- `20260827093000_enable_pg_cron_deadline_job.sql` — вмикає `pg_cron` і створює job. На dev застосовано 27.08.2026.
- `src/lib/database.types.ts` звірено зі згенерованими типами після міграції — збігається.

## Міграції 31.08 (participants, етапи M1–M2 з PLAN-participants.md)

- `20260831100000_participants_core.sql` — `participants` + `participant_members`, бекфіл з `tournament_players`/`tournament_pairs`, односторонні sync-тригери (легасі → participants).
- `20260831100500_matches_sides.sql` — `matches.side1_id/side2_id/winner_side_id`, бекфіл, двосторонній тригер-місток `player* ⇄ side*`.
На dev застосовано 31.08.2026 (бекфіл звірено: 410 tp-рядків → 410 members, 396 сторін, розбіжностей 0). Прод — застосувати файли по черзі. Легасі-колонки і містки видаляються на етапі M5.
- `20260831101000_rpc_participants.sql` (M3) — RPC на сторонах: `submit/propose/respond_match_result` приймають participant_id або user_id, `final_place` пишеться в `participants` (+дзеркало в `tournament_players`), просування по сітці через `side1/side2`, `get_opponent_contact` віддає всіх членів сторони-суперника, `side_members` → `members_of`. Тригер `match_sync_sides` перейменовано на `match_0_sync_sides` (має спрацьовувати до `match_set_deadline`).

## Міграція 31.08 (M5 — фінал participants)

`20260831120000_drop_legacy_players.sql` — RPC ростеру (`register_participant`/`join_participant`/`leave_tournament`), резерв на `participants` (місткість у СТОРОНАХ — пара, що формується, тримає слот), analytics-в'юхи через `participant_members` (парні матчі рахуються обом гравцям), `match_result_proposals.winner_side_id`, drop `tournament_players`/`tournament_pairs`/`matches.player*`/містків. Застосовано на dev; прод — всі файли 20260831* по черзі. Smoke: реєстрація/пара/вихід/резерв-промоушн — ок.

## Міграція 31.08 (M6 — товариські матчі)

`20260831130000_standalone_matches.sql` — матч без турніру: `matches.tournament_id` nullable, RPC `create_friendly_match`/`cancel_friendly_match`, guard турнірної логіки в `submit/propose_match_result`, `user_recent_matches` через LEFT JOIN. Результат підтверджується стандартним propose→confirm. Застосовано на dev, smoke пройшов.

## Міграція 31.08 (M7 — згода і пошук суперника)

`20260831140000_friendly_requests.sql` — виклик приймається суперником (`respond_friendly_invite`), відкритий матч «шукаю суперника» (`create_friendly_match()` без аргументу) + запити на приєднання з підтвердженням хоста (`request_join_friendly`/`respond_friendly_join`), таблиця `friendly_requests`, сповіщення `friendly_invite/friendly_join/friendly_accepted/friendly_declined` і `removed_from_tournament` (зняття з турніру не власною дією). Застосовано на dev, smoke пройшов.

## Міграція 31.08 (M8 — фільтр рівня і вікно 72 год)

`20260831150000_friendly_levels_and_deadline.sql` — `matches.level_min/level_max` для відкритих матчів (сервер не пускає гравця поза діапазоном), підтверджений товариський матч отримує `deadline_at = +72h`; daily job (`run_deadline_notifications`) нагадує за <24 год (`friendly_expiring`) і закриває матч без рахунку (`friendly_expired`, матч видаляється). Застосовано на dev, smoke пройшов.

## Аутентифікація (етап 3, п.4)

Логін тепер email+пароль (+ телефонний OTP як легасі-вхід для старих акаунтів). У Supabase Dashboard → Authentication:
- **Email** provider: увімкнений за замовчуванням. Рекомендація: якщо не потрібне підтвердження пошти — вимкнути «Confirm email» (Providers → Email); UI обробляє обидва режими.
- **Google**: додати Client ID/Secret (Providers → Google) — кнопка вже в UI, без ключів показує «тимчасово недоступний».
- **Phone** provider лишити увімкненим: він потрібен і для легасі-входу, і для верифікації номера на онбордингу (`phone_change` OTP).
- Site URL / Redirect URLs: додати прод-домен і `/reset-password`.

## Міграція 31.08 (M9 — рейтинг гравців)

`20260831160000_player_ratings.sql` — UTR-подібний рейтинг (дизайн: PLAN-rating.md): `player_ratings` + `rating_history`, `private.recalc_rating` (зважене середнє ≤15 матчів/365 днів, вага суперника + щільність геймів, w/o ×0.3, товариські ×0.8), тригер на завершення матчу, бекфіл у два проходи. Застосовано на dev (186 рядків, діапазон 2.00–4.00, аномалій 0).

## Міграція 01.09 (M10 — тренування)

`20260901090000_trainings.sql` — особистий журнал тренувань (`trainings`, RLS «своє — можна», дата не в майбутньому). У рейтинг не входить. Застосовано на dev.

## Міграція 01.09 (M11 — рейтинг v2 за UTR-методологією)

`20260901100000_rating_v2.sql` — до 30 матчів/365 днів, K=2.0, «правило 2.0» (очікувана перемога фаворита при |ΔR|>2 виключається), ваги: формат матчу (Bo3 > 1 сет; короткі/про-сети ×0.85), близькість суперника, надійність рейтингу суперника; стартовий рейтинг згасає до 6 матчів, provisional < 5. Ре-бекфіл двома проходами. Джерела: support.universaltennis.com, spintip.com (правило 2.0, ~5–6 матчів до надійності).

## Міграція 01.09 (M12 — realtime + матчі з гостем)

`20260901110000_realtime_and_guest_matches.sql` — 1) `notifications` додано в publication `supabase_realtime`: повідомлення пушаться по WebSocket (клієнт підписаний в AppLayout, полінг раз на хвилину лишився фолбеком); 2) `create_guest_match` (суперник поза системою: сторона без членів, хост вносить рахунок сам, у рейтинг не йде) + `assign_guest_opponent` («вказати, хто то був» протягом вікна 72 год → далі звичайне підтвердження). Застосовано на dev, smoke пройшов.

## Міграція 01.09 (M13 — парні товариські)

`20260901120000_friendly_doubles.sql` — `create_friendly_doubles(партнер, суперник1, суперник2)`: матч 'pending' + три запрошення; `respond_friendly_invite` став груповим — матч планується (з вікном 72 год), лише коли підтвердили всі, будь-яка відмова розпускає матч і повідомляє решту. Парний рейтинг рахується автоматично. Застосовано на dev, smoke пройшов.

## Міграція 01.09 (M15 — товариський як «івент»)

`20260901130000_friendly_events.sql` — `matches.note/location/is_open/rated`; `create_friendly_event(open, rated, note, location, scheduled_at, level_min, level_max)`; відкритий івент — приєднання миттєве, закритий — запит хостові; вікно рахунку рахується від часу гри (`greatest(now, scheduled_at) + 72h`); нерейтингові матчі не входять у перерахунок рейтингу. Застосовано на dev.

## Тестові акаунти на dev (UI-review)

`uitest1@example.com` / `uitest2@example.com`, пароль `uitest12345` — email+пароль, онбординг пройдено, кошик 4, роль user. Створені SQL-ом для перевірки залогінених екранів; на prod не переносити.
Вхід по телефону тестовим номером не працює, поки номер не доданий у Authentication → Providers → Phone → Test numbers (зараз /auth/v1/otp повертає 422).

## Міграції 02.09 (M16–M17 — івенти: запрошення і корт)

- `20260902090000_friendly_invite_to_event.sql` — `invite_to_friendly(match, user)`: хост кличе гравця у ВЖЕ опублікований івент; відмова на запрошення в івент повертає його в пошук (а не розпускає, як у прямому виклику).
- `20260902091000_friendly_event_court.sql` — `create_friendly_event` приймає `p_court` (клуб лежить у `matches.location`, корт — у `matches.court`).
Застосовано на dev; UI-флоу перевірено кліками: відкритий івент (миттєве приєднання), закритий (запит → список охочих у хоста → прийняття), внесення рахунку зі сторінки івенту.

## Міграція 03.09 (M18 — єдине створення товариського)

`20260903090000_create_friendly_unified.sql` — один RPC `create_friendly(p_mode, …)` на всі варіанти: `seek` (дошка, відкритий/за запитом), `invite` (конкретний гравець, чекає згоди), `guest` (поза системою, одразу scheduled, без рейтингу), `doubles` (партнер + двоє, три запрошення). Усі несуть однакові поля івенту (час, клуб, корт, опис, рівні, rated). Попередні `create_friendly_event` / `create_friendly_match` / `create_friendly_doubles` / `create_guest_match` лишаються в БД, але клієнт користується єдиним.

## Міграція 03.09 (M19 — слоти гравців)

`20260903100000_friendly_slots.sql` — товариський матч зі слотами: моя сторона (я + партнер) і сторона суперників, кожен слот вільний або зайнятий. `matches.is_open` тепер означає «публічний» (видно на дошці), приєднання ЗАВЖДИ через запит із підтвердженням хоста; `matches.duration_minutes` (60/90/120). Нове: `add_friendly_player(match, user, side)` — хост кличе гравця у конкретний слот; `respond_friendly_join` сажає охочого в перший вільний слот; матч стає підтвердженим, коли слоти заповнені й усі запрошення прийняті (`private.friendly_try_schedule`). Відмова на запрошення звільняє слот, матч лишається.

## Міграції 03.09 (M20–M21 — анонімний гравець, тривалість 1–12 год)

- `20260903110000_friendly_anonymous_and_duration.sql` — окремого «режиму гостя» більше немає: якщо матч зіграно, а слот суперника ніхто не зайняв, при внесенні рахунку сторона створюється як анонімний «Гравець» (`private.friendly_fill_anonymous`). Новий RPC `submit_friendly_result(match, i_won, score)`: якщо на протилежній стороні є люди — йде через propose→confirm, якщо ні — записує одразу. `duration_minutes` тепер 60–720 (крок 30). `create_guest_match` видалено.
- `20260903120000_assign_after_result.sql` — `assign_guest_opponent` працює і після внесення рахунку, поки не вийшло 72-годинне вікно; після призначення рейтинг обох сторін перераховується.

## Прод-проєкт (ref `iwghettslvobzcckvoth`) — рунбук

Стан на 2026-09-04: схема, `pg_cron`, бакет `avatars` і перший адмін уже на місці, база порожня (0 турнірів / матчів / участей). Залишилися кроки 2, 3 і 6 — вони робляться в Dashboard та Vercel.

1. **Міграції.** ✅ Застосовано. Уся схема лежить в `supabase/migrations`; історичні файли накатані блоками через MCP, а `supabase_migrations.schema_migrations` заповнено версіями всіх 47 файлів — тому наступний `db push` побачить їх як застосовані й накатить лише нові. Для нового проєкта з нуля:
   ```bash
   npx supabase login                              # або export SUPABASE_ACCESS_TOKEN=...
   npx supabase link --project-ref iwghettslvobzcckvoth
   npx supabase db push                            # застосує всі файли й запише їх у schema_migrations
   ```
   Бекфіл-міграції (participants, matches.side*, рейтинг) на порожній базі — no-op, демо-даних вони не створюють.
   `pg_cron` вмикається міграцією `20260827093000`; якщо проєкт не дає створити extension із SQL — увімкнути його в Database → Extensions і повторити push.

2. **Auth → Providers.**
   - *Email*: увімкнений. Якщо не хочемо підтвердження пошти — вимкнути «Confirm email» (UI обробляє обидва режими).
   - *Phone*: увімкнути + Twilio (потрібен для верифікації номера на онбордингу). Для тестів — Test numbers.
   - *Google*: вставити Client ID/Secret з Google Cloud (redirect URI дає сам Supabase). Без ключів кнопка в UI показує «тимчасово недоступний».

3. **Auth → URL Configuration.** Site URL = домен Vercel; у Redirect URLs додати той самий домен і `<домен>/reset-password` (інакше лист скидання пароля веде в нікуди).

4. **Storage.** Бакет `avatars` створює міграція `20260824105205`, окремо робити нічого не треба — перевірити, що він приватний і політики на місці.

5. **Перший адмін.** ✅ Створений: email і телефон підтверджені, `role = 'admin'`, `is_onboarding_finished = false` — тобто перший вхід проведе через онбординг (стать, рівні). Пароль тимчасовий, змінити через «Забули пароль?». Для наступного адміна:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = '<email>');
   ```
   Якщо юзер створюється прямо в SQL, а не через Auth: токен-колонки в `auth.users` (`confirmation_token`, `recovery_token`, `email_change*`, `phone_change*`, `reauthentication_token`) мусять бути `''`, а не NULL — інакше GoTrue віддає 500 на вході з паролем.

6. **Ключі у фронт.** `.env.production` уже вказує на прод (`https://iwghettslvobzcckvoth.supabase.co` + publishable key). Ті самі значення треба прописати у Vercel → Project → Settings → Environment Variables (Production), інакше збірка на Vercel піде зі старими.

7. **Перевірка.** `select count(*) from public.participants;` (0), `select * from public.player_ratings limit 1;` (порожньо), Advisors → Security без ERROR, і живий смоук: реєстрація → онбординг → створення турніру → генерація сітки → внесення результату.
   Advisors на 2026-09-04: один ERROR `security_definer_view` на `public_player_names` і WARN-и `authenticated_security_definer_function_executable` на RPC — і те, й інше навмисне (в'юха дає гостям читати імена, RPC самі перевіряють права через `auth.uid()`). Окремо WARN «Leaked Password Protection Disabled» — варто увімкнути в Auth → Policies, коли підключимо реальних юзерів.

## Міграція 28.09 (адмін відповідає на pending-результат)

`20260928110000_admin_responds_to_proposal.sql` — `respond_match_result` тепер приймає й адміна: підтвердження записує результат і сповіщає обидві сторони; відхилення закриває пропозицію без спору (сповіщення `result_rejected_admin` тому, хто вносив), адмін вносить результат вручну в тій самій модалці. Застосовано на dev 28.09.2026; прод — виконати файл.

## Міграція 28.09 (гравці узгоджують час матчу)

`20260928120000_match_schedule_proposals.sql` — таблиця `match_schedule_proposals`, RPC `propose_match_schedule(match, time, court?, location?)` і `respond_match_schedule(match, accept)`. Згода записує час/корт/місце в матч (тригер `match_schedule_notify` мовчить, обидві сторони отримують `schedule_accepted`); відмова шле `schedule_declined`. Час, виставлений адміном напряму, закриває відкриту пропозицію. Тільки багатоденні турніри в UI. Застосовано на dev 28.09.2026; прод — виконати файл.

## Міграція 26.12 (імена лише для читання, телефон лише в турнірі)

`20261226140000_close_player_names_and_contacts.sql`: через в'юху `public_player_names` гість міг перейменувати або видалити гравця, тепер вона лише для читання. `get_opponent_contact` віддає телефон тільки в матчах турніру: раніше вистачало створити товариський матч із людиною. Наявні дані не змінюються. Застосовано на dev 26.12.2026; прод: виконати файл.

## Тести бази

`supabase/tests` накочує всі міграції на порожній Postgres у пам'яті (PGlite, без Docker) і перевіряє результати, сітки та права. Запуск: `npx vitest run supabase/tests` або разом з усім через `npm run verify`. Dev і прод тести не чіпають. Нова міграція підхоплюється сама.

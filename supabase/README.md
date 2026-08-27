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

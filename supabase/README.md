# Supabase: dev / prod

- **dev** — проєкт `tennis-tournaments` (`wwltezcpizbhlroletjx`), ключі в `.env.development`. Містить тестових користувачів (+380 50 000 00 01…40) і демо-турніри.
- **prod** — окремий проєкт; ключі в `.env.production`. Створити в Supabase Dashboard (org має ліміт 2 безкоштовних проєкти — треба видалити/призупинити інший або перейти на Pro), потім:
  1. Виконати SQL з `supabase/migrations/*.sql` по черзі (за назвою файлу) у SQL Editor або `supabase db push` через CLI (`supabase link --project-ref <prod-ref>`).
  2. Увімкнути Phone auth (Twilio) у Authentication → Providers, додати test numbers за потреби.
  3. Зробити першого адміна: `update public.profiles set role='admin' where id = (select id from auth.users where phone='380…')`.
  4. Вписати `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` у `.env.production`, зібрати `npm run build` (dev-збірка: `npm run build:dev`).

Файли міграцій — дамп історії з dev (таблиця `supabase_migrations.schema_migrations`); застарілі версії RPC `submit_match_result` замінені маркерами, чинна версія — в останньому файлі.

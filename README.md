# TennisApp — Transcarpatia Tournaments

PWA для локальних тенісних турнірів: реєстрація за телефоном, одиночний і парний розряди, три формати (класична сітка, сітка з розіграшем усіх місць, групи + сітки), розклад по кортах, введення результатів гравцями, профіль зі статистикою, адмін-панель.

**Стек:** React 19 · Vite · TypeScript · Tailwind CSS v4 · TanStack Query · Supabase (Postgres, RLS, RPC) · Vitest.

## Запуск

```bash
npm install
cp .env.example .env.development   # вписати ключі dev-проєкту Supabase
npm run dev
```

- `npm test` — юніт, сценарні та компонентні тести
- `npm run build` — prod-збірка (`.env.production`), `npm run build:dev` — збірка з dev-ключами
- `npm run lint` — Biome

Схема БД і порядок розгортання — [supabase/README.md](supabase/README.md); продуктова документація та рішення — [PLAN.md](PLAN.md).

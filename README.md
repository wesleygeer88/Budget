# Life App

A family Life App. The first module is **Budget**, rebuilt from our Google Sheets budget (2023–2026). More modules will follow.

## Stack
- React + TypeScript (Vite), mobile-first and installable to the home screen
- Supabase (Postgres + auth) for data and login (planned)
- Hosted on Vercel (planned)

## Structure
- `src/core/`: the app shell (navigation, layout) and the `LifeModule` contract
- `src/modules/`: one folder per module; register new ones in `src/modules/registry.ts`

## Develop
```bash
npm install
npm run dev
```

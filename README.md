# Life App

A family Life App. The first module is **Budget**, rebuilt from our Google Sheets budget (2023–2026). More modules will follow.

## Budget: how it works
- **Last month's income funds this month.** Income logged in December is what January gets to spend.
- Each month: income − fixed bills − everyday budgets (Tithing = 10% of income) − savings-goal payments = **leftover**.
- The leftover is split across **savings banks by %**. The default bank (General) gets any unassigned %, plus whatever was under- or overspent in everyday categories.
- Spending categorized to a bank comes out of that bank. Balances roll over automatically from the budget's start month.
- **Month end:** enter what's actually in each account. The app compares the cash you hold against what the cash-only banks promise and what's held for next month, and shows **short / over**.
- **Import:** bank/card statements (CSV or Excel) with auto-categorization that learns as you go and duplicate detection; old yearly budget sheets (.xlsx) for history.

## Stack
- React + TypeScript (Vite), mobile-first
- Data is stored in the browser for now (`src/modules/budget/lib/store.tsx` has a `BudgetRepository` interface so a shared backend can replace it)

## Structure
- `src/core/`: the app shell (navigation, layout) and the `LifeModule` contract
- `src/modules/`: one folder per module; register new ones in `src/modules/registry.ts`
- `src/modules/budget/lib/calc.ts`: all budget math (unit tested in `calc.test.ts`)

## Develop
```bash
npm install
npm run dev
npm test
```

# Life App

A family Life App with four sections: **Budget** (rebuilt from our Google Sheets budget, 2023–2026), **Tasks**, **Routines** and **House**.

Working on it? Start with [CLAUDE.md](CLAUDE.md) (how we work, where things are, how to test) and [docs/STATUS.md](docs/STATUS.md) (where things stand). The app explains itself under **Help**.

## Budget: how it works
- **Last month's income funds this month.** Income logged in December is what January gets to spend.
- Each month: income − fixed bills − everyday budgets (Tithing = 10% of income) − savings-goal payments = **leftover**.
- The leftover is split across **savings banks by %**. The default bank (General) gets any unassigned %, plus whatever was under- or overspent in everyday categories.
- Spending categorized to a bank comes out of that bank. Balances roll over automatically from the budget's start month.
- **Month page:** Everyday spending and Fixed bills sit side by side, with Savings banks (and goals) across the full width below; phones stack them in that order. Click or tap any category row to show only its transactions in the list below (the page scrolls down to it). **Show all**, or clicking the row again, brings everything back, and the pick stays when you change months. Press a transaction's name to change it; deleting shows **Undo**. The month is in the address (`?m=2027-01`).
- **Transactions page:** every month at once, searched on the server (`GET /api/budget/search`): words in the description, category or person, an amount, and a category, month or year and person, with totals per month. **Download** makes a CSV of everything found, which Excel opens with é and emoji intact. Numbers in **History** link to it.
- **Splitting:** a purchase over several categories is one transaction per category with a shared `split-…` batch id (`lib/split.ts`), so all the math keeps counting plain transactions. Its window always shows the whole purchase (`GET /txns?batch=`) and saves all parts together (`PUT /txns`). The statement and receipt imports put the parts back together when they look for duplicates.
- **Moving money** between banks or goals is its own record (`budget_moves`), not spending: it only changes what each one holds. A bank's own page (`/budget/banks/<id>`) shows month by month what was added, spent and moved.
- **Setup counts from a month:** a changed amount, share, goal or removed category counts from this month (or next month, or the beginning: **Changes below count from**), and earlier months keep what they had (`Category.past`, see `at` and `changeCategory` in `calc.ts`). Removed categories can be brought back; removing a bank that still holds money asks where it should go. Rows are dragged into order by their ⋮⋮.
- **Start 2027** (`components/StartDialog.tsx`, `lib/start.ts`): asked once, from **Getting started** on Month, and again from Setup when something needs correcting. The accounts and cards are saved as the close of the month before the budget starts, that month's pay as its income, and each bank's and goal's part as its starting balance, so Month end carries on from there.
- **Month end:** enter what's actually in each account. The app compares the cash you hold against what the cash-only banks promise and what's held for next month, and shows **short / over**.
- **Import:** bank/card statements (CSV or Excel) with auto-categorization that learns as you go and duplicate detection; old yearly budget sheets (.xlsx) for history. A statement's lines share a batch id, so the whole import can be taken back (Undo right after, or **Last imports**).
- **Adding by hand** suggests what was typed before, says when the same amount is already there from about the same day, and says what's left in the category afterwards (`lib/left.ts`).
- **Sums:** the amount of a transaction can be a sum, like `=133+234` or `12.50x4` (+ - / x and parentheses; `lib/sums.ts`). The answer shows while typing and is what's saved. It works in Add and Edit transaction, Split, Log and a receipt's Total paid (`components/AmountInput.tsx`); on touch screens there are buttons for the signs.
- **Log** (Month page, Everyday spending): Electric, Gas and Water each have a small **Log** button (on phones, just under the amount). Type a bill amount and press **Add** (or Enter): it's added to that line for the month on screen right away, and listed under Transactions as "Electric bill" (or Gas, Water bill). A bill logged here and also imported from a bank statement would count twice, so leave it out of the import. The rows are found by name (`src/modules/budget/lib/utilities.ts`).

## Search
**Search** (top left, Ctrl+K or ⌘K, `/`, or the magnifier on phones) looks in every section at once: `src/core/Search.tsx` is the window, `src/core/find.ts` decides what fits and how well (accents and one or more don't matter), and each section says what it has in its `lib/find.ts` (`useFind` in the `LifeModule`). Budget asks the server (`GET /api/budget/find`), because the other sections don't have its data.

## Ask Claude
**Ask Claude** (under Search, or the speech bubble on phones) is one chat over all sections. It answers questions and makes changes.
- `worker/ask.ts` (`POST /api/ask`) runs the conversation with Claude; `worker/askRead.ts` holds what it can look up. Lookups go through the sections' own APIs and math (`calc.ts`, `filter.ts`, `derive.ts`), so its numbers are the ones on the pages. The browser sends the person's own day, time and time zone, because the server's clock is in UTC.
- `worker/askChange.ts` holds what it can change. Each tool works out the requests to the sections' APIs that make the change, and the ones that undo it. Most are made right away and come back with their Undo. Deleting, moving money and changing Setup are never made by the server on Claude's word: they go to the browser as a proposal, and the person's press on the button sends them.
- `src/core/AskClaude.tsx` is the chat. The conversation is kept in the browser tab only; what Claude looked up isn't kept.
- It needs the `ANTHROPIC_API_KEY` secret on the Worker, like House's Ask and reading receipts. Checks never call Claude: `worker/ask.test.ts` uses a stand-in.

## Tasks: how it works
A shared to-do list for both of us, separate from the budget.
- **Inbox, Today, Upcoming**, projects with sections, sub-tasks, labels, priorities (P1–P4), assigning to a person, and a Completed log. On phones, **Browse** has the projects, filters, labels and the rest.
- **Filters** save a list in one line, like `(overdue | today) & p1` or `#Home & !@waiting, no date`; the language is in `lib/filter.ts` (unit tested) and in Help. Filters follow when a project, section or label gets another name.
- **Projects** can sit inside each other (`lib/projects.ts`), be dragged into order, marked as favorite (labels and filters too), duplicated, and archived: then their tasks don't show anywhere else.
- **Quick add** (press **Q** anywhere, or "Add task"): one line holds everything, e.g. `Pay water bill tomorrow 5pm #Home /Bills @errand p1 +Allie`, with suggestions after `#`, `/`, `@` and `+`. The name of an open task reads what's added to it the same way (`components/useLine.tsx`, `lib/quickAdd.ts`); words that were there before stay words.
- **Dates in plain words**: `today`, `fri`, `next week`, `in 3 days`, `dec 25`, `5pm`, `in 2 hours`; repeating: `every day`, `every mon, fri`, `every other month on the 15th`, `every 2nd sat`, `every last workday`, `every day until june 1`, `every! 3 days` (counts from when it's done). When completed, a repeating task moves to its next date after today and its sub-tasks open up again.
- Paste several lines to add several tasks at once. **Select tasks** (or Ctrl/⌘ and Shift + click) changes several at once; **Reschedule** moves everything overdue. Lists work from the keyboard (`lib/useListKeys.ts`; the keys are in Help).
- **Display** (per person and per list, table `task_views`): list or board, grouping, sorting, completed tasks. Every list is a `TaskPage` made of parts; `lib/arrange.ts` groups and sorts (unit tested).
- **Deadline** next to the date (`{apr 15}` when adding); it moves along when a repeating task does, and brings the task into Today on its day.
- **Reminders** (`lib/reminders.ts`, unit tested; table `task_reminders`, one person's): a task with a time reminds at that time, or so long before it (Goals and reminders); others are added in the task or typed as `!30m`, `!sat 9am`. They show as a message, and as a notification on computers, while the app is open (`src/core/reminders.tsx`, also used by Routines).
- **Goals** (`lib/goals.ts`, unit tested; table `task_settings`, one row per person): tasks a day and a week, with streaks that skip your days off. A ring on Today, charts, Show older and one person's tasks on Completed.
- **Comments** on a task, by either of us. **Duplicate** copies a task with its sub-tasks, **Complete forever** ends one that repeats.
- Completing and deleting show an **Undo**; deleted things stay in **Recently deleted** for 30 days. Drag tasks to reorder, between sections, or onto another day in Upcoming (press and hold on a phone). On phones, swiping a task right checks it off and left opens its date (`src/core/swipe.ts`; not on boards, which scroll sideways).
- A finished task can be read again from Completed for 30 days. When a sub-task opens again, the finished tasks it's in do too. A sub-task sent to a task that was finished in the meantime becomes a task of its own (`whereThereIsRoom` in `worker/tasks.ts`).
- Date logic lives in `src/modules/tasks/lib/dates.ts` (unit tested); the API is `worker/tasks.ts`.

## Routines: how it works
Guided routines for both of us: a routine is a short list of steps, each with its own timer, played one step at a time.
- **Today**: the next routine due ("Up next", highlighted when it's time to start), everything scheduled today with done / later / missed, and a Mine / Everyone's switch. Each row's ⋯ has **Mark as done** (a run without times, `byHandPayload`; for another day it's on the routine's page), **Skip today** and **Take a break…**; ⋯ at the top takes a break from all of yours. Days off (`routine_breaks`, one person's) don't break a streak, aren't missed and have no reminders.
- **Routine page**: emoji, name, cue ("After waking up"), days, start time, reminder (at the start or up to an hour before), whether the next step starts by itself, who it's for (one person, each of us, or `either`: one of us is enough, `runsFor`), color. Steps have an emoji, a length (`5`, `90s`, `1:30`, `1h 10m`) and notes; drag to reorder, play a single step, add from suggestions. Shows the finish time, streaks and recent runs.
- **Player**: big countdown ring for the current step; the next step starts when you check this one off (**Space**), and it keeps counting into overtime; with "Start the next step by itself" on (`auto_next`), a step whose time ran out is done as of that moment (`catchUp`). **Up next** lists every step still to come (press one to do it now; the ones skipped over come right after). **Do later** (L) moves the step to the end of this run, **Skip** (S), **Pause** (P), **+1 min**, **Back**; shows ahead/behind the plan and the expected finish. Its ⋯ has the sounds (time up, halfway, names out loud; kept per device) and **Edit the routine**: the run follows changes to the routine (`follow`). Keeps the screen on, shrinks to a mini bar (Esc). Survives a page reload. Starting another routine asks first. Afterwards, steps far off their plan can be changed to the real time.
- **Week**: a week planner with each scheduled routine placed at its start time and sized by its length, side by side when they overlap; past days show done/missed. On phones it opens at today.
- **Stats**: finished, time spent and share of the plan over 7 days, 28 days or 12 months, compared to the days before; a past-year heatmap, streaks, per-step time insights (average vs planned, with a one-click "use the average"), and full run history.
- **Templates**: morning, evening wind-down, focus session, workout, leaving the house, weekly reset, bedtime.
- Reminders show as a message with Start (it stays until answered) and, on computers, a browser notification, while the app is open in a tab.
- Deleting a routine, step or run shows **Undo**; routines stay in **Recently deleted** (bottom of the Routines page) for 30 days. Rows are only marked `deleted_at`, never erased.
- Data: `routines`, `routine_steps`, `routine_runs` (one row per play), `routine_run_steps` (one row per step played) in `migrations/0004_routines.sql`, `routine_breaks` (days off) in `0014`; the API is `worker/routines.ts`; player and time logic in `src/modules/routines/lib/` (unit tested).

## House: how it works
Where things are and what the house needs.
- **Ask**: matches from all of House show while you type, also for a question ("Where is the drill?"). Send asks the assistant, tells it something, or gives it a photo; it answers from what's saved and saves what you tell it. The assistant needs `ANTHROPIC_API_KEY`.
- **Things**: everything by room, spot and bin, with category, how many, notes, facts, its repairs and maintenance, and the Budget purchase it came from. Something in a bin is wherever the bin is. **Categories** renames, adds and deletes them.
- **House info**: filters, shutoffs, sizes, paint. No door codes or passwords.
- **Maintenance**: repeating upkeep. Each one is a repeating task in Tasks; **✓ Done** here checks that task off. Its list follows its place, or its thing's place (`upkeepList` in `src/modules/house/lib/lists.ts`): the section of Chores and scheduled tidy or Outdoors for that place or the nearest one around it, else General. Sections and places are matched by id, then by name.
- **Repairs and projects**: what broke, who fixed it, warranties, planned cost, and what it really cost from linked Budget transactions. The open tasks of Projects and To dos in Tasks show at the top; they're stored only in Tasks.
- **Contractors** and **Utilities**: who to call (one tap), and what each company costs per month (from its Budget category).
- Deleting shows **Undo**, and everything but categories stays in **Recently deleted** for 30 days. Rows are only marked `deleted_at`; `withoutDeleted` in `worker/house.ts` works out what the house looks like without them (what was in a deleted bin or room shows one level up).
- House's version number also moves when Tasks or Budget change, because it shows due dates and costs from there.
- Data: the `house_*` tables in `migrations/0005_house.sql`; the API is `worker/house.ts`, the assistant `worker/houseAi.ts`.

## With no signal
Changes stay on the device and go out by themselves once the server can be reached (`src/core/useServerCopy.ts`). A bar at the top says when the server can't be reached or the sign-in has run out. When the server answers with an error of its own (a hiccup), the same change is sent again up to three times before it's taken back.

The same bar says when the app was updated while it was open: the page looks at the start page now and then, and an updated app has another script in it (`src/core/newVersion.ts`).

## On our phones
The app installs like a normal app (no app store). Open the app's address and sign in, then:
- **iPhone (Safari):** Share button → **Add to Home Screen** → Add.
- **Android (Chrome):** ⋮ menu → **Add to Home screen** → **Install**.
It opens full screen with its own icon. On phones a bottom bar switches between sections; each section keeps its own tabs at the top. Install pieces: `public/manifest.webmanifest`, the icons in `public/`, and the tags in `index.html`.

## Stack
- React + TypeScript (Vite) front end
- Cloudflare Worker (`worker/`) serves the app and a small JSON API at `/api/*`
- Cloudflare D1 database (`migrations/`), shared by everyone who signs in. Every record is its own row (one per transaction, category, account, rule, task...), money in whole cents. The Budget loads settings plus monthly totals, and transactions one month at a time, so it stays fast with decades of history.
- Cloudflare Access in front of the app for sign-in (the Worker reads the signed-in email)
- GitHub Actions deploys `main` (`.github/workflows/deploy.yml`), applying new migrations first

## Cloudflare setup (once)
1. Create a D1 database named `life-app` and put its id in `wrangler.jsonc`.
2. Create an API token with *Workers Scripts: Edit* and *D1: Edit*; add it to the repo's GitHub secrets as `CLOUDFLARE_API_TOKEN`, with your account id as `CLOUDFLARE_ACCOUNT_ID`.
3. Run the *Deploy to Cloudflare* workflow (or push to `main`).
4. In Zero Trust, add an Access application for the app's address allowing the family's emails, then set `REQUIRE_ACCESS` to `"true"` in `wrangler.jsonc`.

## Structure
- `src/core/`: the app shell (navigation, layout), what the sections share (windows, messages, saving), Help, and the `LifeModule` contract
- `src/modules/`: one folder per module; register new ones in `src/modules/registry.ts`
- `src/modules/budget/lib/calc.ts`: all budget math, worked from monthly totals (unit tested in `calc.test.ts`)
- `worker/`: one API file per module (`budget.ts`, `tasks.ts`, `routines.ts`, `house.ts`) mounted under `/api/<module>/`, plus `ask.ts` for Ask Claude, sharing helpers in `http.ts` and `db.ts`

## Develop
```bash
npm install
npm start      # full app + local database at http://localhost:8787
npm run dev    # front end only (no data; use npm start for the full app)
npm test       # unit tests and server tests
npm run e2e    # browser checks (Playwright): builds the app, runs it on throwaway local databases, clicks through pages
```

Every pull request runs the unit tests, the build and the browser checks on GitHub (`.github/workflows/ci.yml`).
Any change to what you see on a page comes with a browser check in `e2e/` that the page loads and its main buttons work.
Any change to server code that saves or loads data comes with server tests (`worker/*.test.ts`), which run on a real, empty in-memory database.
Checks use made-up data (`e2e/fixtures/`, `e2e/app.ts`), never real data. The real-life situations they cover are listed in [docs/situations.md](docs/situations.md).

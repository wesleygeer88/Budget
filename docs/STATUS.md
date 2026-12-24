# Status

Where the Life App stands. What changed is in the log at the end. Keep this page short and true.

## Now
All four sections are live and shared by W and Allie: Budget, Tasks, Routines, House. The house budget starts for real in
2027; until then the numbers in Budget are for trying it out.

**In progress (night of December 24, 2026, requested by Wesley Geer):** finishing the app overnight. The plan and the
choices made so far are in `docs/overnight/plan.md`; what works and what doesn't yet is in `docs/situations.md`.

## Open
- The situations marked "not yet" in `docs/situations.md`: bugs to fix first, then missing features.
- W was asked separately whether to clear the 2026 budget transactions to try balancing February. Leave the real data alone.

## Needs W
Things that need an account, a key, money, or a yes from W because they touch sign-in or delete data:
- `ANTHROPIC_API_KEY` in Cloudflare, if it isn't there yet: House's Ask and reading receipts need it.
- Photos and files (item photos, receipts, manuals) and a nightly backup outside the database need Cloudflare R2 turned on.
- The server trusts the email Cloudflare Access puts on each request. Checking Access's signed token as well would be safer.
- The old, unused tables `budget_config` and `budget_months` can be deleted once W is happy with the budget.
- Reminders while the app is closed need push notifications (a service worker and a key pair).

## Log
Newest first. Everything here was requested by Wesley Geer.

| Date | Change |
|---|---|
| 2026-12-24 | Tasks, goals and reminders: a goal per day and week with streaks and days off, a ring on Today, charts by project on Completed, and Show older there (table `task_settings`, migration 0015); a task with a time reminds you at that time, others are added under Reminders or typed as `!30m` (table `task_reminders`), both per person. The reminder code is shared with Routines now (`src/core/reminders.tsx`), as are streaks and days of the week (`src/core/days.ts`). Fixed on the way: small panels in an open task were cut off on phones; reminders in Routines failed on Android when notifications were allowed. |
| 2026-12-24 | Routines features: days off per person (table `routine_breaks`, migration 0014) with Skip today and Take a break, for one routine or all of yours, which keep streaks and stop reminders; "Start the next step by itself" (`routines.auto_next`, off by default); a ⋯ menu in the player with sounds (time up, halfway, step names out loud, per device) and Edit the routine, and the player follows changes made while it runs; "Change the plan?" after a run; reminders up to an hour ahead (`routines.remind_before`); Stats over 7 days, 28 days or 12 months compared to before. Steps without a set time count up and are never "behind". A routine that belongs to one person shows that person's streak. Long names show in Week. |
| 2026-12-24 | Search over the whole app (Ctrl+K, `/`, Search in the sidebar, the magnifier on phones): tasks, routines, House, categories and transactions, pages and Help, with recent picks, ways to add something, and "Add task" for what isn't found. It replaces the search box in Tasks' sidebar and Browse; Search tasks is now a page with its own box. Android's Back button closes the window on top, and the app's icon has shortcuts (manifest). A running routine shrinks to its bar when you go to another page. `?add=1` opens the Add window on Month, Today and Things, `?t=<id>` a transaction on Month. |
| 2026-12-24 | Budget features: Split when adding or changing a transaction (one row per category, tied by a `split-` batch id); Move money between banks and goals (table `budget_moves`, migration 0013, also in backups), also offered when a bank with money in it is removed; the Transactions page searches every month on the server and downloads what it finds; a page per bank with its months; numbers in History open their transactions, with an average a month; categories dragged into order in Setup. The spreadsheet reader loads only when a file is opened, so the app starts with about 40% less to download. House's purchase search no longer fails on long texts. |
| 2026-12-24 | Tasks, display and deadlines: every list can be a board, grouped and sorted, per person (table `task_views`, migration 0012); completed tasks can show in projects, labels and filters; deadlines (`tasks.deadline`) with `{apr 15}` in quick add, in filters and in Today on their day; sections can be moved up and down and stay folded on that device. |
| 2026-12-24 | Tasks, filters and projects: saved filters (table `task_filters`, migration 0011) with their own page and a count while typing; the Labels page is now Filters & labels; favorites for projects, filters and labels; projects inside projects, dragged into order, duplicated, and archived; tasks can be dropped on a project, Inbox or Today in the sidebar; search also looks in comments and in what was done. The old "Priority 1" page nothing linked to is gone (the filter `p1` does that). |
| 2026-12-24 | Tasks, first features: comments (table `task_comments`, migration 0010); Select tasks with a bar that dates, moves, prioritizes, labels, assigns, completes, duplicates or deletes several with one Undo; Reschedule picks the day for everything overdue; keyboard shortcuts for lists; Duplicate with sub-tasks; Complete forever; on phones an open task shows date, priority and person right under its name. |
| 2026-12-24 | House fixes: every delete can be undone and is listed under Recently deleted for 30 days (rows are marked: migration 0009); two people editing the same thing both keep their changes; things in a bin are wherever the bin is, and a bin can't end up inside itself; Categories can be renamed; Ask finds anything in House while you type; phone numbers, emails and websites are links; ✓ Done on Maintenance, a reminder can be taken off, and it follows Tasks at once; warranties say when they've ended; a repair finished at night gets that day's date. |
| 2026-12-24 | Budget fixes: Month opens on the current month and keeps its month in the address; a transaction can be changed, and deleting one can be undone (rows are marked: migration 0008); amounts, shares, goals and removals in Setup count from a month on, so past months and their bank balances stay as they were; removed categories still show where they have spending and can be brought back; a new transaction carries the name of whoever is signed in; restoring asks first, downloads the old data and keeps House's links; Setup fits on phones. One effect on old numbers: spending in a category that was removed before now counts in its month, so a past bank balance can shift by that much. |
| 2026-12-24 | Routines fixes: every step still to come is listed while playing (also on phones) and can be jumped to; reminders stay until answered; starting another routine asks before stopping the one running; notes stay on Back; the screen stays on. Deleting a routine, step or run can be undone (rows are marked: migration 0007), deleted routines are listed for 30 days. Week opens at today on phones and puts routines at the same time side by side. Runs of more than 100 steps save. |
| 2026-12-24 | Tasks fixes: a repeating task finished late goes to the next date after today; its sub-tasks open up again; moving one keeps it repeating; many more ways to say a schedule; "chapter 3/4" and "2nd floor" aren't dates. Deletes can be undone and are listed under Recently deleted for 30 days (rows are marked, never erased: migration 0006). Pasting a list adds several tasks, press and hold drags on phones, web addresses are links, Back closes an open task (it's in the address as `?task=`). |
| 2026-12-24 | Groundwork: Help (`/help`) with a part per section and What's new; phone tabs, windows, messages and Undo that work the same everywhere; changes wait on the device when there's no signal; "This page isn't here" page; page names in browser tabs; Browse on phones in Tasks; server tests for every section; 128 real-life situations as browser checks; these notes. Fixed on the way: renaming a person in Tasks never saved; an open task could put an old name back over the other person's change; a maintenance item sent twice made two tasks. |
| 2026-12-18 | Month page: Everyday spending and Fixed bills side by side, click a category to filter (#16). Log buttons for electric, gas and water (#15). Banks page: same-size bars, amounts beside names (#11 to #14). Browser checks (#12). |
| 2026-12-18 | Import button for receipts and statements (#10). |
| 2026-12-17 | Installs on phones, with a bottom bar (#9). |
| 2026-12-10 | House (#8), sidebar shows only the section you're in (#7), Routines (#6), one database row per budget record (#5), Tasks (#4). |
| 2026-12-05 | Budget as a full web app on Cloudflare, with sign-in (#1 to #3). |

# Life App: notes for whoever works on it next

A private web app for W (Wesley Geer) and Allie: **Budget**, **Tasks**, **Routines** and **House**, on computers and
phones. Live at https://life-app.wesleygeer.workers.dev (behind a Cloudflare Access sign-in).

Read `docs/STATUS.md` next: where things stand, what's open, and what changed when and why. `README.md` explains how each
section works; `docs/situations.md` lists the real-life situations that are checked.

## How we work
- W decides what gets built. Say what you'll do and why, and wait for a clear "go". Ask when something is unclear.
- Small pieces, each finished before the next. A piece is done when it has:
  1. tests (below),
  2. in-app Help updated, with the exact names on the screen (`src/modules/<section>/help.tsx`, `src/core/generalHelp.tsx`),
  3. an entry in What's new (`src/core/whatsNew.ts`) saying who asked for it,
  4. README and `docs/STATUS.md` updated, with nothing left describing things that are gone.
- Label work "requested by Wesley Geer" (pull request text, What's new, STATUS).
- W doesn't merge. When both checks on the pull request are green, merge it (squash) and say it's live. Ask W first only
  for changes that delete data or affect sign-in or security. `main` has no branch protection, so look at the checks yourself.
- Merging to `main` deploys: it applies new migrations to the real database, then puts the app live.

## Never
- Never touch the real database for testing, and never put real budget or household data in the repo, tests or fixtures.
- The Cloudflare account also hosts another project ("Central"): never touch its resources.
- No door codes or passwords in House.
- No Todoist or Routine Flow names, logos or artwork. We copy how they work, not how they're branded.

## Where things are
- `src/core/`: what every section uses. The shell (sidebar, phone bar, page titles), `SectionTabs` (tabs on phones),
  `Dialog`, `Popover` (menus), `drag.ts` (dragging, also with a finger), `swipe.ts` (a row swiped sideways), `secondTap.ts` (a double tap doesn't press what comes up underneath), `feedback.tsx` (messages with Undo, "are you
  sure", asking for a name), `Search` and `find.ts` (Ctrl+K; a section's part is `useFind`; compare typed words with `mentions` or `plain`), `useAsked` (do what `?add=1` asks once), `useServerCopy` (a section's data in step with the server, also with no signal), `server.ts`
  (every call to the server goes through `api()`), `days.ts` (days of the week, streaks), `reminders.tsx`, `AskClaude` (the chat), Help, What's new.
  Use these instead of making another one.
- `src/modules/<section>/`: one folder per section, registered in `src/modules/registry.ts`.
  Budget math is in `budget/lib/calc.ts`, dates in words in `tasks/lib/dates.ts`, the routine player in `routines/lib/player.ts`.
- `worker/`: the server. `index.ts` picks the section's file; `db.ts` and `http.ts` are shared helpers; `ask.ts`, `askRead.ts` and `askChange.ts` are Ask Claude (a change it makes always comes with what undoes it).
- `migrations/`: database changes, numbered; they only ever add. Never edit one that has been merged.
- `e2e/`: browser checks. `e2e/app.ts` has the tools (made-up people Will and Ann, `app.task(...)`, `app.budget(...)`).

## Rules the code follows
- Money is whole cents in the database. Dates are the person's local day (`YYYY-MM-DD`), never a UTC day.
- Every change moves the section's `*_version` on by one, in the same transaction, so other open browsers reload.
- The browser makes the ids, and sending the same change twice must be harmless (it's resent after a lost answer).
- Deleting offers Undo, or asks first when there's no undo.
- Anything fixed to the bottom of the screen adds `var(--bottom-bar, 0px)` so it clears the phone bar.
- On phones, inputs are 16px or larger (or iPhones zoom in).
- No service worker on purpose: the app needs the internet, and an old cached copy would cause confusion.

## Testing
```bash
npm test                 # unit tests, and server tests on a real in-memory database (worker/testDb.ts)
npm run build            # type checks everything, then builds
npm run e2e              # browser checks: builds, then runs the app on throwaway databases
E2E_SKIP_BUILD=1 npx playwright test -g "T12|B7"    # just these, on the app as last built
E2E_NOT_YET=1 npx playwright test -g "T35"          # also run a situation that's known not to work yet
```
- A change to server code that saves or loads data comes with server tests; a change to what W sees comes with a browser check.
- `e2e/situations/` holds numbered real-life situations. When a change makes one work, take it off `not-yet.ts` and run
  `node e2e/situations/list.mjs` to update `docs/situations.md`. Never drop or skip one to get the checks green.

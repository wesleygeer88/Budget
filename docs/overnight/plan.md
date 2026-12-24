# Overnight work, December 24, 2026

Requested by Wesley Geer: "Get it as close to a finished product as you can without any input from me." W's go covers the
whole night. Tasks should match Todoist and Routines should match Routine Flow as closely as possible; Budget and House
follow the decisions already made. Keep our own name and styling. Test only with made-up data. Save anything that deletes
data, affects sign-in or security, costs money, or needs an account or key, and list it for the morning.

**Order:** fix the bugs first, then the most useful missing features, then more situations. Small pull requests, each with
tests, Help, What's new and notes; merge when both checks are green.

- [x] Groundwork (Help, shared pieces, notes, server tests, situations)
- [x] Bugs in Tasks
- [x] Bugs in Routines
- [x] Bugs in Budget
- [x] Bugs in House
- [x] Tasks: comments, several at once, keyboard shortcuts, Duplicate, Complete forever, Reschedule
- [x] Tasks: saved filters, favorites, archive, sub-projects, Duplicate for projects
- [x] Tasks: board view, sorting and grouping, deadlines
- [x] Budget: Split, Move money, Transactions page, a page per bank, links from History, own order of categories
- [x] Search over the whole app (Ctrl+K), Android's Back button, shortcuts on the app's icon
- [x] Routines: days off, steps that start by themselves, sounds, changing it while it plays, earlier reminders, longer stats
- [x] Tasks: daily and weekly goals, reminders for tasks with a time
- [x] Second round of situations: 58 more, and the bugs they found
- [x] Budget: suggestions, already added, what's left, taking back an import, one category for a whole store
- [x] Tasks: suggestions for # / @ +, dates typed in an open task's name, sub-tasks from the menu, who did what
- [x] Routines: Mark as done, who already did it, one of us is enough, links in notes
- [x] Third round of situations: 54 more about mistakes, odd input and both at once, and the bugs they found
- [x] Tasks: swiping on phones, reading finished tasks
- [x] Budget: change a split purchase as a whole
- [ ] Morning summary for W: what's new, what was fixed, how the situations went, what needs W

## Choices made (nobody to ask at night)
**Whole app**
- With no signal, changes are kept on the device and sent later, instead of being thrown away.
- Going Back closes an open task or window first.
- Search (Ctrl+K) replaces the search box Tasks had, so there's one place to look. Transactions come after names that fit,
  and Help comes last.
- Ctrl+K with a window open closes that window first, and asks when something was typed in it.
- After an update, the open app says so and waits for you to press Reload, instead of reloading by itself while you type.
- Dates can be from 1950 to 2099.
- A second tap on the same spot, within a third of a second of something opening, closing or going away, does nothing.
- Search ignores accents and one or more ("batteries"), but doesn't guess at typing mistakes.

**Budget**
- Month opens on the current month when it or the month before has anything in it; otherwise on the latest month that does.
- Changing an amount in Setup counts from this month on; earlier months keep what they had. A choice next to it can say
  "next month" or "from the start".
- Removing a category keeps it in the months it was used, and it can be brought back.
- Moving money between banks is its own record, not two fake purchases: it doesn't count as spending anywhere. Moving money
  into a goal doesn't lower what the goal gets each month. A split is one transaction per category.
- Pressing one part of a split purchase opens the whole purchase, and Delete there removes all of it. The × in a list removes
  one part. The category of one part isn't remembered for the store.
- Banks may still go below zero when money is moved out of them; the window shows it in red first.
- A purchase that seems to be there already can still be added; the app only points at the other one.
- Suggestions for what something was come from everything ever typed or imported, what was typed by hand first.
- Getting started goes away for good once there are amounts, some pay and a purchase.
- The average in History leaves out the month that isn't over yet, and months without any spending.
- "Who" is whoever is signed in; when that can't be told from the names in Setup, the last choice on that device.
- Restore and Start over download the old budget first instead of only asking.

**Tasks**
- Finishing a repeating task late moves it to the next date after today (Todoist's rule), and its sub-tasks open up again.
- A date typed for a repeating task moves just that one; a schedule typed ("every fri") replaces the old one.
- "chapter 3/4" in the middle of a sentence is not a date.
- In the name of a task that's already there, only words added now mean something; "Monday newsletter" stays as it is.
- "Create project" shows only when no project fits what's typed. A section or label that's new is made when the task is added.
- Deleted tasks and projects go to Recently deleted instead of being erased.
- Clicking a task opens it; Ctrl/⌘ or Shift + click selects. Phones have the Select tasks button for that.
- Only the person who wrote a comment can edit or delete it.
- A duplicated task keeps its date, labels and person, but not its comments.
- Deleting a project leaves the projects inside it; they move out to the top. Archiving puts them away together.
- Favorites are shared, like everything else in Tasks. How a list is displayed is personal.
- Completed tasks can be shown for the last 30 days only; Completed has the rest.
- Goals start like Todoist's: 5 a day, 25 a week, Saturday and Sunday don't break a streak. A changed goal also counts for
  the days before it. Only your own completed tasks count for you.
- Every task with a time reminds at that time, unless you turn that off. Unassigned tasks remind both of you.
- A step added to a task the other one just finished becomes a task of its own; the finished one stays finished.
- When a sub-task opens again, the finished tasks it's in open too (Todoist does the same). What was finished along with
  them stays done.
- A name of more than 500 letters goes in the description, and its beginning becomes the name.
- Swiping a task on a phone does what Todoist does by default: right checks it off, left picks its date. Not on a board,
  where swiping goes to the next column.
- "Added to Inbox" only shows when the new task isn't on the page you're looking at.
- A reminder you missed because the app was closed still comes up: until half an hour after the task's time, or for the rest
  of the day when it has a time of its own. More than three at once come as one message.

**Routines**
- The next step never starts by itself unless you turn that on, per routine. Then a step that runs out counts as done with exactly its time.
- A day off is one person's: a routine you share goes on for the other. It keeps the streak but doesn't add to it.
- Steps without a set time have no plan, so they never count as behind.
- A routine for everyone is still each their own, as before; "one of us is enough" is a choice per routine.
- Marked as done counts for streaks, not for how long steps take. One step played on its own isn't the routine done.
- Changing a routine while it's being played changes the run too; the step being done stays, even when it's deleted.
- Any step can be picked from the list while playing; the ones skipped over come right after it.
- Starting another routine while one runs asks first, and what was done so far goes into the history.
- Deleted routines, steps and runs are only marked, so they can come back with their history.

**House**
- A deleted reminder task just leaves its maintenance item without a schedule; the item stays.
- Something in a bin is wherever the bin is; choosing another place for it takes it out of the bin.
- Deleting is one step with Undo everywhere, instead of asking "really?" each time.

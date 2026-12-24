/**
 * What changed that people can see, newest first (Help → What's new). Add an entry in the same pull request as the
 * change, using the exact names on the screen.
 */
export interface Change {
  /** YYYY-MM-DD */
  date: string
  section: string
  title: string
  text: string
  /** Who asked for it. */
  by: string
}

export const whatsNew: Change[] = [
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Reminders for tasks',
    text: 'A task with a time now reminds you when it’s time, while the app is open. Under Reminders in a task you can add others, like 30 min before or Saturday at 9, or type !30m when adding it. “Change for all” sets how long before, or turns it off.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'A goal for the day and the week',
    text: 'The ring at the top of Today fills up as you finish tasks. Completed shows today and this week next to your goals, your streaks, and the last 7 days and 4 weeks by project. Goals and reminders, there, changes the numbers (0 for no goal). Show older goes back further than before.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Routines',
    title: 'Skip today, or take a break',
    text: 'Press ⋯ next to a routine on Today to skip it for a day or take a break from it, or ⋯ at the top for a break from all of yours. Days off don’t break your streak, don’t count as missed and have no reminders.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Routines',
    title: 'Hands free: steps that follow each other by themselves',
    text: 'Turn on “Start the next step by itself” in a routine’s settings or in the player’s new ⋯ menu. The menu also has a soft sound halfway, each step’s name out loud, and Edit the routine, which changes it while it plays.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Routines',
    title: 'Better plans: real times, earlier reminders, longer stats',
    text: 'When a routine is done, steps that took much longer or shorter than planned can be changed right there. Reminders can come up to an hour ahead. Stats counts 7 days, 28 days or 12 months and compares them to the days before.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'The whole app',
    title: 'Search finds anything, from anywhere',
    text: 'Press Search at the top left, Ctrl + K, or the magnifier on a phone. One box for tasks, routines, things in the house, contractors, transactions, pages and Help. When nothing fits, it can turn what you typed into a task. It replaces the search box in the sidebar of Tasks.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'The whole app',
    title: 'On Android: Back closes a window, and shortcuts on the icon',
    text: 'The Back button now closes what is open on top instead of leaving the page. Press and hold the app icon on the home screen to go straight to Add transaction, Add task, Today’s routines or Ask the house.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Budget',
    title: 'Split a purchase, and move money between banks',
    text: 'One Costco trip, two categories: press Split when adding or changing a transaction. Move money, on Banks and on Month, takes an amount out of one bank and puts it in another. Removing a bank that still holds money now asks where it should go.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Budget',
    title: 'Transactions: search every month at once',
    text: 'A new page finds anything by store, amount, category, person or time, says what it comes to, and downloads it as a file for a spreadsheet. Numbers in History open the transactions behind them, and History has an average a month.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Budget',
    title: 'A page for every bank, and your own order',
    text: 'Press the name of a bank or goal on Banks to see month by month how it got to what it holds. In Setup, drag a row by its ⋮⋮ to put your categories in the order you like.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Boards, grouping and sorting',
    text: 'Display, at the top right of every list, turns it into a board with columns (a day per column in Upcoming), groups it by priority, person and more, or sorts it. Each of you has your own view of each list.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Deadlines',
    text: 'A task can have a deadline next to its date: plan the taxes for March 20 and have them due April 15. Type {apr 15} when adding it, or set Deadline in the open task. On its deadline a task always shows in Today.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Filters: save a list of your own',
    text: 'Under Filters & labels (it was called Labels), Add filter saves a list like “(overdue | today) & p1” or “#Home & !@waiting”. It tells you how many tasks that shows while you type. Help lists everything a filter can say.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Favorites, projects inside projects, Archive and Duplicate',
    text: "A project's ⋯ menu can now put it under Favorites, inside another project, or away in the archive when it's finished, and copy it with all its sections and tasks. Projects can be dragged into order, and tasks can be dropped on a project in the sidebar.",
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Comments on tasks',
    text: 'Open a task and leave each other a note under Comments. It shows who wrote it and when, and the list shows how many comments a task has.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Change several tasks at once',
    text: 'Select tasks, at the top right of every list, lets you pick a few and give them all a date, project, priority, label or person in one go. Reschedule next to Overdue now lets you choose the day. One Undo takes it all back.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Keyboard shortcuts, Duplicate and Complete forever',
    text: 'On a computer, go through a list with the arrow keys, Enter opens, E completes, T sets the date, 1 to 4 the priority, and ? lists them all. The ⋯ menu of a task has Duplicate (with its sub-tasks, for packing lists) and Complete forever for things that repeat.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'House',
    title: 'Undo, and Recently deleted',
    text: 'Deleting anything in House shows Undo, and it stays under Recently deleted (at the bottom of the House pages) for 30 days. Bring back a room, shelf or bin and what was in it goes back too. If you both change the same thing at once, both changes are kept.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'House',
    title: 'Find it while you type, call with one tap',
    text: 'On Ask, matches show while you type, also for a whole question like “Where is the drill?”, and now for contractors, utilities, maintenance and repairs too. Phone numbers, emails and websites are links. Maintenance has a ✓ Done button, and Repairs and projects says when a warranty has ended.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'House',
    title: 'Bins and categories',
    text: 'Open a bin to list what goes in it, and what is in a bin is always wherever the bin is. A bin can no longer end up inside itself. Categories, at the top of Things, renames, adds or deletes them.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Budget',
    title: 'Change a transaction, and undo a delete',
    text: 'Press the name of a transaction on Month to change anything about it. Deleting one shows Undo. What you add says your name by itself, and if something lands in another month, a message says where. Month opens on this month from the first day, and stays on the month you picked when you reload.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Budget',
    title: 'Changing Setup no longer changes the past',
    text: 'A new amount, share or goal counts from this month on (or next month, or every month: you choose at the top of Setup). Before, raising the Internet bill also raised it in every month gone by, and removing a category took it out of old months. Now old months keep it, and Bring back returns it. Setup also fits on a phone.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Budget',
    title: 'Restore backup and Start over ask first',
    text: 'They replace the whole budget for both of you, so they now ask, and download what was there before. Links from House to purchases stay.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Routines',
    title: 'See every step while a routine runs, and jump to any of them',
    text: 'Up next shows all the steps still to come, now on phones too (scroll down). Press one to do it now. Notes stay when you go Back, the screen stays on, and starting another routine asks first instead of throwing away the one you were doing.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Routines',
    title: 'Undo, and reminders that wait for you',
    text: 'Deleting a routine, a step or a run shows Undo, and deleted routines are under Recently deleted for 30 days. A reminder stays on the screen until you press Start or close it. On a phone, Week opens at today, steps have a ⋯ menu, and you can drag them with a finger. Routines at the same time sit side by side in Week.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Repeating tasks do what you mean',
    text: 'A daily task you finish late moves to tomorrow instead of back to today. Sub-tasks of a repeating task open up again for next time. Moving one to another day keeps it repeating. New: “every 2nd sat”, “every other month on the 15th”, “every first workday”, “until june 1” and more (see Repeating tasks in Help).',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Undo a delete, even days later',
    text: 'Deleting a task, section or project shows Undo, and everything deleted in the last 30 days is in Recently deleted, under Completed. Delete task and Copy link to task are under ⋯ on an open task.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Paste a list, drag with a finger, tap a link',
    text: 'Paste several lines to add them as separate tasks. On a phone, press and hold a task to move it. Web addresses in a task can be clicked. Back closes an open task. “Chapter 3/4 of the book” and “2nd floor” are no longer taken for dates.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'The whole app',
    title: 'No signal? Keep going',
    text: "If the internet drops, a bar at the top says so, and what you change is kept on your device and saved once you're back online. If you've been signed out, it says that too and offers Sign in.",
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'Tasks',
    title: 'Browse on phones',
    text: 'On a phone, Browse has your projects, labels, search, completed tasks and Assigned to me in one place, and Add project. The round + adds a task from any Tasks page.',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'The whole app',
    title: 'Every section works the same way',
    text: 'On a phone, every section has its tabs across the top. Windows close with Escape or a tap outside, ask before throwing away what you typed, and messages with Undo look the same everywhere (Ctrl+Z presses Undo).',
    by: 'Wesley Geer',
  },
  {
    date: '2026-12-24',
    section: 'The whole app',
    title: 'Help, and pages that explain themselves',
    text: 'Help is in the sidebar on computers and under the ? on phones. It has a search box, a part for every section, and this list of what changed. A wrong address now says so instead of showing a blank page.',
    by: 'Wesley Geer',
  },
]

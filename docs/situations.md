# Real-life situations

Things W and Allie would really do in the app, each one an automatic browser check with made-up data (`e2e/situations/`).
**328 situations: 328 work now. 240 of them were tried on the app as it was, and 133 of those worked.**

"First time" is how it went on the app as it was when the situation was written ("new" came with the change that made it
work). "Not yet" is a bug to fix or a feature to build (`e2e/situations/not-yet.ts`); everything marked "works" is checked again on
every pull request.
This file is written by `node e2e/situations/list.mjs`; run it after adding a situation or changing `not-yet.ts`.

## Budget

| # | Situation | Where | First time | Now |
|---|---|---|---|---|
| B1 | First purchase of the month: Ann adds $84.37 of groceries from the store | phone | failed | works |
| B2 | Typing an amount the way it looks on paper: $1,234.56 | computer and phone | works | works |
| B3 | Amounts that make no sense are refused | computer | works | works |
| B4 | Taking something back to the store: a refund lowers what was spent | computer and phone | works | works |
| B5 | The electric bill comes in: log it straight from its row | computer and phone | works | works |
| B6 | Adding a receipt found in a coat pocket from last month | computer | works | works |
| B7 | Typed $480 instead of $48: fix the amount without deleting it | computer and phone | failed | works |
| B8 | Deleted the wrong transaction: Undo brings it back | computer and phone | failed | works |
| B9 | Importing the same bank download twice does not double anything | computer | works | works |
| B10 | A credit card download, where purchases are positive numbers, comes in as spending | computer | works | works |
| B11 | A messy bank file: title lines, blank rows, commas in names, ($12.50) | computer | works | works |
| B12 | Put Kroger in Groceries once and the next Kroger lands there by itself | computer and phone | works | works |
| B13 | Internet goes up from $60 to $75: this month changes, past months keep $60 | computer | failed | works |
| B14 | Paid off the car: remove the loan in Setup and past months still show it | computer | failed | works |
| B15 | Removed a category by mistake: bring it back in Setup | computer and phone | failed | works |
| B16 | Renaming a category renames it everywhere | computer | works | works |
| B17 | This month's paycheck pays for next month | computer and phone | failed | works |
| B18 | Bank shares that add up to more than 100% are pointed out | computer | works | works |
| B19 | A trip costs more than the Vacation bank holds: it shows how far below zero | computer and phone | works | works |
| B20 | Month end: type what is in each account and see short or over | computer and phone | works | works |
| B21 | Adding to a month that was already closed says so | computer | failed | works |
| B22 | History: tap a number to see what made it up | computer and phone | failed | works |
| B23 | Restoring a backup asks first, because it replaces everything | computer | failed | works |
| B24 | Picking the wrong file for a restore changes nothing | computer | works | works |
| B25 | What did we spend on fuel this month? Tap Fuel to see only that | computer and phone | works | works |
| B26 | How much have we ever spent at Corner Market? Search every month at once | computer and phone | failed | works |
| B27 | One Costco trip, two categories: split $120 into groceries and household | computer and phone | failed | works |
| B28 | Move $200 from General to Vacation | computer and phone | failed | works |
| B29 | Both of us add a purchase at the same moment and both are kept | computer and phone | works | works |
| B30 | Will changes Setup while Ann adds spending: neither loses anything | computer | failed | works |
| B31 | Changing an amount in Setup and closing the tab right away still saves it | computer | works | works |
| B32 | When Ann adds something on her phone it says Ann, not Will | computer and phone | failed | works |
| B33 | A bigger paycheck raises the 10% tithing budget by itself | computer | failed | works |
| B34 | The Import page fits a phone screen | phone | failed | works |
| B35 | Internet goes up next month: set it now, this month stays as it is | computer | new | works |
| B36 | Internet was typed in wrong from the start: fix it in every month | computer | new | works |
| B37 | A purchase belongs in last month: change its date, and the app says where it went | computer and phone | new | works |
| B38 | Setting up banks, a goal and accounts on a phone: every field can be read and typed in | phone | new | works |
| B39 | Restoring a backup saves what was there first, so there is a way back | computer | new | works |
| B40 | The card statement shows Costco as one $120 line, but it was already added and split: it is recognized | computer | new | works |
| B41 | An imported $87 Target line was three things: split it afterwards | computer and phone | new | works |
| B42 | Moved the wrong amount: change it, delete it, and get it back | computer and phone | new | works |
| B43 | Why does Vacation hold this much? Its page shows month by month, and what was spent | computer and phone | new | works |
| B44 | Removing a bank that still holds money: it asks where that should go | computer and phone | new | works |
| B45 | Fuel first, then Groceries: drag the rows in Setup and Month shows them that way | computer and phone | new | works |
| B46 | Tax time: everything we gave last year, as a file for the spreadsheet | computer | new | works |
| B47 | I remember paying $84.37 for something: find it, and fix its category right there | computer and phone | new | works |
| B48 | Will moves money while Ann looks at the banks: Ann sees it too | computer and phone | new | works |
| B49 | Long-press the app on the phone and pick Add transaction | phone | new | works |
| B50 | The very first time: an empty budget says how to begin | computer and phone | failed | works |
| B51 | Imported the wrong file: take the whole import back at once | computer and phone | failed | works |
| B52 | A bank file with money out and money in side by side, and dates like 1/5/27 | computer | works | works |
| B53 | Ann already added dinner: adding it again points at the one that is there | computer and phone | failed | works |
| B54 | Type "cor" and pick Corner Market, with its category, from what was bought before | computer and phone | failed | works |
| B55 | In the store: right after adding it, see what is left for groceries | computer and phone | failed | works |
| B56 | A year typed as 0027 is refused, and one a year off says where it went | computer | failed | works |
| B57 | The bills come to more than the pay: Month says so in words | computer and phone | failed | works |
| B58 | Eight lines from the same store need a category: pick it once and the rest can follow | computer and phone | failed | works |
| B59 | New Year: December's pay pays for January, and both years are in History | computer and phone | works | works |
| B60 | Closed the month too early: add what was missing, and closing again has the right numbers | computer and phone | works | works |
| B61 | Back from an old backup: splits, moves, the order and the closes all return | computer | works | works |
| B62 | Ann closes last month while Will is adding a late purchase to it: both are kept, and Will is told | computer and phone | works | works |
| B63 | Adding Groceries a second time in Setup: it says there already is one | computer and phone | failed | works |
| B64 | Amounts the way people type them: 12.5, .5, 1,234 and $ 12 | computer and phone | works | works |
| B65 | The internet bill came to $64.12 instead of $60: the row says so, and the difference comes out of General | computer and phone | works | works |
| B66 | What did Ann spend this month? | computer and phone | works | works |
| B67 | Two days later it turns out to be the wrong account: the import is still there to take back | computer and phone | new | works |
| B68 | Three receipts in a row on the phone: the message about the last one is never in the way | phone | new | works |
| B69 | The Costco split was off by ten dollars: put it right in one window | computer and phone | failed | works |
| B70 | It was not two things after all: make a split purchase one again | computer and phone | failed | works |
| B71 | Vacation is over full: see by how much, and move that to General | computer and phone | works | works |
| B72 | Both pick a category for the same purchase at the same moment: both end up seeing the same one | computer | works | works |
| B73 | Ann removes Fuel in Setup while Will is adding gas to it: the purchase is kept | computer and phone | works | works |
| B74 | A whole year from the card in one file: 700 lines | computer | works | works |
| B75 | The bank gives an Excel file instead of a CSV | computer | works | works |
| B76 | A file that is not a bank download at all: it says so | computer and phone | works | works |
| B77 | Bought before the budget began: it is kept, and the app says it does not count | computer and phone | works | works |
| B78 | Month end: an account below zero, and 12,345.67 with a comma | computer and phone | works | works |
| B79 | A name with quotes, a comma and an emoji comes out of the download the way it went in | computer | failed | works |
| B80 | Hands on the keyboard: amount, Tab, name, Enter, and the purchase is in | computer | works | works |
| B81 | Ann puts back an old backup while Will has Month open: Will sees the old numbers | computer | works | works |
| B82 | Took Will out of the names in Setup by mistake: what he bought still says so | computer | works | works |
| B83 | Ann corrects an amount while Will picks its category: both are kept | computer and phone | new | works |
| B84 | Found half of a split purchase on Transactions: it opens as a whole, add a third category, then delete it all and Undo | computer and phone | new | works |
| B85 | A purchase added before the list had loaded, while the signal goes away: it is in the list, and saved later | computer and phone | new | works |
| B86 | Looking at last month in a dead spot: it shows by itself once there is a signal again | computer and phone | new | works |

## Tasks

| # | Situation | Where | First time | Now |
|---|---|---|---|---|
| T1 | Everything in one line: "Pay water bill tomorrow 5pm #Home /Bills @errand p1 +Ann" | computer | works | works |
| T2 | In the car: add "Buy diapers" for today on the phone | phone | works | works |
| T3 | Trash goes out every Tuesday: check it off and it moves to the next Tuesday | computer and phone | works | works |
| T4 | Repeating dates read back the way they were typed | computer | failed | works |
| T5 | "every! 10 days" counts from the day it gets done, not the day it was due | computer | works | works |
| T6 | A daily task done two days late moves to tomorrow, not to today again | computer and phone | failed | works |
| T7 | Checked off the wrong thing: Undo puts it right back | computer and phone | works | works |
| T8 | Deleted the wrong task, with its sub-tasks: Undo brings all of it back | computer and phone | failed | works |
| T9 | Monday morning with a pile of overdue tasks: move them all to today | computer and phone | works | works |
| T10 | A packing list: three sub-tasks, check two, then finish the whole thing | computer and phone | works | works |
| T11 | Weekly cleaning has a checklist: next week every item is unchecked again | computer and phone | failed | works |
| T12 | Will gives Ann a task and it shows up in her "Assigned to me" | computer and phone | works | works |
| T13 | Find a task on the phone by typing part of its name | phone | failed | works |
| T14 | Start a new project from the phone | phone | failed | works |
| T15 | Drag tasks into a better order with the mouse, and it sticks | computer | works | works |
| T16 | Reorder a list with a finger: press, hold and drag | phone | failed | works |
| T17 | Paste a five-line shopping list and get five tasks | computer and phone | failed | works |
| T18 | Rename a project and its tasks stay put | computer and phone | failed | works |
| T19 | Deleted a whole project by mistake: Undo brings back the project and every task | computer and phone | failed | works |
| T20 | Words that only look like dates stay in the name | computer | failed | works |
| T21 | This week the trash goes out a day later: move just this one, it still repeats | computer and phone | failed | works |
| T22 | Planning the week: add a task to a day in Upcoming | computer and phone | works | works |
| T23 | Tag a few things @errand and see them together | computer and phone | works | works |
| T24 | Odd names: very long, emoji, and <b>code</b> show exactly as typed | computer and phone | works | works |
| T25 | No mouse: arrow to a task, Enter to open, Escape, then E to check it off | computer | failed | works |
| T26 | A web address in a task can be clicked | computer and phone | failed | works |
| T27 | Checked it off yesterday but it is not done: bring it back from Completed | computer and phone | works | works |
| T28 | The internet drops while adding a task: it says so, keeps the task, and saves it once back | computer and phone | failed | works |
| T29 | At 9 at night, today is still today | computer | works | works |
| T30 | Ann renames a task while Will changes its date: both changes are kept | computer and phone | works | works |
| T31 | Ann deletes the task Will is looking at | computer and phone | works | works |
| T32 | Change the name shown for Ann | computer | failed | works |
| T33 | On the phone, the date picker of an open task fits on the screen | phone | works | works |
| T34 | Leave a note on a task for each other | computer and phone | failed | works |
| T35 | Save a view of "overdue or due today, and priority 1" | computer and phone | failed | works |
| T36 | Move five tasks to Saturday at once | computer | failed | works |
| T37 | Ctrl-click two, Shift-click a run of them, and make them all priority 1; Undo | computer | new | works |
| T38 | Back from a trip: move everything overdue to tomorrow, and what repeats still repeats | computer and phone | new | works |
| T39 | Pack for the next trip: duplicate the list, with everything unchecked again | computer and phone | new | works |
| T40 | Closed the task halfway through typing a comment: it is still there | computer and phone | new | works |
| T41 | Sold the car: the oil change every 6 months can stop for good | computer and phone | new | works |
| T42 | Hands on the keyboard: G U to Upcoming, 1 for priority, T for the date, X and E for several | computer | new | works |
| T43 | Rename a project that a saved filter mentions, and the filter still works | computer | new | works |
| T44 | Put a finished project away: its tasks leave Today, and it can come back | computer and phone | new | works |
| T45 | Put Garden inside Home, fold it away, and take it out again | computer and phone | new | works |
| T46 | Keep the lists used most at the top: a project, a label and a filter as favorites | computer and phone | new | works |
| T47 | Drag a task from Inbox onto a project in the sidebar, and onto Today | computer | new | works |
| T48 | Start this year's trip from last year's: duplicate a project with its sections and tasks | computer and phone | new | works |
| T49 | A filter with a mistake in it says what's wrong before it can be saved | computer and phone | new | works |
| T50 | Drag projects into another order in the sidebar | computer | new | works |
| T51 | Search finds words in a comment, and tasks already done | computer and phone | new | works |
| T52 | See a project as a board, and drag a task to the next column | computer | new | works |
| T53 | On the phone, swipe through the columns of a board without the page sliding away | phone | new | works |
| T54 | Group Today by person to see who does what; Ann keeps her own view | computer and phone | new | works |
| T55 | Sort a long list by name for a moment, then go back to the order it was in | computer and phone | new | works |
| T56 | Plan the taxes for March 20 with a deadline of April 15 | computer and phone | new | works |
| T57 | Planned for next week, but the deadline is today: it shows in Today | computer and phone | new | works |
| T58 | See what's already done in a project, below what's left | computer and phone | new | works |
| T59 | Put the sections of a project in another order, and fold one away for good | computer and phone | new | works |
| T60 | Twelve tasks mention paint: see them all from Search, and narrow it down | computer and phone | new | works |
| T61 | Type “Call Sam 5pm !30m”: a reminder half an hour before and at five, wherever you are in the app | computer and phone | new | works |
| T62 | Reminded of my tasks with a time, not of Ann's, and no longer once Ann moves it | computer and phone | new | works |
| T63 | Remind me on a day of its own of something without a date, and an hour before something with a time | computer and phone | new | works |
| T64 | The fifth task of the day: a cheer, a full ring, and a streak that starts | computer and phone | new | works |
| T65 | Five a day is too much: set my own goal, the streak follows, and Ann keeps hers | computer and phone | new | works |
| T66 | Look for something finished months ago | computer | new | works |
| T67 | Five things at nine o’clock: one message, not five | computer and phone | new | works |
| T68 | Type "#" and pick the project from a list instead of spelling it out | computer and phone | failed | works |
| T69 | There is no project Camping yet: make it while adding the task | computer and phone | failed | works |
| T70 | Painting is part of the kitchen job: make it a sub-task of the one above, and take it out again | computer and phone | failed | works |
| T71 | Both of us check off the trash at the same moment: it moves one week, not two | computer and phone | works | works |
| T72 | Ann deletes the project Will is adding to: the task is not lost | computer and phone | failed | works |
| T73 | Open a task, type "tomorrow 3pm" behind its name, and that is when it is | computer and phone | failed | works |
| T74 | Checking off groceries fast with a thumb: a double tap never takes the next one too | phone | failed | works |
| T75 | Three hundred tasks: the list opens, and checking one off is still quick | computer and phone | works | works |
| T76 | Midnight passes with the app open: tomorrow is today now | computer and phone | works | works |
| T77 | Delete a label that a saved filter uses: the filter says what is missing | computer | works | works |
| T78 | On the phone, drag a task into another section with a finger | phone | works | works |
| T79 | Send Ann a link to a task: it opens on hers, and says so when it has been deleted | computer and phone | works | works |
| T80 | Antibiotics every day at 8am for 10 days: after the tenth they stop by themselves | computer and phone | works | works |
| T81 | Write five steps one after another, just Enter in between | computer and phone | works | works |
| T82 | What did Ann get done this week? See only hers in Completed | computer and phone | failed | works |
| T83 | It rains: put mowing off a week from the phone without opening it | computer and phone | failed | works |
| T84 | A "+2" or a "#1" that means nothing special stays in the name | computer and phone | new | works |
| T85 | Open a task and add "#Garden @errand p1" behind its name | computer and phone | new | works |
| T86 | Typed "#Garden", then picked Home from the list after all | computer | new | works |
| T87 | Fix a typo in "Monday newsletter": the word and the date stay as they are | computer and phone | new | works |
| T88 | Straight from the list, make a task a sub-task of the one above it, and undo that | computer | new | works |
| T89 | Without the mouse: "#g", arrow down, Enter picks Groceries, Enter again adds the task | computer | new | works |
| T90 | Rent on the 31st: a month without one gets its last day, and the 31st comes back after that | computer | works | works |
| T91 | The painting moves to another project, and its steps move along | computer and phone | works | works |
| T92 | In Upcoming, drag the dentist from tomorrow to the day after | computer | works | works |
| T93 | A typo in a comment: fix it, delete another one by mistake, and Undo | computer and phone | works | works |
| T94 | What did the plumber say? Open a finished task and read its notes and comments | computer and phone | failed | works |
| T95 | Pasted 120 lines and wanted only one: Undo takes all of them back | computer | failed | works |
| T96 | A whole email pasted into the name of a task: nothing of it is lost | computer | failed | works |
| T97 | Will checks off the whole job while Ann adds a step to it: her step is not lost | computer and phone | failed | works |
| T98 | Typed only "tomorrow" and pressed Enter: it asks for a name instead of making an empty task | computer and phone | works | works |
| T99 | Every weekday: check it off on Friday and it is Monday | computer | works | works |
| T100 | Swipe a task to the right to check it off, and to the left to pick its date | phone | failed | works |
| T101 | Ann finishes the task Will has open | computer and phone | works | works |
| T102 | "@Errand" with a capital is the same label as "@errand" | computer and phone | works | works |
| T103 | Emptied the name of a project by accident: it keeps its old name | computer and phone | works | works |
| T104 | In two stores with one list: both check off, and everything is gone on both phones | computer and phone | works | works |
| T105 | No signal: add a task, fix its name, add a step and check that off; all of it is there afterwards | computer and phone | works | works |
| T106 | A sub-task that is due today shows in Today, with what it belongs to | computer and phone | failed | works |
| T107 | Added from Today without a date: a message says it went to the Inbox, and opens it | computer and phone | new | works |
| T108 | Pressed next to Quick add by accident: what was typed is still there | computer and phone | new | works |
| T109 | The cake is not ordered after all: open that finished step again, and the party is back too | computer and phone | new | works |

## Routines

| # | Situation | Where | First time | Now |
|---|---|---|---|---|
| R1 | First routine: start from the morning template | computer and phone | works | works |
| R2 | Build a bedtime routine for the baby from scratch | computer and phone | works | works |
| R3 | Play a routine start to finish and see it counted as done | computer and phone | works | works |
| R4 | The coffee is not ready: do it later, skip one, and go back after a slip | computer and phone | works | works |
| R5 | A step runs long: it keeps counting and shows how far behind | computer and phone | works | works |
| R6 | The baby cries mid-routine: pause, close the app, come back an hour later | computer and phone | works | works |
| R7 | While a routine plays, see every step at a glance and jump to one | computer and phone | failed | works |
| R8 | A reminder comes up at the start time and waits for you, with a Start button | computer and phone | failed | works |
| R9 | Five days in a row shows as a streak of 5 | computer and phone | works | works |
| R10 | Showers planned at 5 minutes really take 9: Stats says so and offers to fix the plan | computer and phone | works | works |
| R11 | On a phone, Week opens with today in view | phone | failed | works |
| R12 | His and her morning routines both start at 6:30: Week shows them side by side | computer | failed | works |
| R13 | A weekday routine stays quiet on Saturday | computer and phone | works | works |
| R14 | Both of us play the same routine at the same time and both runs count | computer and phone | works | works |
| R15 | A reminder for another routine never throws away the one being played | computer and phone | failed | works |
| R16 | Deleted the wrong routine: Undo brings it back with its steps and history | computer and phone | failed | works |
| R17 | Copy the weekday morning routine to make a weekend one | computer and phone | works | works |
| R18 | Stopping halfway: save what got done, or throw it away | computer and phone | works | works |
| R19 | Notes on a step ("2 scoops") are still there after pressing Back | computer and phone | failed | works |
| R20 | Odd steps: no time at all, a very long name, and three hours | computer and phone | works | works |
| R21 | A bedtime routine that runs past midnight counts for the evening it began | computer | works | works |
| R22 | Deleted a step by mistake: Undo | computer and phone | failed | works |
| R23 | Look something up in the middle of a routine: the player makes room and keeps counting | computer | new | works |
| R24 | It pours: skip the walk today without breaking the streak, then go after all | computer and phone | new | works |
| R25 | A week away: a break from every routine, no reminders, and back a day early | computer and phone | new | works |
| R26 | Hands full: the next step starts by itself, even after the phone slept | computer and phone | new | works |
| R27 | Sounds halfway and the name of each step out loud, kept for next time | computer and phone | new | works |
| R28 | A step was forgotten: change the routine while it plays | computer and phone | new | works |
| R29 | The shower took twice as long: change the plan as soon as the routine is done | computer and phone | new | works |
| R30 | A heads-up 10 minutes before the bedtime routine | computer and phone | new | works |
| R31 | Did this week go better than last week? Stats for 7 days, 28 days or a year | computer and phone | new | works |
| R32 | A routine that is Ann's shows Ann's streak, whoever looks at it | computer | new | works |
| R33 | Did the routine without the app: mark it done, and the streak goes on | computer and phone | failed | works |
| R34 | Coat before shoes: put the steps in another order with a finger | phone | works | works |
| R35 | Put the pool routine away for the winter, and bring it back | computer and phone | works | works |
| R36 | Pressed Start on the wrong routine and saved it: delete that run, and Undo | computer and phone | works | works |
| R37 | Midnight passes with the app open: the routines are ready for the new day | computer and phone | works | works |
| R38 | Ann already locked up tonight: Will sees that before starting it too | computer and phone | failed | works |
| R39 | Two more minutes, please: the finish time moves along | computer and phone | works | works |
| R40 | The phone turned sideways in the middle of a routine: the time and the buttons still fit | phone | failed | works |
| R41 | A step with a whole recipe in its notes, and a link | computer and phone | failed | works |
| R42 | Did the bedtime routine last night and forgot the app: mark yesterday as done, and the streak stays | computer and phone | new | works |
| R43 | Locking up takes one of us: Ann did it, so it is done for Will too | computer and phone | new | works |
| R44 | Only the stretching today: that is not the whole morning done | computer and phone | new | works |
| R45 | Fed the baby twice today: the streak counts the day once, Stats shows both | computer and phone | works | works |
| R46 | The signal drops in the middle of a routine: it goes on, and the run is saved afterwards | computer and phone | works | works |
| R47 | How long a step takes, the way people write it: 1h 30m, 90s, 2:15, and nonsense | computer and phone | works | works |
| R48 | Ann deletes the routine Will is in the middle of | computer and phone | works | works |
| R49 | Both of us change the same routine at once: her new step and his new name are both kept | computer and phone | works | works |
| R50 | From now on only on weekdays: the days done before still count | computer | works | works |
| R51 | A step got a better name: how long it takes on average is still known | computer and phone | works | works |
| R52 | On the phone, Back while a routine plays goes back, and the routine keeps running | phone | works | works |

## House

| # | Situation | Where | First time | Now |
|---|---|---|---|---|
| H1 | Put the drill in the garage today, ask where it is next month | computer and phone | works | works |
| H2 | Move the ornament bin to the attic and what is in it moves too | computer and phone | works | works |
| H3 | Two boxes can never end up inside each other | computer | failed | works |
| H4 | What paint did we use in the living room? | computer and phone | failed | works |
| H5 | Water everywhere: call the plumber with one tap | computer and phone | failed | works |
| H6 | What did the dishwasher repair really cost against the quote? | computer and phone | works | works |
| H7 | Set up "Replace HVAC filter every 3 months" and see it come up in Tasks | computer and phone | works | works |
| H8 | Changed the filter: check it off right on the Maintenance page | computer and phone | failed | works |
| H9 | Someone deleted the chore in Tasks: Maintenance says it has no reminder and lets you set one | computer | works | works |
| H10 | Log the electric bill in Budget and see it on Utilities | computer and phone | works | works |
| H11 | The guest room becomes the nursery: remove the room, keep the things | computer and phone | works | works |
| H12 | Add a room from a phone without hunting for the button | phone | failed | works |
| H13 | Tapped outside the window by accident: what you typed is not lost | computer and phone | failed | works |
| H14 | Rename a category from "Decor" to "Holiday decorations" | computer and phone | failed | works |
| H15 | A website typed without https still opens | computer and phone | failed | works |
| H16 | Fixed the faucet at 9:30 at night: the finished date is today, not tomorrow | computer and phone | failed | works |
| H17 | Both of us putting things away at the same time: nothing is lost | computer and phone | works | works |
| H18 | Asking when the assistant is not set up says so plainly and keeps the question | computer and phone | works | works |
| H19 | Odd amounts: 24 batteries, none left, and a typo of minus three | computer | works | works |
| H20 | Deleted the furnace filter size by mistake: Undo | computer and phone | failed | works |
| H21 | Checked off the gutters in Tasks: Maintenance shows it the next time you look | computer and phone | failed | works |
| H22 | Is the roof repair still under warranty? | computer and phone | failed | works |
| H23 | Deleted the garage by mistake: Undo puts the shelf, the bin and everything back | computer and phone | new | works |
| H24 | Both of us fixing the same plumber at once: the phone number and the note are both kept | computer and phone | new | works |
| H25 | Deleted a contractor last week and need them after all | computer and phone | new | works |
| H26 | Packing the Christmas bin: list what goes in it without leaving its window | computer and phone | new | works |
| H27 | "Where is the drill?" typed as a question finds it before the assistant answers | computer and phone | new | works |
| H28 | The gutters are somebody else's job now: take the reminder off, keep the history | computer | new | works |
| H29 | The new roof was paid in two parts: the project shows what it cost in all | computer and phone | works | works |
| H30 | The plumber's bill is corrected in Budget: the repair shows the new cost, and nothing once it's deleted | computer and phone | works | works |
| H31 | Just bought a mower: put it on the list with what it cost | computer and phone | failed | works |
| H32 | Changed the filter three weeks late: the next one is three months from today | computer and phone | works | works |
| H33 | The electrician retired: delete the contact, and the old repair still says who did it | computer and phone | failed | works |
| H34 | What is in the attic? One tap shows it, also what is in the bins up there | computer and phone | works | works |
| H35 | Threw out the broken bin: what was in it is still on the list, in the same place | computer and phone | works | works |
| H36 | Adding the kitchen a second time: it says there already is one | computer and phone | failed | works |
| H37 | Tap Garage and add three things in a row: all of them are in the garage | computer and phone | works | works |
| H38 | "Where are the batteries?" finds the AA battery box, and "shelves" the shelf | computer and phone | failed | works |
| H39 | Typed "cafe" without the accent: it still finds the café table | computer and phone | failed | works |
| H40 | Deleted a category nobody needs: the things in it stay | computer and phone | works | works |
| H41 | A schedule it cannot read, "when it breaks": it says so and nothing typed is lost | computer and phone | works | works |
| H42 | From the dishwasher to what was repaired on it | computer and phone | failed | works |
| H43 | Paint notes with several lines stay on several lines | computer and phone | works | works |
| H44 | The furnace filter in the basement: its reminder is under Basement in Chores and scheduled tidy | computer and phone | new | works |
| H45 | What is left to do around the house: to-dos from Tasks show with the repairs, and get checked off there | computer and phone | new | works |

## The whole app

| # | Situation | Where | First time | Now |
|---|---|---|---|---|
| A1 | A mistyped or old address says so and offers a way back | computer and phone | failed | works |
| A2 | On a small phone nothing makes the page slide sideways | phone | works | works |
| A3 | Everything is readable in daylight colors | computer and phone | works | works |
| A4 | Everything is readable at night in dark mode | computer and phone | works | works |
| A5 | The back button closes an open task instead of leaving the page | computer and phone | failed | works |
| A6 | Signed out overnight: the app says to sign in again instead of showing nothing | computer and phone | failed | works |
| A7 | Bad signal in the store: the change is kept and goes through once the signal is back | computer and phone | failed | works |
| A8 | Find anything from anywhere with Ctrl+K | computer | failed | works |
| A15 | On the phone, find what the plumber charged last month, and open it | phone | new | works |
| A16 | Type a thought in Search; nothing fits, so make it a task | computer and phone | new | works |
| A17 | On Android, Back closes the window on top, not the page | phone | new | works |
| A18 | "How do I split a purchase?" typed in Search opens the answer in Help | computer and phone | new | works |
| A19 | Search again for what I just had open: it is at the top | computer | new | works |
| A20 | Ctrl+K in the middle of adding a purchase asks before throwing it away | computer | new | works |
| A9 | One of us in Budget and the other in Tasks at the same moment | computer and phone | works | works |
| A10 | Help explains every section, and searching it finds the answer | computer and phone | failed | works |
| A11 | On a phone the tab you are on is always in view | phone | failed | works |
| A12 | Reload while looking at an earlier month and stay on that month | computer and phone | failed | works |
| A13 | Browser tabs and bookmarks say which page they are | computer | failed | works |
| A14 | Will sees himself signed in and Ann sees herself | computer | works | works |
| A21 | The very first time: nothing is in the app yet, and every page opens and says how to begin | computer and phone | failed | works |
| A22 | The app open in two tabs: what is done in one shows in the other | computer | works | works |
| A23 | The app was updated while it was open: it says so, and Reload brings the new one | computer and phone | failed | works |
| A24 | Slow internet: every section says Loading, never that there is nothing | computer and phone | works | works |
| A25 | The server stumbles once while saving: the change goes through on the next try | computer and phone | failed | works |
| A26 | With a screen reader: every button, link and box says what it is | computer and phone | works | works |
| A27 | A phone on its side, a tablet, and the page at twice its size: nothing is cut off | computer | works | works |
| A28 | Both rename the same task at once: one of them wins, and both see that one | computer and phone | works | works |
| A29 | Print the packing list: only the list comes out, not the buttons around it | computer | failed | works |
| A30 | Deep in a project or a routine on the phone, the tabs still show where that is | phone | failed | works |
| A31 | No signal in the store, then closed the app: it is all saved the next time it opens | computer and phone | works | works |
| A32 | Ten years from now: 15,000 purchases, 8,000 finished tasks and 5,000 routines played, and every page still opens fast | computer | works | works |
| A33 | A double tap on Add or Save never adds it twice, and never presses what is underneath | phone | failed | works |
| A34 | Deleted a task, went to Budget, and only then saw it was the wrong one: Undo is still there | computer and phone | works | works |
| A35 | Escape closes the menu first, then the window, and never the page | computer | works | works |
| A36 | From Help straight back to where I was | computer and phone | works | works |

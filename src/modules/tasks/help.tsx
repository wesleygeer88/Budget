import type { HelpTopic } from '../../core/module'

export const tasksHelp: HelpTopic[] = [
  {
    id: 'add',
    title: 'Add a task by typing one line',
    words: 'quick add shortcut project label priority assign section q suggestions create new',
    body: (
      <>
        <p>
          Press <kbd>Q</kbd> on a computer, or the round <strong>+</strong> on a phone, and type everything at once:
        </p>
        <p className="help-example">Pay water bill tomorrow 5pm #Home /Bills @errand p1 +Allie</p>
        <ul>
          <li>A date or time anywhere in the line sets the date. “Not a date” keeps those words in the name instead.</li>
          <li>
            <strong>#Home</strong> puts it in a project, <strong>/Bills</strong> in a section of it, <strong>@errand</strong> adds a label.
          </li>
          <li>
            <strong>p1</strong> to <strong>p3</strong> set the priority, <strong>+Allie</strong> assigns it.
          </li>
          <li>
            <strong>!30m</strong> reminds you 30 minutes before, <strong>!9am</strong> at 9 that day.
          </li>
        </ul>
        <p>
          After <strong>#</strong>, <strong>/</strong>, <strong>@</strong> or <strong>+</strong> a list shows what fits: press one, or use the arrows and <kbd>Enter</kbd>. For a project that doesn't exist yet it offers <strong>Create project</strong>. A “+1” or “#2” that is no person or project stays in the name.
        </p>
        <p>The same works in the name of a task you already have: open it and add “tomorrow 3pm” or “@errand” behind the name. Words that were there before stay as they are.</p>
        <p>
          Without a project it goes to the Inbox. When it lands on another page than the one you're looking at, a message says where, with <strong>Open</strong>. Something very long, like an email you paste in, becomes the description, and its beginning the name.
        </p>
      </>
    ),
  },
  {
    id: 'dates',
    title: 'Dates and times you can type',
    words: 'today tomorrow next week due when calendar swipe',
    body: (
      <>
        <p>today, tomorrow, fri, next week, weekend, in 3 days, jan 15, 1/15, the 20th, end of month, 5pm, noon, tonight, in 2 hours, tomorrow at 9. Or press the calendar button on a task and pick one.</p>
        <p>On a phone, swipe a task to the left to give it another date.</p>
        <p>Words that only look like a date, like “chapter 3/4 of the book” or “2nd floor”, stay in the name.</p>
      </>
    ),
  },
  {
    id: 'repeat',
    title: 'Repeating tasks',
    words: 'recurring every weekly monthly daily',
    body: (
      <>
        <p>Type how often:</p>
        <ul>
          <li>every day, every weekday, every tue, every mon, wed, fri, every other fri, every 3 weeks on mon</li>
          <li>every 1st, every 1st and 15th, every last day, every other month on the 15th</li>
          <li>every 2nd sat, every last fri, every first workday</li>
          <li>every oct 15, every 4th thu of november</li>
          <li>add “at 7am”, “starting feb 1”, “until june 1” or “for 6 weeks”</li>
        </ul>
        <p>Checking it off moves it to the next date after today, and its sub-tasks open up again for next time. With “every! 3 months” (with a !) the next date counts from the day you check it off, instead of from the day it was due.</p>
        <p>To move just one, pick another date (Tomorrow, or a day in the calendar) or type one: it keeps repeating. Type a new schedule to change how it repeats. Stop repeating, in the same place, ends it.</p>
      </>
    ),
  },
  {
    id: 'paste',
    title: 'Paste a whole list',
    words: 'shopping several lines multiple tasks at once bulk',
    body: (
      <p>
        Copy a list from a message or a note and paste it where you type a task's name. The app asks: <strong>Add 5 tasks</strong> makes one of each line (bullets and numbers are left out), <strong>Make it one task</strong> puts it all in one. Undo takes all of them away again.
      </p>
    ),
  },
  {
    id: 'several',
    title: 'Change several tasks at once',
    words: 'bulk select multiple move reschedule overdue postpone many',
    body: (
      <>
        <p>
          Press <strong>Select tasks</strong> at the top right of a list, then the tasks you want. The bar at the bottom sets a date, moves them to a project, or sets a priority, label or person for all of them, completes them, or (under ⋯) duplicates or deletes them. One Undo takes it all back.
        </p>
        <p>
          On a computer you can also hold <kbd>Ctrl</kbd> (or <kbd>⌘</kbd>) and click tasks, and hold <kbd>Shift</kbd> to pick everything in between.
        </p>
        <p>
          <strong>Reschedule</strong>, next to Overdue, moves everything that's late to the day you pick. Tasks that repeat keep repeating, and times stay.
        </p>
      </>
    ),
  },
  {
    id: 'display',
    title: 'Board, grouping and sorting',
    words: 'display view kanban columns cards layout order group sort completed',
    body: (
      <>
        <p>
          <strong>Display</strong>, the button with two sliders at the top right of a list, changes how you see it: as a <strong>List</strong> or a <strong>Board</strong> with a column for each section (or day, in Upcoming), grouped by date, priority, label, person or project, and sorted by name, date and more. In a project, a label or a filter it can also show what's completed in the last 30 days.
        </p>
        <p>The app remembers it for each list, and only for you: the other person keeps their own view. Back to normal puts it back.</p>
        <p>On a board, drag a card to another column to move it there. On a phone, swipe between the columns, and press and hold a card to drag it.</p>
      </>
    ),
  },
  {
    id: 'deadline',
    title: 'A date and a deadline',
    words: 'due by must finish taxes last day',
    body: (
      <p>
        The date is when you plan to do something; the <strong>Deadline</strong> is the last day it can be done. Set it in the open task, or type it between {'{ }'} when adding one: <code>File taxes mar 20 {'{apr 15}'}</code>. The list shows it as “by Apr 15”. On the day of the deadline the task is in Today, even when you planned it for later. When a repeating task moves on, its deadline moves with it.
      </p>
    ),
  },
  {
    id: 'reminders',
    title: 'Reminders',
    words: 'remind notification bell alarm alert before minutes sound notify',
    body: (
      <>
        <p>
          A task with a time reminds you at that time: a message comes up at the bottom, wherever you are in the app, and stays until you answer it. <strong>Open</strong> shows the task. You're reminded of your own tasks and of those that are nobody's.
        </p>
        <ul>
          <li>
            To be reminded earlier, on another day, or of a task without a time, open the task and press the button under <strong>Reminders</strong>: pick “30 min before”, type “sat 9am”, or choose a day and time. When adding a task, type <code>!30m</code>, <code>!1h</code>, <code>!3pm</code> or <code>!tomorrow 9am</code>.
          </li>
          <li>Those reminders are only for you, so you can also put one on a task of the other person. The list shows a bell.</li>
          <li>
            <strong>Change for all</strong> (or Goals and reminders, on Completed) sets how long before its time every task reminds you, or turns that off.
          </li>
        </ul>
        <p>
          Reminders come up while the app is open. On a computer, press <strong>Turn on notifications</strong> in the same place to also see them while you're in another window.
        </p>
      </>
    ),
  },
  {
    id: 'goals',
    title: 'Goals and streaks',
    words: 'productivity daily weekly goal streak how many done chart ring days off weekend',
    body: (
      <>
        <p>
          The ring at the top of Today shows how many tasks you finished of the number you'd like to do in a day. Press it for <strong>Completed</strong>: today and this week next to your goals, what you finished in the last 7 days and 4 weeks by project, and your streaks.
        </p>
        <p>
          <strong>Goals and reminders</strong>, there, changes the numbers (5 a day and 25 a week to begin with, 0 for no goal) and which days count for your streak. A day off doesn't break it. A new goal also counts for the days before, so your streak can change with it. Each of you has your own.
        </p>
      </>
    ),
  },
  {
    id: 'comments',
    title: 'Comments on a task',
    words: 'note discuss message each other allie',
    body: (
      <p>
        Open a task and type under <strong>Comments</strong>, then press <strong>Comment</strong>. The other person sees it with your name and the time, and the list shows how many there are, like 💬 2. Web addresses become links. You can edit or delete your own. If you close the task halfway, what you typed is still there when you open it again.
      </p>
    ),
  },
  {
    id: 'copy',
    title: 'Duplicate a task',
    words: 'copy template packing list again reuse',
    body: (
      <p>
        Open a task, press ⋯ and choose <strong>Duplicate</strong>. The copy lands right below it with all its sub-tasks, unchecked, which makes a packing list easy to use again. <strong>Copy link to task</strong>, in the same place, gives you an address to send to each other.
      </p>
    ),
  },
  {
    id: 'keys',
    title: 'Keyboard shortcuts',
    words: 'keys hotkeys computer arrow',
    body: (
      <>
        <p>On a computer:</p>
        <table className="help-keys">
          <tbody>
            {(
              [
                ['Q', 'Add a task, from anywhere in the app'],
                ['↓ ↑ or J K', 'Go through the list'],
                ['Enter', 'Open the task'],
                ['E', 'Complete'],
                ['1 2 3 4', 'Priority'],
                ['T', 'Date'],
                ['Shift + T', 'No date'],
                ['C', 'Comment'],
                ['X', 'Select; then E, T, 1 to 4 and the rest work on all selected'],
                ['Shift + Delete', 'Delete'],
                ['A', 'Add a task to this list'],
                ['S', 'Add a section'],
                ['/ or Ctrl + K', 'Search the whole app'],
                ['G then I, T, U', 'Go to Inbox, Today, Upcoming'],
                ['G then L, P, A, C', 'Go to Filters & labels, projects, Assigned to me, Completed'],
                ['Ctrl + Z', 'Undo'],
                ['Esc', 'Close, or stop selecting'],
                ['?', 'This list'],
              ] as const
            ).map(([keys, does]) => (
              <tr key={keys}>
                <td>
                  <kbd>{keys}</kbd>
                </td>
                <td>{does}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    ),
  },
  {
    id: 'delete',
    title: 'Delete, and bring back',
    words: 'trash remove recently deleted restore mistake',
    body: (
      <p>
        Open a task, press ⋯ and choose Delete task. A message with Undo shows for a few seconds. After that it's in <strong>Recently deleted</strong> (from Completed, or Browse on a phone) for 30 days, and so are deleted projects and sections with everything in them.
      </p>
    ),
  },
  {
    id: 'done',
    title: 'Check off, undo, and see what was done',
    words: 'complete finish mistake history swipe read finished',
    body: (
      <>
        <p>Press the circle, or on a phone swipe the task to the right. A message with Undo shows for a few seconds.</p>
        <p>
          <strong>Completed</strong> (in Browse on a phone) lists everything finished and who did it, and has Undo too. Press a task from the last 30 days to read its notes and comments again. Pick a name at the top to see only what that person did. <strong>Show older</strong>, at the end, goes further back.
        </p>
        <p>
          When something that repeats is over for good, open it, press ⋯ and choose <strong>Complete forever</strong> (or hold <kbd>Shift</kbd> and click the circle).
        </p>
      </>
    ),
  },
  {
    id: 'subtasks',
    title: 'Sub-tasks',
    words: 'checklist steps nested indent outdent under parent',
    body: (
      <>
        <p>Open a task and press Add sub-task. The task shows how many are done, like ☑ 1/3, and in lists like Today a sub-task says what it's a part of, like ↳ Birthday party. Checking off a task checks off its open sub-tasks with it; when a repeating task moves to its next date, they all open up again.</p>
        <p>
          A task you already have: open it, press ⋯ and choose <strong>Make it a sub-task of</strong> the one above it. <strong>Move it out of</strong>, in the same place, does the opposite.
        </p>
      </>
    ),
  },
  {
    id: 'projects',
    title: 'Projects and sections',
    words: 'folder group rename color delete move drag sub-project inside favorite order duplicate',
    body: (
      <>
        <p>
          A project holds tasks that belong together. On a computer, press + next to Projects; on a phone, open Browse and press <strong>Add project</strong>. The ⋯ button at the top of a project has <strong>Edit</strong> (name, color, and Inside, to put it in another project), Add to favorites, Add section, Duplicate, Archive and Delete project.
        </p>
        <p>
          Drag tasks to put them in order or into another section, and on a computer onto a project, Inbox or Today in the sidebar. Projects can be dragged into another order too. On a phone, press and hold until it lifts, then move it.
        </p>
        <p>
          <strong>Duplicate</strong> copies a project with its sections and open tasks, handy when you do the same trip or party again. A section's own ⋯ button renames it, moves it up or down, or deletes it, and its arrow folds it away.
        </p>
      </>
    ),
  },
  {
    id: 'archive',
    title: 'Put a finished project away',
    words: 'archive hide done old unarchive on hold',
    body: (
      <p>
        <strong>Archive</strong>, in a project's ⋯ menu, puts it away with its tasks and the projects inside it. They don't show in Today, Upcoming, search or filters any more, and nothing is deleted. <strong>Archived projects</strong>, below your projects, has Unarchive to bring one back.
      </p>
    ),
  },
  {
    id: 'favorites',
    title: 'Keep what you use most at the top',
    words: 'favorite star pin sidebar',
    body: <p>Projects, filters and labels have Add to favorites in their ⋯ menu. They show under Favorites, in the sidebar on a computer and in Browse on a phone. Favorites are the same for both of you.</p>,
  },
  {
    id: 'filters',
    title: 'Save a list of your own: filters',
    words: 'filter query view custom overdue assigned priority combine and or not',
    body: (
      <>
        <p>
          A filter is a saved list of the tasks you choose. Open <strong>Filters & labels</strong>, press <strong>Add filter</strong>, and say what it shows, for example <code>(overdue | today) & p1</code>. The window tells you how many tasks that is right away.
        </p>
        <table className="help-keys">
          <tbody>
            {(
              [
                ['today | overdue', '| means or'],
                ['today & p1', '& means and'],
                ['!@waiting', '! means not'],
                ['(today | overdue) & #Home', 'Brackets keep parts together'],
                ['overdue, no date', 'A comma makes two lists on one page'],
                ['today, tomorrow, jan 5, next 7 days', 'Dates'],
                ['date before: jan 5, date after: +2 weeks', 'Before or after a day'],
                ['deadline: friday, deadline before: +7 days', 'By deadline (also no deadline)'],
                ['no date, no time, recurring, subtask', 'Kinds of tasks'],
                ['p1, p2, p3, no priority', 'Priority'],
                ['#Home, ##Home, #Inbox', 'A project; ## also takes the ones inside it'],
                ['/Bills, @errand, no labels', 'Sections and labels'],
                ['assigned to: me, assigned to: others, !assigned', "Whose it is (or someone's name)"],
                ['added by: me, created: today', 'Who added it, and when'],
                ['search: paint', 'Words in the name, description or comments'],
                ['@home*', '* stands for any letters'],
              ] as const
            ).map(([say, means]) => (
              <tr key={say}>
                <td>
                  <code>{say}</code>
                </td>
                <td>{means}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>When you rename a project, section or label, your filters follow. A task you add on a filter's page gets the date, priority, project and label the filter asks for.</p>
      </>
    ),
  },
  {
    id: 'people',
    title: 'Give a task to someone',
    words: 'assign allie share',
    body: <p>Type +Name when adding it, or open the task and choose under Assigned to. Assigned to me lists yours. Someone's name can be changed at the bottom of Filters & labels, and they appear there once they've signed in.</p>,
  },
  {
    id: 'labels',
    title: 'Labels and priorities',
    words: 'tag flag',
    body: <p>Labels group tasks across projects: type @name, or manage them under Filters & labels. Priority 1 tasks come first within a day.</p>,
  },
  {
    id: 'search',
    title: 'Find a task',
    words: 'search look for old completed comment',
    body: <p>Press Search (the magnifier at the top on a phone). It looks in names, descriptions, comments and labels, also of tasks done in the last 30 days. When there are more than five, press “All … in Tasks” at the end of them for a list where you can select, sort out and change them.</p>,
  },
]

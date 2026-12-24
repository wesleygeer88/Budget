import type { HelpTopic } from '../../core/module'

export const tasksHelp: HelpTopic[] = [
  {
    id: 'add',
    title: 'Add a task by typing one line',
    words: 'quick add shortcut project label priority assign section q',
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
        </ul>
        <p>Without a project it goes to the Inbox.</p>
      </>
    ),
  },
  {
    id: 'dates',
    title: 'Dates and times you can type',
    words: 'today tomorrow next week due when calendar',
    body: (
      <>
        <p>today, tomorrow, fri, next week, weekend, in 3 days, jan 15, 1/15, the 20th, end of month, 5pm, noon, tonight, in 2 hours, tomorrow at 9. Or press the calendar button on a task and pick one.</p>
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
        <p>To move just one, pick another date (Tomorrow, or a day in the calendar): it keeps repeating. Stop repeating, in the same place, ends it.</p>
      </>
    ),
  },
  {
    id: 'paste',
    title: 'Paste a whole list',
    words: 'shopping several lines multiple tasks at once bulk',
    body: (
      <p>
        Copy a list from a message or a note and paste it where you type a task's name. The app asks: <strong>Add 5 tasks</strong> makes one of each line (bullets and numbers are left out), <strong>Make it one task</strong> puts it all in one.
      </p>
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
    words: 'complete finish mistake history',
    body: <p>Click the circle. A message with Undo shows for a few seconds. Completed lists everything finished and who did it, and has Undo too.</p>,
  },
  {
    id: 'subtasks',
    title: 'Sub-tasks',
    words: 'checklist steps nested',
    body: <p>Open a task and press Add sub-task. The task shows how many are done, like ☑ 1/3. Checking off a task checks off its open sub-tasks with it; when a repeating task moves to its next date, they all open up again.</p>,
  },
  {
    id: 'projects',
    title: 'Projects and sections',
    words: 'folder group rename color delete move drag',
    body: (
      <>
        <p>A project holds tasks that belong together. On a computer, press + next to Projects; on a phone, open Browse and press Add project. The ⋯ button at the top of a project renames, recolors or deletes it, and adds sections.</p>
        <p>Drag tasks to put them in order, into another section, or in Upcoming onto another day. On a phone, press and hold a task until it lifts, then move it.</p>
      </>
    ),
  },
  {
    id: 'people',
    title: 'Give a task to someone',
    words: 'assign allie share',
    body: <p>Type +Name when adding it, or open the task and choose under Assigned to. Assigned to me lists yours. Someone's name can be changed at the bottom of Labels, and they appear there once they've signed in.</p>,
  },
  {
    id: 'labels',
    title: 'Labels, priorities and search',
    words: 'tag flag find',
    body: <p>Labels group tasks across projects: type @name, or manage them under Labels. Priority 1 tasks come first within a day. Search looks in task names and descriptions.</p>,
  },
]

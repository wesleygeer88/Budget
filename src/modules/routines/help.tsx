import type { HelpTopic } from '../../core/module'

export const routinesHelp: HelpTopic[] = [
  {
    id: 'make',
    title: 'Make a routine',
    words: 'new create template steps add',
    body: (
      <>
        <p>
          Press <strong>+</strong> and start from a template or from a name. Then add steps in the order you do them, each with how long it should take: 5 is five minutes, 90s is ninety seconds, 1:30 is a minute and a half.
        </p>
        <p>
          <strong>⚙ Schedule and settings</strong> sets the days, the start time, whose routine it is and the color. Drag a step by its dots to move it. Notes, moving, playing just one step and deleting it are the icons at the end of the row (on a phone, under ⋯).
        </p>
      </>
    ),
  },
  {
    id: 'play',
    title: 'Play a routine',
    words: 'start run timer countdown skip later pause back plus minute shrink automatic by itself sound chime halfway voice say edit while playing plan',
    body: (
      <>
        <p>
          <strong>▶ Start</strong> shows one step at a time with a countdown, and when you'll be finished. When the time is up it keeps counting until you press ✓ Done. For hands-free routines, turn on “Start the next step by itself” in the routine's settings or in the player's ⋯ menu. The screen stays on while it runs.
        </p>
        <ul>
          <li>Up next lists every step still to come (on a phone, scroll down). Press one to do it now; the ones you skipped over come right after it. Turn the phone on its side to have the time next to the buttons.</li>
          <li>✓ Done goes to the next step, ↷ Do later moves the step to the end, ⏭ Skip leaves it out.</li>
          <li>⏸ Pause stops the clock, +1 min gives the step more time, ↩ Back returns to the last step.</li>
          <li>The arrow at the top left shrinks it to a small bar so you can use the rest of the app. End saves what you got done, or throws it away.</li>
          <li>⋯ has the sounds: when a step's time is up, softly halfway, or each step's name out loud. They are set per phone or computer.</li>
          <li>Edit the routine, also in ⋯, lets you change it while it plays: new steps join in, deleted ones go, and new lengths count right away.</li>
          <li>A step's notes show while you do it, and web addresses in them can be pressed. Long ones, like a recipe, scroll by themselves.</li>
        </ul>
        <p>At the end, steps that took much longer or shorter than planned are listed; press Use to plan them that way from now on.</p>
        <p>Starting another routine while one is running asks first. On a computer: Space done, L later, S skip, P pause, Esc shrink.</p>
      </>
    ),
  },
  {
    id: 'today',
    title: 'Today and Week',
    words: 'schedule calendar missed plan',
    body: <p>Today lists the routines scheduled for today, with what's done, missed and up next. Week shows the whole week by the hour; routines without a start time are in the Any time row, and days off have a dashed line.</p>,
  },
  {
    id: 'done',
    title: 'Did it without the app',
    words: 'mark as done forgot yesterday complete manually without playing streak timer',
    body: (
      <>
        <p>
          Press ⋯ next to a routine on Today and then <strong>Mark as done</strong>. For yesterday or an earlier day, open the routine and press Mark as done there. It counts for your streak, but not for how long the steps usually take.
        </p>
        <p>Playing just one step of a routine doesn't count as doing the routine.</p>
      </>
    ),
  },
  {
    id: 'both',
    title: 'Routines for both of us',
    words: 'share everyone each other one is enough lock up together who did it',
    body: (
      <>
        <p>Under ⚙ Schedule and settings, For says whose routine it is:</p>
        <ul>
          <li><strong>Everyone, each their own</strong>: you both do it, like brushing teeth, and each have your own streak.</li>
          <li><strong>Everyone, one of us is enough</strong>: like locking up. When one of you did it, it's done for both, and the other gets no reminder.</li>
          <li>A name: only that person sees it under Mine.</li>
        </ul>
        <p>When the other one already did a routine you share, Today says so, with the time.</p>
      </>
    ),
  },
  {
    id: 'break',
    title: 'Skip a day or take a break',
    words: 'vacation holiday sick day off pause streak missed travel',
    body: (
      <>
        <p>
          On Today, press ⋯ next to a routine and then <strong>Skip today</strong>, or <strong>Take a break…</strong> for more days. For a vacation, the ⋯ at the top of Today has <strong>Take a break from all my routines…</strong>.
        </p>
        <p>
          Days off don't break your streak, don't count as missed, and have no reminders. They are only yours: a routine you both do goes on for the other person. Back early? Press <strong>End the break</strong>. You can also give a day off afterwards, by picking a First day off in the past.
        </p>
      </>
    ),
  },
  {
    id: 'reminders',
    title: 'Reminders',
    words: 'notification alert sound before early minutes',
    body: <p>Under ⚙ Schedule and settings, a routine with a start time can have a Reminder at that time or some minutes before. A message with a Start button then comes up, as long as the app is open, and stays until you answer it. On a computer, press Turn on notifications on Today to also see it while you're in another window.</p>,
  },
  {
    id: 'stats',
    title: 'Stats and streaks',
    words: 'history insights average time streak record compare week month year',
    body: <p>Stats counts the last 7 days, 28 days or 12 months, next to the same number of days before that: how often you finished, the time spent, and how much of the plan got done. Pick a routine for its streak and how long each step really takes; if a step usually takes longer than planned, press Use to change the plan to the real time. Press a run in the History to see each step, or to delete it.</p>,
  },
  {
    id: 'delete',
    title: 'Delete or put away a routine',
    words: 'undo restore bring back archive recently deleted trash',
    body: (
      <p>
        Archive on a routine's page puts it away without losing anything; Delete removes it. Deleting a routine, a step or a run shows Undo. Routines deleted in the last 30 days are under Recently deleted, at the bottom of the Routines page; <strong>Bring back</strong> returns one with its steps and history.
      </p>
    ),
  },
]

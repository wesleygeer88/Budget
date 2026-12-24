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
          <strong>⚙ Schedule and settings</strong> sets the days, the start time, whose routine it is and the color. Drag a step by its dots, or use the arrows, to move it.
        </p>
      </>
    ),
  },
  {
    id: 'play',
    title: 'Play a routine',
    words: 'start run timer countdown skip later pause back plus minute shrink',
    body: (
      <>
        <p>
          <strong>▶ Start</strong> shows one step at a time with a countdown, and when you'll be finished. It never moves on by itself; the time just keeps counting past zero.
        </p>
        <ul>
          <li>✓ Done goes to the next step, ↷ Do later moves the step to the end, ⏭ Skip leaves it out.</li>
          <li>⏸ Pause stops the clock, +1 min gives the step more time, ↩ Back returns to the last step.</li>
          <li>The arrow at the top left shrinks it to a small bar so you can use the rest of the app. End saves what you got done, or throws it away.</li>
        </ul>
        <p>On a computer: Space done, L later, S skip, P pause, Esc shrink.</p>
      </>
    ),
  },
  {
    id: 'today',
    title: 'Today and Week',
    words: 'schedule calendar missed plan',
    body: <p>Today lists the routines scheduled for today, with what's done, missed and up next. Week shows the whole week by the hour; routines without a start time are in the Any time row.</p>,
  },
  {
    id: 'reminders',
    title: 'Reminders',
    words: 'notification alert sound bell',
    body: <p>With a start time and “Remind me” on, a message pops up when it's time, as long as the app is open. Allow notifications when asked to also see it while you're in another window. The bell in the player turns its sounds on or off.</p>,
  },
  {
    id: 'stats',
    title: 'Stats and streaks',
    words: 'history insights average time streak record',
    body: <p>Stats shows how many days you did it, your streak, how long each step really takes, and every run. If a step usually takes longer than planned, press Use to change the plan to the real time.</p>,
  },
]

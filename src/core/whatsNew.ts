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

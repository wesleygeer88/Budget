import type { HelpTopic } from './module'

/** Help that isn't about one section. */
export const generalHelp: HelpTopic[] = [
  {
    id: 'shared',
    title: 'Who sees what I add?',
    words: 'allie sync both share together refresh',
    body: (
      <>
        <p>Everyone who can sign in shares the same Budget, Tasks, Routines and House. What one of you changes shows up for the other within about 15 seconds, or right away when they come back to the app.</p>
        <p>If you both change the same thing at the same time, both changes are kept. Only when it's the very same detail, like the same date, the last one wins.</p>
      </>
    ),
  },
  {
    id: 'search',
    title: 'Find anything',
    words: 'search look for where magnifier ctrl k shortcut keyboard jump go to quick',
    body: (
      <>
        <p>
          On a computer, press <strong>Search</strong> at the top left, or <kbd>Ctrl</kbd> + <kbd>K</kbd> (<kbd>⌘</kbd> + <kbd>K</kbd> on a Mac), or <kbd>/</kbd>. On a phone, press the magnifier at the top.
        </p>
        <p>It looks in everything at once: tasks, projects, routines and their steps, what's in the house, contractors, repairs, categories, every transaction, all pages, and Help. Type a few letters, words in any order, an amount, or just ask: “where is the drill?”. Accents and one or more don't matter: “cafe” finds Café, “battery” finds batteries. The arrows and Enter pick one.</p>
        <p>Before you type, it shows what you opened from it lately, and the ways to add something. When nothing fits, press Enter to make a task out of what you typed.</p>
      </>
    ),
  },
  {
    id: 'phone',
    title: 'Put the app on your phone',
    words: 'install home screen iphone android icon',
    body: (
      <>
        <p>Open the app's address in your phone's browser and sign in, then:</p>
        <ul>
          <li>
            <strong>iPhone (Safari):</strong> Share button, then <strong>Add to Home Screen</strong>, then Add.
          </li>
          <li>
            <strong>Android (Chrome):</strong> the ⋮ menu, then <strong>Add to Home screen</strong>, then <strong>Install</strong>.
          </li>
        </ul>
        <p>It opens full screen with its own icon. The bar at the bottom switches between Budget, Tasks, Routines and House, and each section has its own tabs across the top. Slide the tabs sideways if they fade out at the edge.</p>
        <p>On Android, press and hold the app's icon for Add transaction, Add task, Today's routines and Ask the house. The Back button closes an open window first.</p>
      </>
    ),
  },
  {
    id: 'undo',
    title: 'Undo a mistake',
    words: 'delete restore back ctrl z',
    body: (
      <p>
        When you complete or delete something, a message with <strong>Undo</strong> shows at the bottom for a few seconds. On a computer, <kbd>Ctrl</kbd> + <kbd>Z</kbd> (or <kbd>⌘</kbd> + <kbd>Z</kbd>) presses it for you.
      </p>
    ),
  },
  {
    id: 'offline',
    title: 'What happens without internet?',
    words: 'offline connection save failed error',
    body: (
      <>
        <p>The app needs the internet to open. If the signal drops while you're using it, a bar at the top says it can't reach the server. Keep going: what you change stays on this device and is saved by itself once you're back online, even if you close the app in between. Try again checks right away.</p>
        <p>On a computer, the sidebar says Saved, Saving… or Not saved yet. If the server refuses a change, a message says why and the page goes back to what was last saved.</p>
      </>
    ),
  },
  {
    id: 'version',
    title: 'A bar says there is a new version',
    words: 'update updated reload refresh old version',
    body: (
      <p>
        When the app was improved while you had it open, a bar at the top says so. Press <strong>Reload</strong> when it suits you: everything you saved stays. What changed is under What's new, below.
      </p>
    ),
  },
  {
    id: 'print',
    title: 'Print a list',
    words: 'paper pdf packing list shopping',
    body: (
      <p>
        Open the page and use your browser's Print (<kbd>Ctrl</kbd> + <kbd>P</kbd>, or <kbd>⌘</kbd> + <kbd>P</kbd> on a Mac). Only the page itself comes out, without the menus and buttons, and each task has its circle to tick off with a pen.
      </p>
    ),
  },
]

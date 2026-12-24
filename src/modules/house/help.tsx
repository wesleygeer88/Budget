import type { HelpTopic } from '../../core/module'

export const houseHelp: HelpTopic[] = [
  {
    id: 'ask',
    title: 'Ask the house',
    words: 'assistant where chat photo tell find',
    body: (
      <p>
        On Ask, type a question like “Where is the drill?”, or tell it something, like “I put the tent in the attic”, and it saves that. You can send a photo and it adds what's in it. While you type, matching things show right away under the box.
      </p>
    ),
  },
  {
    id: 'things',
    title: 'Things: where everything is',
    words: 'inventory room place spot bin box category quantity search item',
    body: (
      <>
        <p>
          Things lists what you own, by room. Add a room with <strong>+ Room</strong> or <strong>+ Outside</strong>, and a shelf, closet or drawer with <strong>+ Spot</strong> after choosing a room. Then type in “Add a thing…” and press Add.
        </p>
        <p>Open a thing to set its place, category, how many, notes, facts (like a size) and the Budget purchase it came from. A bin is a thing too: choose it under “Inside” and what's in it moves along with it.</p>
      </>
    ),
  },
  {
    id: 'info',
    title: 'House info: filters, shutoffs, sizes, paint',
    words: 'fact breaker panel water main paint color size filter',
    body: <p>House info is for answers you look up once a year: filter sizes, where the shutoffs are, paint colors. Please don't put door codes or passwords here.</p>,
  },
  {
    id: 'maintenance',
    title: 'Maintenance that repeats',
    words: 'filter gutters schedule season chore reminder tasks',
    body: <p>Add something with how often, like “every 3 months”. It becomes a repeating task in the Home project in Tasks, so it shows up in Today when it's due. Checking it off there moves it to the next date, and Maintenance shows when it was last done.</p>,
  },
  {
    id: 'jobs',
    title: 'Repairs and projects',
    words: 'cost warranty quote contractor budget link',
    body: <p>Log what broke and who fixed it, or plan a project with a budget. Save it, open it again and link the Budget transactions that paid for it to see what it really cost.</p>,
  },
  {
    id: 'people',
    title: 'Contractors and Utilities',
    words: 'plumber phone power gas water internet bill provider account',
    body: <p>Contractors keeps phone numbers, what they did and whether you'd hire them again. Utilities lists your providers; choose the Budget category their bills go to and it shows what you pay each month.</p>,
  },
]

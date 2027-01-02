import type { HelpTopic } from '../../core/module'

export const houseHelp: HelpTopic[] = [
  {
    id: 'ask',
    title: 'Ask the house',
    words: 'assistant where chat photo tell find search',
    body: (
      <>
        <p>
          On <strong>Ask</strong>, type what you're looking for. While you type, everything that matches shows right away under the box: things, facts, contractors, utilities, maintenance and repairs. “Where is the drill?” and “living room paint” both work. Press one to open it.
        </p>
        <p>
          Press <strong>Send</strong> to ask the assistant instead, or tell it something, like “I put the tent in the attic”, and it saves that. With 📷 you can send a photo, and it adds what's in it.
        </p>
      </>
    ),
  },
  {
    id: 'things',
    title: 'Things: where everything is',
    words: 'inventory room place spot bin box category quantity search item rename inside',
    body: (
      <>
        <p>
          <strong>Things</strong> lists what you own, by room. Add a room with <strong>+ Room</strong> or <strong>+ Outside</strong>, and a shelf, closet or drawer with <strong>+ Spot</strong> after choosing a room. Then type in “Add a thing…” and press <strong>Add</strong>.
        </p>
        <p>
          Press a thing to set its place, category, how many, notes, facts (like a size) and the Budget purchase it came from. A bin is a thing too: open it and list what's in it under <strong>Inside</strong>. What's in a bin moves along with it. <strong>Repairs and maintenance</strong>, in the same window, lists what was done to it and what comes back.
        </p>
        <p>
          <strong>Categories</strong>, at the top, renames, adds or deletes them.
        </p>
      </>
    ),
  },
  {
    id: 'info',
    title: 'House info: filters, shutoffs, sizes, paint',
    words: 'fact breaker panel water main paint color size filter',
    body: (
      <p>
        <strong>House info</strong> is for answers you look up once a year: filter sizes, where the shutoffs are, paint colors. Press <strong>+ Add fact</strong>, or press one to change it. Please don't put door codes or passwords here.
      </p>
    ),
  },
  {
    id: 'maintenance',
    title: 'Maintenance that repeats',
    words: 'filter gutters schedule season chore reminder tasks done',
    body: (
      <>
        <p>
          Add something with how often, like “every 3 months”. It becomes a repeating task in Tasks, so it shows up in Today when it's due.
        </p>
        <p>
          Which list it's in follows from <strong>Where</strong>, or from where the thing is kept. Something in the basement goes to <strong>Chores and scheduled tidy</strong>, under Basement; something for the deck goes to <strong>Outdoors</strong>, under Deck. A room you add inside a floor counts as that floor. With no place it goes under General in Chores and scheduled tidy. Change Where and the task moves along, unless you put it in another list yourself.
        </p>
        <p>
          When you've done it, press <strong>✓ Done</strong> here or check it off in Tasks. Either way it moves to the next date, and Maintenance shows when it was last done. Clear “How often” to take the reminder off and keep the rest.
        </p>
      </>
    ),
  },
  {
    id: 'jobs',
    title: 'Repairs and projects',
    words: 'cost warranty quote contractor budget link to do todo',
    body: (
      <>
        <p>
          Log what broke and who fixed it, or plan a project with a budget. Save it, open it again and link the Budget transactions that paid for it to see what it really cost. The list says whether the warranty on the work is still good. When you delete a contractor or a thing, the repairs it was in still say its name.
        </p>
        <p>
          <strong>Projects and To dos</strong>, at the top, shows the open tasks of that list in Tasks. Press <strong>✓ Done</strong> to check one off, or press the task to open it. Keep small jobs there; log here what has a cost, a contractor or a warranty.
        </p>
      </>
    ),
  },
  {
    id: 'people',
    title: 'Contractors and Utilities',
    words: 'plumber phone power gas water internet bill provider account call email website',
    body: (
      <p>
        <strong>Contractors</strong> keeps who they are, what they did and whether you'd hire them again. Press a phone number to call, or the email or website to open it. <strong>Utilities</strong> lists your providers; choose the Budget category their bills go to and it shows the latest bill, the average and the last 12 months.
      </p>
    ),
  },
  {
    id: 'deleted',
    title: 'Get back something deleted',
    words: 'undo recently deleted restore bring back mistake',
    body: (
      <p>
        Deleting anything in House shows <strong>Undo</strong> for a few seconds. After that it's under <strong>Recently deleted</strong>, at the bottom of the House pages, for 30 days. Deleting a room, shelf or bin keeps what was in it, and bringing it back puts everything where it was. A deleted category can only be brought back with Undo.
      </p>
    ),
  },
]

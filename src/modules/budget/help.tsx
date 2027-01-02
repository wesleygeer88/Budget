import type { HelpTopic } from '../../core/module'

export const budgetHelp: HelpTopic[] = [
  {
    id: 'how',
    title: 'How the budget works',
    words: 'method envelope last month income leftover split default bank',
    body: (
      <>
        <p>Last month's income pays for this month. From it the app takes, in order: Fixed bills, Everyday spending budgets and Savings goals. What's left is split into your Savings banks by the shares in Setup.</p>
        <p>If you spend less or more than a budget, the difference goes into (or comes out of) your default bank. Banks may go below zero; that shows you've used money you haven't set aside yet.</p>
        <p>When a month's bills, budgets and goals come to more than last month's income, Month says how much is missing. That comes out of your default bank too.</p>
        <p>
          A new budget starts with <strong>Getting started</strong> at the top of Month: put your amounts in Setup, say where you stand, add last month's pay, and add your first purchase. It goes away once you've done them all.
        </p>
      </>
    ),
  },
  {
    id: 'start',
    title: 'Start the year: where you stand',
    words: 'start 2027 beginning opening starting balance accounts owe cards new year reset questions',
    body: (
      <>
        <p>
          Press <strong>Start 2027</strong> in Getting started on Month. It's for once, not every month, and has three steps: what's in each account and what you owe on credit cards, what you were both paid in the month before, and how much each bank and goal starts with.
        </p>
        <p>The last step shows what's left to give a bank, after the cards and the pay that the first month needs. <strong>Put it in General</strong> gives the rest to your default bank. It also says when the banks marked “cash” need more cash than you have.</p>
        <p>
          Every step is saved when you press Next, so you can stop and come back. To change it later, press <strong>Start 2027: where you stand</strong> at the top of Setup. Changing what a bank starts with changes its balance in every month since.
        </p>
      </>
    ),
  },
  {
    id: 'add',
    title: 'Add something you spent or earned',
    words: 'transaction purchase refund income new entry sum add up plus minus times divide calculator formula equation equals',
    body: (
      <>
        <p>
          On Month, press <strong>+ Add transaction</strong> (on a phone, the round <strong>+</strong>). Type the amount, what it was and a category. After two letters it suggests what you typed before, with its category. Then it says what's left, like “Groceries: $515.63 left”.
        </p>
        <p>The app remembers which category you gave a store and fills it in next time. When the same amount is already there from about the same day, it says so, in case one of you added it before.</p>
        <p>
          The amount can be a sum, like in Excel: <strong>=133+234</strong>. Use + - / and x, and parentheses if you need them; the = may be left out. What it comes to shows next to the amount, and only that is saved, not the sum. “Not finished” means it can't be worked out yet. On a phone, buttons for + − × ÷ are under the amount. It also works for each part of a Split, for Log, and for Total paid on a receipt; those have just a <strong>+</strong> button on a phone.
        </p>
        <p>For money coming in, switch to Income at the top. For a refund, enter a negative amount.</p>
        <p>It goes into the month of its date. If that isn't the month on the screen, a message says where it went, with Show to go there.</p>
      </>
    ),
  },
  {
    id: 'change',
    title: 'Change or delete a transaction',
    words: 'edit fix wrong amount date who undo mistake remove',
    body: (
      <p>
        On Month, press the name of a transaction to change its amount, date, category or who it was. The × next to it (or Delete in that window) removes it, and the message at the bottom has <strong>Undo</strong>.
      </p>
    ),
  },
  {
    id: 'split',
    title: 'Split one purchase over several categories',
    words: 'divide costco target parts part receipt more than one category change unsplit',
    body: (
      <>
        <p>
          In Add transaction, press <strong>Split</strong> next to the category. Pick a category and an amount for each part; the last one fills in what's left. Need more? Press <strong>+ Another category</strong>.
        </p>
        <p>It also works on something you already have, like a line from a card statement: press its name on Month, then Split.</p>
        <p>
          Each part shows on its own in the lists, marked “split”. Press one and the whole purchase opens: change the total, the parts or the date, add a category, or press <strong>Don't split</strong> to make it one again. Delete in that window removes the whole purchase; the × of one line removes only that part.
        </p>
        <p>Importing a statement later still recognizes the whole purchase as one you already have.</p>
      </>
    ),
  },
  {
    id: 'log',
    title: 'Log an electric, gas or water bill',
    words: 'utility button',
    body: (
      <p>
        The Electric, Gas and Water rows on Month have a <strong>Log</strong> button. Press it, type the amount and press Add. It's saved as “Electric bill” (or gas, water). If you also import the same bill from a bank statement it counts twice, so skip it there.
      </p>
    ),
  },
  {
    id: 'one-category',
    title: "See one category's transactions",
    words: 'filter show only row',
    body: <p>On Month, click any row in Everyday spending, Fixed bills or Savings banks. The list at the bottom then shows only that category, also when you switch months. Click the row again, or Show all, to see everything.</p>,
  },
  {
    id: 'search',
    title: 'Find a transaction from any month',
    words: 'search transactions old store how much ever total spreadsheet csv export download taxes year',
    body: (
      <>
        <p>
          <strong>Transactions</strong> has all of them. Type a store, a person, a category or an amount (84 finds 84 dollars and any cents, 84.37 only that), and choose a category, a time or a person next to it. It says how many there are and what they come to, in total and per month.
        </p>
        <p>You can change and delete them right there. <strong>Download</strong> saves the list as a file that Excel and Google Sheets open, for example everything you gave last year.</p>
      </>
    ),
  },
  {
    id: 'import',
    title: 'Import a receipt or a bank statement',
    words: 'csv excel photo pdf scan upload old spreadsheet sheet',
    body: (
      <>
        <p>
          Press <strong>Import</strong> on Month, or open the Import page. A receipt can be a photo or a PDF; the app reads the store, date, amount and items, and you check them before saving. You can split one receipt over several categories.
        </p>
        <p>For a statement, download a CSV or Excel file from your bank or card's website and choose it. Lines that look like something you already have are unchecked and marked “duplicate?”.</p>
        <p>
          Lines from a store it doesn't know yet wait at the top of Month under “need a category”. Pick one, and it offers to put the others from that store in the same category.
        </p>
        <p>
          Was it the wrong file? <strong>Undo</strong> in the message takes the whole import back. Later, press <strong>Take back</strong> next to it under Last imports, on the Import page.
        </p>
        <p>The Import page also takes an old yearly budget spreadsheet, for History.</p>
      </>
    ),
  },
  {
    id: 'banks',
    title: 'Savings banks and goals',
    words: 'balance bar full cap target negative below zero',
    body: (
      <>
        <p>
          <strong>Banks</strong> shows what each savings bank holds. The bar is how full it is compared with “Full at” in Setup; a bank with no full size is all green above zero, and the bar is empty at or below zero. Point at or tap a bank for details.
        </p>
        <p>A savings goal has a target and a last month. The dashed line on its bar is where it should be by now.</p>
        <p>Press the name of a bank or goal to see it month by month: what was added, spent and moved, and what it held. Press a month there to see what was spent.</p>
      </>
    ),
  },
  {
    id: 'move',
    title: 'Move money from one bank to another',
    words: 'transfer shift between savings banks goals below zero cover reallocate',
    body: (
      <>
        <p>
          Press <strong>Move money</strong> on Banks, or at Savings banks this month on Month. Choose From, To and the amount; under each you see what it holds now and what it will hold.
        </p>
        <p>It isn't spending, so no budget changes. It's listed with that month's transactions on Month: press it there to change it, or × to undo it. Moving money into a goal doesn't change what the goal gets each month; that's in Setup.</p>
      </>
    ),
  },
  {
    id: 'month-end',
    title: 'Close a month',
    words: 'month end reconcile balance short over accounts cash credit cards',
    body: (
      <p>
        On <strong>Month end</strong>, type what each account really holds and what you owe on credit cards. The app compares that with what your banks should hold and says whether you're short or over. Press Close to save it; you can come back and update it. A closed month says so on Month, because anything you change there moves the bank balances.
      </p>
    ),
  },
  {
    id: 'history',
    title: 'Look back over a year',
    words: 'year totals past',
    body: <p>History shows every category month by month for a year, with income and total spending. Press any number to see the transactions behind it. The last column is the average a month, over the months that are finished: handy when you set a budget. Pick another year at the top.</p>,
  },
  {
    id: 'setup',
    title: 'Change budgets, banks, goals and accounts',
    words: 'settings category amount percent share start month archive remove bring back members earlier numbers order drag reorder sort',
    body: (
      <>
        <p>All of it is in Setup, and it saves as you go. An Everyday spending budget is a fixed amount or a percent of income (like tithing). Bank shares should add up to 100%; anything missing goes to the default bank.</p>
        <p>
          <strong>Changes below count from</strong> says from which month a new amount, share or goal counts: this month, next month, or the beginning (every month). Earlier months keep the numbers they had, listed under Earlier numbers. Names change everywhere.
        </p>
        <p>Drag a row by its ⋮⋮ to put it somewhere else; Month and Banks show them in the same order.</p>
        <p>× removes a category from that month on. Earlier months keep it, and so does any month where you spent something in it. If a bank or goal still holds money, it asks where that should go. To get one back, open Removed under its list and press Bring back.</p>
      </>
    ),
  },
  {
    id: 'backup',
    title: 'Backups',
    words: 'download restore export start over erase',
    body: (
      <p>
        At the bottom of Setup, <strong>Download backup</strong> saves the whole budget as a file. <strong>Restore backup</strong> replaces everything in the budget with what's in the file, for both of you. It asks first, and downloads what was there before, so you can always go back. Start over works the same way.
      </p>
    ),
  },
]

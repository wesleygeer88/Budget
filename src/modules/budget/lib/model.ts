/** Month key, e.g. "2027-01". */
export type MonthKey = string
/** ISO date, e.g. "2027-01-15". */
export type ISODate = string

export type CategoryKind = 'fixed' | 'semi' | 'bank' | 'goal' | 'income'

/** The numbers of a category that can differ from month to month. */
export interface MonthlyValues {
  archived?: boolean
  amount?: number
  percentOfIncome?: number
  sharePct?: number
  isDefault?: boolean
  target?: number
  startMonth?: MonthKey
  endMonth?: MonthKey
}

/** What a category had before a change in Setup: counts for the months before `until`. */
export interface PastValues extends MonthlyValues {
  until: MonthKey
}

export interface Category {
  id: string
  name: string
  kind: CategoryKind
  /** Removed in Setup. */
  archived?: boolean
  /** fixed: monthly amount. semi: monthly budget (ignored when percentOfIncome is set). */
  amount?: number
  /** semi: budget as a % of the month's income (e.g. Tithing = 10). */
  percentOfIncome?: number
  /** bank: share of the leftover each month, in %. */
  sharePct?: number
  /** bank: receives whatever is not assigned elsewhere (unallocated %, under/overspend). One bank. */
  isDefault?: boolean
  /** bank/goal: this money must be kept in cash, not investments. */
  needsCash?: boolean
  /** bank: "full bank" size. */
  cap?: number
  /** bank/goal: balance at the budget's start month. */
  openingBalance?: number
  /** goal: target amount and the months it should be saved over (inclusive). */
  target?: number
  startMonth?: MonthKey
  endMonth?: MonthKey
  /** What counted in earlier months, oldest first. The values above are the newest. See `at` in calc.ts. */
  past?: PastValues[]
}

export type TxnKind = 'expense' | 'income'
export type TxnSource = 'manual' | 'import' | 'legacy'

export interface Txn {
  id: string
  date: ISODate
  /** Positive = money spent (expense) or received (income). Negative expense = refund. */
  amount: number
  description: string
  kind: TxnKind
  /** Undefined = needs a category. */
  categoryId?: string
  who?: string
  source: TxnSource
  batchId?: string
}

/** Money moved from one savings bank or goal to another. Not spending: it only changes what each one holds. */
export interface Move {
  id: string
  date: ISODate
  /** Always more than zero. */
  amount: number
  /** The bank or goal it came out of, and the one it went into. */
  from: string
  to: string
  note?: string
  who?: string
}

/** retirement accounts count toward net worth only, never toward banks. */
export type AccountKind = 'cash' | 'invested' | 'retirement'

export interface Account {
  id: string
  name: string
  kind: AccountKind
  archived?: boolean
}

/** Result of the month-end close: account balances entered and the reconciliation they produced. */
export interface MonthClose {
  month: MonthKey
  closedAt: string
  /** accountId -> balance at month end */
  balances: Record<string, number>
  /** What is owed on credit cards at month end (cards are not tracked individually yet). */
  cardsOwed: number
}

export interface Rule {
  /** Lower-case text that must appear in the transaction description. */
  pattern: string
  categoryId: string
  kind: TxnKind
}

export interface BudgetSettings {
  /** First month the budget runs; bank balances count from here. */
  startMonth: MonthKey
  members: string[]
}

/** Everything, in one piece: the backup file format. */
export interface BudgetData {
  version: 1
  settings: BudgetSettings
  categories: Category[]
  accounts: Account[]
  txns: Txn[]
  closes: MonthClose[]
  rules: Rule[]
  /** Not in backups from before money could be moved. */
  moves?: Move[]
}

/** Spending or income summed for one category in one month (category undefined = uncategorized). */
export interface MonthTotal {
  month: MonthKey
  kind: TxnKind
  categoryId?: string
  total: number
  count: number
}

/** A statement that was imported, as one thing to take back. */
export interface Imported {
  id: string
  /** When, and by whom. */
  at: string
  who: string | null
  first: ISODate
  last: ISODate
  ids: string[]
  spent: number
  income: number
}

/** What a search over every month found: the newest transactions, and what they all come to per month. */
export interface Found {
  txns: Txn[]
  /** Newest first, also counting what isn't in `txns`. */
  months: { month: MonthKey; count: number; spent: number; income: number }[]
}

/**
 * What the app keeps loaded: settings and the small lists in full, plus monthly totals for every month.
 * Individual transactions are loaded a month (or a date range) at a time.
 */
export interface Ledger {
  settings: BudgetSettings
  categories: Category[]
  accounts: Account[]
  closes: MonthClose[]
  rules: Rule[]
  totals: MonthTotal[]
  moves: Move[]
  /** Years that have rows imported from an old budget sheet. */
  legacyYears: number[]
  /** Who is signed in (null when the sign-in is off, as on a developer's computer). */
  me: { email: string; name: string } | null
}

/** Rows as the House API sends them (one per thing, linked by id). */

export type PlaceKind = 'room' | 'outside' | 'spot'
export type FactTopic = 'filter' | 'shutoff' | 'size' | 'other'
export type Season = 'spring' | 'summer' | 'fall' | 'winter'
export type JobKind = 'repair' | 'project'
export type JobStatus = 'idea' | 'planned' | 'in_progress' | 'done'
export type Service = 'power' | 'gas' | 'water' | 'trash' | 'internet' | 'phone' | 'insurance' | 'other'

export interface Place {
  id: string
  name: string
  parent_id: string | null
  kind: PlaceKind
  notes: string
  position: number
}

export interface Category {
  id: string
  name: string
  position: number
}

export interface Item {
  id: string
  name: string
  place_id: string | null
  in_item_id: string | null
  category_id: string | null
  quantity: number
  notes: string
  budget_txn_id: string | null
  created_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
}

export interface Fact {
  id: string
  topic: FactTopic
  label: string
  value: string
  item_id: string | null
  place_id: string | null
  notes: string
  position: number
}

export interface Maintenance {
  id: string
  name: string
  item_id: string | null
  place_id: string | null
  season: Season | null
  task_id: string | null
  notes: string
  position: number
  /** From the linked task. */
  due_date: string | null
  due_string: string | null
  task_completed_at: string | null
  last_done_at: string | null
  times_done: number
}

export interface Contact {
  id: string
  name: string
  trade: string
  phone: string
  email: string
  website: string
  hire_again: 0 | 1 | null
  notes: string
}

export interface Job {
  id: string
  kind: JobKind
  title: string
  status: JobStatus
  item_id: string | null
  place_id: string | null
  contact_id: string | null
  /** The name of the thing or the contact, when it was deleted since. */
  item_was?: string | null
  contact_was?: string | null
  started_on: string | null
  done_on: string | null
  budget_cents: number | null
  warranty_until: string | null
  notes: string
  created_at: string
}

export interface Txn {
  id: string
  date: string
  amount_cents: number
  description: string
  kind?: string
  category?: string | null
}

export interface JobTxn extends Txn {
  job_id: string
  txn_id: string
}

export interface Provider {
  id: string
  name: string
  service: Service
  account_number: string
  phone: string
  website: string
  budget_category_id: string | null
  notes: string
}

export interface BudgetCategory {
  id: string
  name: string
  kind: string
  archived: boolean
}

/** Something deleted in the last 30 days. */
export interface Deleted {
  kind: Kind
  id: string
  name: string
  deleted_at: string
}

export interface HouseData {
  version: number
  me: string | null
  deleted: Deleted[]
  places: Place[]
  categories: Category[]
  items: Item[]
  facts: Fact[]
  maintenance: Maintenance[]
  contacts: Contact[]
  jobs: Job[]
  jobTxns: JobTxn[]
  providers: Provider[]
  budgetCategories: BudgetCategory[]
  providerSpend: { category_id: string; month: string; cents: number; n: number }[]
  itemTxns: Txn[]
  people: { email: string; name: string }[]
}

export const EMPTY: HouseData = {
  version: 0,
  me: null,
  deleted: [],
  places: [],
  categories: [],
  items: [],
  facts: [],
  maintenance: [],
  contacts: [],
  jobs: [],
  jobTxns: [],
  providers: [],
  budgetCategories: [],
  providerSpend: [],
  itemTxns: [],
  people: [],
}

/** The API's resource names, and the data list each lives in. */
export const LISTS = {
  places: 'places',
  categories: 'categories',
  items: 'items',
  facts: 'facts',
  maintenance: 'maintenance',
  contacts: 'contacts',
  jobs: 'jobs',
  providers: 'providers',
} as const
export type Kind = keyof typeof LISTS

/** What a row is called, whatever kind it is. */
export function nameOfRow(r: object): string {
  const { name, title, label } = r as { name?: string; title?: string; label?: string }
  return name ?? title ?? label ?? ''
}

export const TOPICS: { id: FactTopic; label: string }[] = [
  { id: 'filter', label: 'Filters' },
  { id: 'shutoff', label: 'Shutoffs and panels' },
  { id: 'size', label: 'Sizes and parts' },
  { id: 'other', label: 'Other' },
]
export const SEASONS: { id: Season | null; label: string }[] = [
  { id: null, label: 'All year' },
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'fall', label: 'Fall' },
  { id: 'winter', label: 'Winter' },
]
export const STATUSES: { id: JobStatus; label: string }[] = [
  { id: 'idea', label: 'Idea' },
  { id: 'planned', label: 'Planned' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
]
export const SERVICES: { id: Service; label: string; icon: string }[] = [
  { id: 'power', label: 'Power', icon: '⚡' },
  { id: 'gas', label: 'Gas', icon: '🔥' },
  { id: 'water', label: 'Water', icon: '💧' },
  { id: 'trash', label: 'Trash', icon: '🗑️' },
  { id: 'internet', label: 'Internet', icon: '🌐' },
  { id: 'phone', label: 'Phone', icon: '📱' },
  { id: 'insurance', label: 'Insurance', icon: '🛡️' },
  { id: 'other', label: 'Other', icon: '🏷️' },
]

import { SERVICES, STATUSES, TOPICS, type HouseData } from './model'
import { itemsIn, matches, placePath, whereIs } from './places'
import { onDate } from './words'

export interface Found {
  key: string
  icon: string
  label: string
  detail: string
  /** The page that shows it, opened. */
  to: string
}

/** Words that say nothing about what's being looked for: "What paint did we use in the living room?" */
const FILLER = new Set(
  "a an the is are was were do does did have has had i we you our my me it its in on at of for to from with and or what whats which where wheres when who whos how much many kind use used take takes put size's please find show".split(' '),
)

/** Everything about the house that matches all the words, best matches first. Works for a question, too. */
export function findInHouse(data: HouseData, query: string): Found[] {
  const words = query.toLowerCase().replace(/[?!,;"“”]|[.'’](?=\s|$)/g, ' ').split(/\s+/).filter(Boolean)
  const telling = words.filter((w) => !FILLER.has(w.replace(/['’]/g, '')))
  const q = (telling.length ? telling : words).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w)).join(' ')
  if (!q) return []
  const place = (id: string | null) => placePath(data.places, id)
  const item = (id: string | null) => data.items.find((i) => i.id === id)?.name ?? ''
  const contact = (id: string | null) => data.contacts.find((c) => c.id === id)?.name ?? ''
  const found: (Found & { text: string })[] = [
    ...data.items.map((i) => {
      const facts = data.facts.filter((f) => f.item_id === i.id).map((f) => `${f.label}: ${f.value}`)
      const where = whereIs(data.places, data.items, i)
      const category = data.categories.find((c) => c.id === i.category_id)?.name ?? ''
      return { key: i.id, icon: '📦', label: i.name, detail: [where || 'place unknown', ...facts].join(' · '), to: `/house/things?item=${i.id}`, text: `${i.notes} ${category}` }
    }),
    ...data.facts
      .filter((f) => !f.item_id)
      .map((f) => ({ key: f.id, icon: '📝', label: `${f.label}: ${f.value}`, detail: place(f.place_id), to: `/house/info?open=${f.id}`, text: `${f.notes} ${TOPICS.find((t) => t.id === f.topic)?.label}` })),
    ...data.places.map((p) => {
      const n = itemsIn(data.places, data.items, p.id).length
      return { key: p.id, icon: '🚪', label: place(p.id), detail: `${n} thing${n === 1 ? '' : 's'}`, to: `/house/things?place=${p.id}`, text: p.notes }
    }),
    ...data.contacts.map((c) => ({ key: c.id, icon: '👷', label: c.name, detail: [c.trade, c.phone].filter(Boolean).join(' · '), to: `/house/contractors?open=${c.id}`, text: `${c.email} ${c.website} ${c.notes}` })),
    ...data.providers.map((p) => {
      const service = SERVICES.find((s) => s.id === p.service)
      return { key: p.id, icon: service?.icon ?? '🏷️', label: p.name, detail: [service?.label, p.phone].filter(Boolean).join(' · '), to: `/house/utilities?open=${p.id}`, text: `${p.account_number} ${p.website} ${p.notes}` }
    }),
    ...data.maintenance.map((m) => ({
      key: m.id,
      icon: '🧰',
      label: m.name,
      detail: [m.due_string, m.due_date && !m.task_completed_at && `next ${onDate(m.due_date)}`].filter(Boolean).join(' · ') || 'No schedule',
      to: `/house/maintenance?open=${m.id}`,
      text: `${m.notes} ${item(m.item_id)} ${place(m.place_id)}`,
    })),
    ...data.jobs.map((j) => ({
      key: j.id,
      icon: '🔧',
      label: j.title,
      detail: [j.done_on ? `done ${onDate(j.done_on)}` : STATUSES.find((s) => s.id === j.status)?.label, contact(j.contact_id)].filter(Boolean).join(' · '),
      to: `/house/jobs?open=${j.id}`,
      text: `${j.notes} ${item(j.item_id)} ${place(j.place_id)}`,
    })),
  ]
  const named = (f: Found) => (matches(f.label, q) ? 0 : 1)
  return found
    .filter((f) => matches(`${f.label} ${f.detail} ${f.text}`, q))
    .sort((a, b) => named(a) - named(b))
    .map(({ text: _t, ...f }) => f)
}

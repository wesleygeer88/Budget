import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { findAmong, type Findable, type Findings, type Ranked } from '../../../core/find'
import { SERVICES, STATUSES, TOPICS, type HouseData } from './model'
import { itemsIn, placePath, whereIs } from './places'
import { useHouse } from './store'
import { onDate } from './words'

/** Everything about the house that fits the words, best first. Works for a question, too. */
export const findInHouse = (data: HouseData, query: string): Ranked[] => findAmong(houseThings(data), query)

function houseThings(data: HouseData): Findable[] {
  const place = (id: string | null) => placePath(data.places, id)
  const item = (id: string | null) => data.items.find((i) => i.id === id)?.name ?? ''
  const contact = (id: string | null) => data.contacts.find((c) => c.id === id)?.name ?? ''
  const things: Findable[] = [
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
  // "What's in the garage?": the place, trade or company next to a name counts, too.
  return things.map((t) => ({ ...t, text: `${t.detail} ${t.text}` }))
}

export function useFindHouse(query: string): Findings {
  const { data } = useHouse()
  const navigate = useNavigate()
  const all = useMemo(() => houseThings(data), [data])
  return {
    found: useMemo(() => findAmong(all, query), [all, query]),
    add: [{ label: 'Add a thing to House', words: 'new item own bought where', run: () => navigate('/house/things?add=1') }],
  }
}

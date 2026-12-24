import { Empty } from '../components/ui'
import type { Kind } from '../lib/model'
import { useHouse } from '../lib/store'
import { onDay } from '../lib/words'

const WHAT: Record<Kind, string> = {
  places: 'Place',
  categories: 'Category',
  items: 'Thing',
  facts: 'Fact',
  maintenance: 'Maintenance',
  contacts: 'Contractor',
  jobs: 'Repair or project',
  providers: 'Utility',
}

/** What was deleted in the last 30 days, ready to bring back. */
export function DeletedPage() {
  const { data, restore } = useHouse()
  return (
    <div className="hs-page">
      <div className="hs-head">
        <h1>Recently deleted</h1>
      </div>
      <p className="muted small">Everything deleted from House in the last 30 days. Bring back puts it where it was, with what was in it.</p>
      {data.deleted.length === 0 ? (
        <Empty icon="🧹" title="Nothing deleted lately" />
      ) : (
        <ul className="hs-list card hs-card">
          {data.deleted.map((d) => (
            <li key={d.id} className="hs-inline hs-gone">
              <span className="hs-grow">
                {d.name}{' '}
                <span className="muted small">
                  · {WHAT[d.kind]} · {onDay(d.deleted_at)}
                </span>
              </span>
              <button type="button" className="small" onClick={() => restore(d)}>
                Bring back
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

import { Link, useNavigate, useParams } from 'react-router-dom'
import { useConfirm } from '../../../core/feedback'
import { NotFound } from '../../../core/NotFound'
import { Popover } from '../../../core/Popover'
import { useSortable } from '../../../core/useSortable'
import { bySort } from '../lib/arrange'
import { parseFilter } from '../lib/filter'
import type { Filter, Label } from '../lib/model'
import { useTasks } from '../lib/store'
import { Dot } from '../components/bits'
import { EmptyState } from '../components/TaskList'
import { FilterView, Lists } from './DateViews'

/** Saved filters, labels, and the names shown for each person. */
export function FiltersPage() {
  const { data, open, today, edit, renamePerson } = useTasks()
  const filters = [...data.filters].sort(bySort)
  const labels = [...data.labels].sort(bySort)
  const count = (f: Filter) => {
    const lists = parseFilter(f.query, data, today)
    return typeof lists === 'string' ? undefined : open.filter((t) => lists.some((l) => l.match(t))).length
  }
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Filters & labels</h1>
      </header>

      <header className="section-head">
        <h2>Filters</h2>
        <button type="button" className="link small push" onClick={() => edit({ kind: 'filter' })}>
          Add filter
        </button>
      </header>
      <ul className="plain-list">
        {filters.map((f) => (
          <Row key={f.id} kind="filter" item={f} all={filters} to={`/tasks/filters/${f.id}`} name={f.name} detail={f.query} n={count(f)} />
        ))}
        {!filters.length && <li className="muted">No filters yet. A filter is a saved list of tasks you choose, like everything overdue or due today with priority 1.</li>}
      </ul>

      <header className="section-head">
        <h2>Labels</h2>
        <button type="button" className="link small push" onClick={() => edit({ kind: 'label' })}>
          Add label
        </button>
      </header>
      <ul className="plain-list">
        {labels.map((l) => (
          <Row key={l.id} kind="label" item={l} all={labels} to={`/tasks/labels/${l.id}`} name={`@${l.name}`} n={open.filter((t) => t.labels.includes(l.id)).length} />
        ))}
        {!labels.length && <li className="muted">No labels yet. Add one here or type @label when adding a task.</li>}
      </ul>

      <header className="section-head">
        <h2>People</h2>
      </header>
      <p className="hint">Names used for assigning tasks (type +Name when adding one). Everyone appears here after signing in once.</p>
      <ul className="plain-list">
        {data.people.map((p) => (
          <li key={p.email}>
            <span className="avatar">{p.name.slice(0, 1).toUpperCase()}</span>
            <input
              aria-label={`Name for ${p.email}`}
              defaultValue={p.name}
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.name && renamePerson(p.email, e.target.value.trim())}
            />
            <span className="muted small">{p.email}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A filter or label in its list. Drag to put them in order. */
function Row({ kind, item, all, to, name, detail, n }: { kind: 'filter' | 'label'; item: Filter | Label; all: (Filter | Label)[]; to: string; name: string; detail?: string; n?: number }) {
  const { updateFilter, updateLabel } = useTasks()
  const { ref, mark, props } = useSortable<HTMLLIElement>({
    id: item.id,
    label: name,
    kind,
    list: all,
    move: (id, position) => (kind === 'filter' ? updateFilter(id, { position }) : updateLabel(id, { position })),
    ignore: 'button',
  })
  return (
    <li ref={ref} {...props} className={mark ? `drop-${mark}` : ''}>
      <Dot color={item.color} />
      <span className="named">
        <Link to={to} draggable={false}>
          {name}
        </Link>
        {detail && <span className="muted small query">{detail}</span>}
      </span>
      <span className="muted small">{n || ''}</span>
      <ItemMenu kind={kind} item={item} />
    </li>
  )
}

/** The ⋯ menu of a filter or label. */
function ItemMenu({ kind, item }: { kind: 'filter' | 'label'; item: Filter | Label }) {
  const { edit, updateFilter, updateLabel, deleteFilter, deleteLabel } = useTasks()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const { id } = useParams()
  const what = kind === 'filter' ? 'Filter' : 'Label'
  return (
    <Popover button="⋯" className="icon-btn" title={`${what} options${id ? '' : ` for ${item.name}`}`} align="right">
      {(close) => {
        const does = (run: () => void) => () => {
          close()
          run()
        }
        return (
          <div className="menu">
            <button type="button" onClick={does(() => edit({ kind, id: item.id }))}>
              Edit
            </button>
            <button type="button" onClick={does(() => (kind === 'filter' ? updateFilter : updateLabel)(item.id, { favorite: !item.favorite }))}>
              {item.favorite ? 'Remove from favorites' : 'Add to favorites'}
            </button>
            <button
              type="button"
              className="danger"
              onClick={does(async () => {
                if (kind === 'filter') deleteFilter(item.id)
                else if (await confirm({ title: `Delete “${item.name}”?`, text: 'Tasks with this label keep everything else.', confirm: 'Delete', danger: true })) deleteLabel(item.id)
                else return
                if (id) navigate('/tasks/labels')
              })}
            >
              Delete {kind}
            </button>
          </div>
        )
      }}
    </Popover>
  )
}

/** One saved filter: a list for each part between commas. */
export function FilterPage() {
  const { id } = useParams()
  const { data, today, edit } = useTasks()
  const filter = data.filters.find((f) => f.id === id)
  if (!filter) return <NotFound what="filter" to="/tasks/labels" back="Go to Filters & labels" />
  const lists = parseFilter(filter.query, data, today)
  const menu = <ItemMenu kind="filter" item={filter} />
  if (typeof lists === 'string')
    return (
      <div className="tasks-page">
        <header className="tasks-head">
          <h1>{filter.name}</h1>
          <span className="head-actions">{menu}</span>
        </header>
        <p className="muted small query">{filter.query}</p>
        <EmptyState title="This filter needs a change" hint={lists} />
        <p className="center">
          <button type="button" onClick={() => edit({ kind: 'filter', id })}>
            Edit filter
          </button>
        </p>
      </div>
    )
  return <Lists view={`filter:${filter.id}`} title={filter.name} hint={filter.query} menu={menu} lists={lists} empty="No tasks match this filter now" />
}

export function LabelPage() {
  const { id } = useParams()
  const { data } = useTasks()
  const label = data.labels.find((l) => l.id === id)
  if (!label) return <NotFound what="label" to="/tasks/labels" back="Go to Filters & labels" />
  return (
    <FilterView
      view={`label:${label.id}`}
      title={`@${label.name}`}
      menu={<ItemMenu kind="label" item={label} />}
      filter={(t) => t.labels.includes(label.id)}
      empty="No open tasks with this label"
      defaults={{ labels: [label.id] }}
    />
  )
}

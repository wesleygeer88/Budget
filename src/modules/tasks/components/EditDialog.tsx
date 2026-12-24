import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Dialog } from '../../../core/Dialog'
import { parseFilter } from '../lib/filter'
import { COLORS } from '../lib/model'
import { withInner } from '../lib/projects'
import { normalizeName } from '../lib/quickAdd'
import { useTasks } from '../lib/store'

/** The window to add or change a project, a label or a saved filter, opened with `edit(…)` from anywhere in Tasks. */
export function EditDialog() {
  const { editing } = useTasks()
  if (!editing) return null
  const Window = { project: ProjectWindow, label: LabelWindow, filter: FilterWindow }[editing.kind]
  return <Window key={`${editing.kind} ${editing.id}`} id={editing.id} />
}

interface Common {
  name: string
  color: string
  favorite: boolean
}

/** What all three have: a name, a color and a place under Favorites. */
function Fields({ what, fresh, value, onChange, problem, changed, onSave, children }: {
  what: string
  fresh: boolean
  value: Common
  onChange(v: Partial<Common>): void
  /** Why it can't be saved yet. */
  problem?: string
  changed: boolean
  onSave(): void
  children?: ReactNode
}) {
  const { edit } = useTasks()
  const close = () => edit(null)
  const ready = !!value.name.trim() && !problem
  return (
    <Dialog
      title={`${fresh ? 'Add' : 'Edit'} ${what}`}
      dirty={changed}
      onClose={close}
      onSubmit={() => {
        if (!ready) return
        onSave()
        close()
      }}
    >
      <label className="stacked-field">
        Name
        <input autoFocus value={value.name} onChange={(e) => onChange({ name: e.target.value })} />
      </label>
      {children}
      <div className="stacked-field">
        <span>Color</span>
        <div className="color-row" role="group" aria-label="Color">
          {COLORS.map((c) => (
            <button type="button" key={c.id} className={`swatch ${value.color === c.id ? 'on' : ''}`} title={c.name} aria-label={c.name} aria-pressed={value.color === c.id} style={{ background: c.hex }} onClick={() => onChange({ color: c.id })} />
          ))}
        </div>
      </div>
      <label className="inline">
        <input type="checkbox" checked={value.favorite} onChange={(e) => onChange({ favorite: e.target.checked })} /> Show under Favorites
      </label>
      <div className="ask-foot">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={!ready}>
          {fresh ? 'Add' : 'Save'}
        </button>
      </div>
    </Dialog>
  )
}

/** The fields' values while they're being changed. */
function useDraft<T extends object>(first: T) {
  const [draft, setDraft] = useState(first)
  return { draft, change: (v: Partial<T>) => setDraft((d) => ({ ...d, ...v })), changed: JSON.stringify(draft) !== JSON.stringify(first) }
}

function ProjectWindow({ id }: { id?: string }) {
  const { data, projects, addProject, updateProject } = useTasks()
  const navigate = useNavigate()
  const [p] = useState(() => data.projects.find((x) => x.id === id))
  const { draft, change, changed } = useDraft({ name: p?.name ?? '', color: p?.color ?? COLORS[1 + (data.projects.length % (COLORS.length - 1))].id, favorite: p?.favorite ?? false, parent_id: p?.parent_id ?? null })
  const inside = p ? withInner(data.projects, p.id) : new Set()
  return (
    <Fields
      what="project"
      fresh={!p}
      value={draft}
      onChange={change}
      changed={changed}
      onSave={() => {
        const all = { ...draft, name: draft.name.trim() }
        if (p) updateProject(p.id, all)
        else navigate(`/tasks/projects/${addProject(all).id}`)
      }}
    >
      {projects.length > 0 && (
        <label className="stacked-field">
          Inside
          <select value={draft.parent_id ?? ''} onChange={(e) => change({ parent_id: e.target.value || null })}>
            <option value="">No other project</option>
            {projects
              .filter((x) => !inside.has(x.project.id))
              .map(({ project, depth }) => (
                <option key={project.id} value={project.id}>
                  {'\u00a0\u00a0'.repeat(depth)}
                  {project.name}
                </option>
              ))}
          </select>
        </label>
      )}
    </Fields>
  )
}

function LabelWindow({ id }: { id?: string }) {
  const { data, addLabel, updateLabel } = useTasks()
  const [l] = useState(() => data.labels.find((x) => x.id === id))
  const { draft, change, changed } = useDraft({ name: l?.name ?? '', color: l?.color ?? 'gray', favorite: l?.favorite ?? false })
  const name = draft.name.trim().replace(/^@/, '')
  const taken = data.labels.some((x) => x.id !== id && normalizeName(x.name) === normalizeName(name))
  return (
    <Fields
      what="label"
      fresh={!l}
      value={draft}
      onChange={change}
      changed={changed}
      problem={taken ? 'There is a label with that name already.' : undefined}
      onSave={() => (l ? updateLabel(l.id, { ...draft, name }) : void updateLabel(addLabel(name, draft.color).id, { favorite: draft.favorite }))}
    >
      {taken && <p className="hint">There is a label with that name already.</p>}
    </Fields>
  )
}

const EXAMPLES = ['today | overdue', 'next 7 days', 'no date', 'p1 & !@waiting', 'assigned to: me']

function FilterWindow({ id }: { id?: string }) {
  const { data, open, today, addFilter, updateFilter } = useTasks()
  const [f] = useState(() => data.filters.find((x) => x.id === id))
  const { draft, change, changed } = useDraft({ name: f?.name ?? '', query: f?.query ?? '', color: f?.color ?? 'gray', favorite: f?.favorite ?? false })
  const lists = parseFilter(draft.query, data, today)
  const n = typeof lists === 'string' ? 0 : open.filter((t) => lists.some((l) => l.match(t))).length
  return (
    <Fields
      what="filter"
      fresh={!f}
      value={draft}
      onChange={change}
      changed={changed}
      problem={typeof lists === 'string' ? lists : undefined}
      onSave={() => {
        const all = { ...draft, name: draft.name.trim(), query: draft.query.trim() }
        if (f) updateFilter(f.id, all)
        else addFilter(all)
      }}
    >
      <label className="stacked-field">
        Filter
        <input value={draft.query} placeholder="(overdue | today) & p1" autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => change({ query: e.target.value })} />
      </label>
      <p className="hint" role="status">
        {draft.query.trim() ? (typeof lists === 'string' ? lists : `Shows ${n} task${n === 1 ? '' : 's'} now.`) : 'Words that say which tasks to show. Press one to start with it:'}
      </p>
      <div className="examples">
        {EXAMPLES.map((q) => (
          <button type="button" key={q} className="chip-btn" onClick={() => change({ query: q })}>
            {q}
          </button>
        ))}
        <Link className="small" to="/help/tasks#filters">
          Everything a filter can say
        </Link>
      </div>
    </Fields>
  )
}

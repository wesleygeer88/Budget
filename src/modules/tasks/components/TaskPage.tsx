import type { ReactNode } from 'react'
import { Popover } from '../../../core/Popover'
import { byDue, bySort, comparer, GROUPS, SORTS, USUAL, type Group } from '../lib/arrange'
import type { GroupBy, SortBy, ViewOptions } from '../lib/model'
import { useTasks } from '../lib/store'
import { useAllFolded } from '../lib/useFolded'
import { SelectButton } from './SelectBar'
import { AddTaskLine } from './TaskEditor'
import { DropZone, EmptyState, FlatList, TaskTree } from './TaskList'

/** A part of a page: a section, a day, or a group made with Display. */
export interface Block extends Group {
  /** What it's called on a board, where every column has a title. */
  column?: string
  /** Buttons next to its title. */
  actions?: ReactNode
}

/**
 * A page with tasks on it: the title, what can be done with the list (select, display, and a page's own menu), and the
 * tasks, as a list or on a board with a column for each part.
 */
export function TaskPage({
  view,
  title,
  count,
  aside,
  above,
  below,
  menu,
  usual,
  groups,
  canShowDone,
  nested,
  blocks,
  after,
  empty,
}: {
  /** What Display remembers its choices by. */
  view: string
  title: ReactNode
  count?: ReactNode
  /** Before the buttons at the top right. */
  aside?: ReactNode
  /** Between the page's top and its title, and right below the title. */
  above?: ReactNode
  below?: ReactNode
  menu?: ReactNode
  /** What the usual order is called. */
  usual: string
  groups?: GroupBy[]
  canShowDone?: boolean
  /** Tasks are in the order you put them, with their sub-tasks under them. Otherwise a flat list with each task's project. */
  nested?: boolean
  blocks: Block[]
  /** After the last part: Add section, Show 2 more weeks. */
  after?: ReactNode
  empty?: { title: string; hint?: string } | null
}) {
  const { viewOf } = useTasks()
  const options = viewOf(view)
  const board = options.layout === 'board'
  const parts = blocks.map((b) => <Part key={b.key} view={view} block={b} options={options} nested={nested} />)
  return (
    <div className={`tasks-page ${board ? 'wide' : ''}`}>
      {above}
      <header className="tasks-head">
        <h1>{title}</h1>
        <span className="muted small">{count}</span>
        <span className="head-actions">
          {aside}
          <SelectButton />
          <DisplayButton view={view} usual={usual} groups={groups} canShowDone={canShowDone} />
          {menu}
        </span>
      </header>
      {below}
      {board ? (
        <div className="board" data-sideways>
          {parts}
          {after && <div className="column after">{after}</div>}
        </div>
      ) : (
        <>
          {parts}
          {after}
        </>
      )}
      {empty && <EmptyState {...empty} />}
    </div>
  )
}

function Part({ view, block: b, options, nested }: { view: string; block: Block; options: ViewOptions; nested?: boolean }) {
  const { data, updateTask } = useTasks()
  const { folded, fold } = useAllFolded()
  const me = `${view}/${b.key}`
  const board = options.layout === 'board'
  const title = b.title || (board ? (b.column ?? '') : '')
  const closed = !board && !!title && folded(me)
  const compare = comparer(options, data)
  // In groups and sorted lists, dragging only moves a task to another group.
  const movable = nested && !compare && options.group === 'none'
  const open = b.tasks.filter((t) => !t.completed_at).length
  const inside = (
    <>
      {title && (
        <header className="section-head">
          {!board && (
            <button type="button" className={`collapse ${closed ? 'closed' : ''}`} onClick={() => fold(me)} aria-label={`${closed ? 'Show' : 'Hide'} ${title}`}>
              ▾
            </button>
          )}
          <h2>{title}</h2>
          {open > 0 && <span className="muted small">{open}</span>}
          {b.actions}
        </header>
      )}
      {!closed && (
        <>
          {nested && !board ? (
            <div role="list">
              <TaskTree tasks={b.tasks} compare={compare} done={options.done} reorderable={movable} />
            </div>
          ) : (
            <FlatList tasks={[...b.tasks].sort((a, c) => +!!a.completed_at - +!!c.completed_at || (compare ?? (nested ? bySort : byDue))(a, c))} showProject={!nested} reorder={movable} />
          )}
          {b.add && <AddTaskLine defaults={b.add} />}
        </>
      )}
    </>
  )
  const className = `task-group ${board ? 'column' : ''}`
  if (!b.drop)
    return (
      <section className={className} aria-label={title || undefined}>
        {inside}
      </section>
    )
  return (
    <DropZone
      className={className}
      label={title || undefined}
      onDropTask={(id) => {
        const t = data.tasks.find((x) => x.id === id)
        const change = t && b.drop!(t)
        if (change && Object.entries(change).some(([k, v]) => t[k as keyof typeof t] !== v)) updateTask(id, change)
      }}
    >
      {inside}
    </DropZone>
  )
}

/** Board or list, grouping, sorting. Each of you has your own choices for every list. */
function DisplayButton({ view, usual, groups, canShowDone }: { view: string; usual: string; groups?: GroupBy[]; canShowDone?: boolean }) {
  const { data, viewOf, setView } = useTasks()
  const o = viewOf(view)
  const changed = Object.keys(data.views[view] ?? {}).length > 0
  return (
    <Popover
      title="Display"
      align="right"
      className={`icon-btn ${changed ? 'on' : ''}`}
      button={
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
          <path d="M1.5 4.5h6M11.5 4.5h3M1.5 11.5h3M8.5 11.5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="9.5" cy="4.5" r="1.9" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="6.5" cy="11.5" r="1.9" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      }
    >
      {() => (
        <div className="display">
          <div className="seg" role="group" aria-label="Layout">
            {(['list', 'board'] as const).map((layout) => (
              <button type="button" key={layout} className={o.layout === layout ? 'on' : ''} aria-pressed={o.layout === layout} onClick={() => setView(view, { layout })}>
                {layout === 'list' ? 'List' : 'Board'}
              </button>
            ))}
          </div>
          {groups && (
            <label className="stacked-field">
              Group by
              <select value={o.group} onChange={(e) => setView(view, { group: e.target.value as GroupBy })}>
                {(['none', ...groups] as GroupBy[]).map((g) => (
                  <option key={g} value={g}>
                    {GROUPS[g]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="stacked-field">
            Sort by
            <select value={o.sort} onChange={(e) => setView(view, { sort: e.target.value as SortBy, desc: USUAL.desc })}>
              {(Object.keys(SORTS) as SortBy[]).map((s) => (
                <option key={s} value={s}>
                  {SORTS[s] || usual}
                </option>
              ))}
            </select>
          </label>
          {o.sort !== 'usual' && (
            <label className="stacked-field">
              Order
              <select value={o.desc ? 'last' : 'first'} onChange={(e) => setView(view, { desc: e.target.value === 'last' })}>
                <option value="first">First to last</option>
                <option value="last">Last to first</option>
              </select>
            </label>
          )}
          {canShowDone && (
            <label className="menu-check">
              <input type="checkbox" checked={o.done} onChange={(e) => setView(view, { done: e.target.checked })} /> Show completed
            </label>
          )}
          {changed && (
            <button type="button" className="link small" onClick={() => setView(view, null)}>
              Back to normal
            </button>
          )}
        </div>
      )}
    </Popover>
  )
}

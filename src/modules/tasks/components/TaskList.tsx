import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Popover } from '../../../core/Popover'
import type { Task } from '../lib/model'
import { bySort, descendants, useTasks } from '../lib/store'
import { CheckCircle, DueChip, DuePanel, Dot, Flag, Initials, CalendarIcon } from './bits'
import { draggingId, hasMouse, setDragging, useDropTarget, useTouchDrag, type DropTarget } from '../../../core/drag'
import { Rich } from './Rich'
import { TaskMenu } from './TaskMenu'

/** The tasks on the page, top to bottom, as they show. */
export const rowsOnPage = () => [...document.querySelectorAll<HTMLElement>('.tasks-page .task-row[data-task]')]
/** Where Shift + click counts from. */
let lastPicked: string | null = null

export function TaskRow({
  task,
  depth = 0,
  showProject,
  collapsed,
  onToggleCollapse,
  childStats,
  reorder,
  draggable,
}: {
  task: Task
  depth?: number
  showProject?: boolean
  collapsed?: boolean
  onToggleCollapse?: () => void
  childStats?: { open: number; total: number }
  /** Siblings in display order: enables drag to reorder within/into this list. */
  reorder?: Task[]
  /** Draggable onto drop zones (e.g. days) even without reordering. */
  draggable?: boolean
}) {
  const { data, completeTask, completeForever, uncompleteTask, updateTask, openTask, selected, select } = useTasks()
  const [drop, setDrop] = useState<'above' | 'below' | null>(null)
  const project = task.project_id ? data.projects.find((p) => p.id === task.project_id) : null
  const section = task.section_id ? data.sections.find((s) => s.id === task.section_id) : null
  const labels = task.labels.map((id) => data.labels.find((l) => l.id === id)).filter(Boolean)
  const comments = data.comments.filter((c) => c.task_id === task.id).length
  const picked = !!selected?.has(task.id)

  /** Click opens a task. While selecting (or with Ctrl or ⌘) it picks it, and Shift picks everything in between. */
  const onClick = (e: MouseEvent) => {
    if (!selected && !e.ctrlKey && !e.metaKey && !e.shiftKey) return openTask(task.id)
    const next = new Set(selected)
    const all = rowsOnPage().map((r) => r.dataset.task!)
    const from = lastPicked ? all.indexOf(lastPicked) : -1
    if (e.shiftKey && from >= 0) {
      const to = all.indexOf(task.id)
      for (const id of all.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(id)
      window.getSelection()?.removeAllRanges()
    } else if (picked) next.delete(task.id)
    else next.add(task.id)
    lastPicked = task.id
    select(next)
  }

  const ref = useRef<HTMLDivElement>(null)
  const where = useRef(drop)
  const mark = (w: typeof drop) => {
    where.current = w
    setDrop(w)
  }
  // Dropping on the top half of a row puts the task before it, on the bottom half after it.
  const target: DropTarget = {
    hover(y) {
      const id = draggingId()
      if (!reorder || !id || id === task.id || descendants(data.tasks, id).some((t) => t.id === task.id)) return false
      const r = ref.current!.getBoundingClientRect()
      mark(y < r.top + r.height / 2 ? 'above' : 'below')
      return true
    },
    leave: () => mark(null),
    drop(id) {
      const w = where.current
      mark(null)
      if (!reorder || id === task.id || !w) return
      const list = reorder.filter((t) => t.id !== id)
      const i = list.findIndex((t) => t.id === task.id)
      const before = w === 'above' ? list[i - 1] : list[i]
      const after = w === 'above' ? list[i] : list[i + 1]
      const position =
        before && after ? (before.position + after.position) / 2 : before ? before.position + 1 : after ? after.position - 1 : 1
      updateTask(id, { position, project_id: task.project_id, section_id: task.section_id, parent_id: task.parent_id })
    },
  }
  const movable = (!!reorder || !!draggable) && !task.completed_at && !selected
  useDropTarget(ref, target)
  useTouchDrag(ref, task.id, task.content, movable)

  return (
    <div
      ref={ref}
      className={`task-row ${task.completed_at ? 'completed' : ''} ${drop ? `drop-${drop}` : ''} ${picked ? 'picked' : ''}`}
      data-task={task.id}
      tabIndex={-1}
      style={{ paddingLeft: depth * 28 }}
      draggable={movable && hasMouse()}
      onDragStart={(e) => {
        setDragging(task.id)
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', task.content)
      }}
      onDragEnd={() => setDragging(null)}
      onDragOver={(e) => target.hover(e.clientY) && e.preventDefault()}
      onDragLeave={target.leave}
      onDrop={(e) => {
        const id = draggingId()
        if (!id || !where.current) return
        e.preventDefault()
        e.stopPropagation()
        target.drop(id)
      }}
      onClick={onClick}
      role="listitem"
    >
      {picked && <span className="sr-only">Selected</span>}
      <span className="collapse-slot">
        {onToggleCollapse && (
          <button
            type="button"
            className={`collapse ${collapsed ? 'closed' : ''}`}
            aria-label={collapsed ? 'Show sub-tasks' : 'Hide sub-tasks'}
            onClick={(e) => {
              e.stopPropagation()
              onToggleCollapse()
            }}
          >
            ▾
          </button>
        )}
      </span>
      <CheckCircle task={task} onToggle={(forever) => (task.completed_at ? uncompleteTask(task.id) : forever ? completeForever(task.id) : completeTask(task.id))} />
      <div className="task-main">
        <div className="task-content">
          <Rich>{task.content}</Rich>
        </div>
        {task.description && (
          <div className="task-desc">
            <Rich>{task.description.split('\n')[0]}</Rich>
          </div>
        )}
        <div className="task-meta">
          {childStats && childStats.total > 0 && (
            <span className="meta-item" title="Sub-tasks done">
              ☑ {childStats.total - childStats.open}/{childStats.total}
            </span>
          )}
          <DueChip task={task} />
          {comments > 0 && (
            <span className="meta-item" title="Comments">
              💬 {comments}
            </span>
          )}
          {labels.map((l) => (
            <span key={l!.id} className="label-chip" style={{ color: `var(--label-${l!.color}, inherit)` }}>
              @{l!.name}
            </span>
          ))}
          {task.assignee && <Initials email={task.assignee} />}
          {showProject && (
            <span className="meta-project">
              {project ? (
                <>
                  {project.name}
                  {section ? ` / ${section.name}` : ''} <Dot color={project.color} />
                </>
              ) : (
                <>Inbox{section ? ` / ${section.name}` : ''}</>
              )}
            </span>
          )}
        </div>
      </div>
      {!task.completed_at && (
        <div className="task-actions" onClick={(e) => e.stopPropagation()}>
          <Popover button={<CalendarIcon />} className="icon-btn" title="Set date" align="right">
            {(close) => (
              <DuePanel
                value={task}
                onChange={(v) => updateTask(task.id, { ...v, recurrence: v.recurrence })}
                close={close}
              />
            )}
          </Popover>
          {task.priority !== 4 && (
            <span className="flag-mark" title={`Priority ${task.priority}`}>
              <Flag p={task.priority} />
            </span>
          )}
          <span className="only-mouse">
            <Popover button="⋯" className="icon-btn" title={`Options for ${task.content}`} align="right">
              {(close) => <TaskMenu task={task} close={close} />}
            </Popover>
          </span>
        </div>
      )}
    </div>
  )
}

/** Tasks under a parent (or top-level in a project/section), with their sub-tasks nested. */
export function TaskTree({
  tasks,
  depth = 0,
  showProject,
  reorderable = true,
}: {
  tasks: Task[]
  depth?: number
  showProject?: boolean
  reorderable?: boolean
}) {
  const { data } = useTasks()
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const sorted = [...tasks].sort(bySort)
  return (
    <>
      {sorted.map((t) => {
        const kids = data.tasks.filter((c) => c.parent_id === t.id)
        const open = kids.filter((c) => !c.completed_at)
        const isCollapsed = collapsed.has(t.id)
        return (
          <div key={t.id} className="tree-node">
            <TaskRow
              task={t}
              depth={depth}
              showProject={showProject}
              reorder={reorderable ? sorted : undefined}
              collapsed={isCollapsed}
              onToggleCollapse={
                open.length
                  ? () =>
                      setCollapsed((s) => {
                        const n = new Set(s)
                        if (n.has(t.id)) n.delete(t.id)
                        else n.add(t.id)
                        return n
                      })
                  : undefined
              }
              childStats={kids.length ? { open: open.length, total: kids.length } : undefined}
            />
            {!isCollapsed && open.length > 0 && <TaskTree tasks={open} depth={depth + 1} showProject={false} reorderable={reorderable} />}
          </div>
        )
      })}
    </>
  )
}

/** A drop area that moves a dragged task to the end of a section/project. */
export function DropZone({
  className,
  children,
  onDropTask,
}: {
  className?: string
  children: ReactNode
  onDropTask: (id: string) => void
}) {
  const [over, setOver] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const target: DropTarget = {
    hover() {
      if (!draggingId()) return false
      setOver(true)
      return true
    },
    leave: () => setOver(false),
    drop(id) {
      setOver(false)
      onDropTask(id)
      setDragging(null)
    },
  }
  useDropTarget(ref, target)
  return (
    <div
      ref={ref}
      className={`${className ?? ''} ${over ? 'drop-into' : ''}`}
      onDragOver={(e) => {
        // A row under the pointer goes first; this is for the space around the rows.
        if (e.defaultPrevented) setOver(false)
        else if (target.hover(e.clientY)) e.preventDefault()
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
      }}
      onDrop={(e) => {
        const id = draggingId()
        if (!id) return
        e.preventDefault()
        target.drop(id)
      }}
    >
      {children}
    </div>
  )
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty">
      <div className="empty-title">{title}</div>
      {hint && <div className="muted small">{hint}</div>}
    </div>
  )
}

import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Popover } from '../../../core/Popover'
import { useSwipe } from '../../../core/swipe'
import { useSortable } from '../../../core/useSortable'
import { bySort } from '../lib/arrange'
import type { Task } from '../lib/model'
import { reminderWords, stillOn } from '../lib/reminders'
import { descendants, useTasks } from '../lib/store'
import { BellIcon, CheckCircle, DeadlineChip, DueChip, DuePanel, Dot, Flag, Initials, CalendarIcon } from './bits'
import { draggingId, setDragging, useDropTarget, type DropTarget } from '../../../core/drag'
import { Rich } from '../../../core/Rich'
import { TaskMenu } from './TaskMenu'

/** The tasks on the page, top to bottom, as they show. */
export const rowsOnPage = () => [...document.querySelectorAll<HTMLElement>('.tasks-page .task-row[data-task]')]
/** Where Shift + click counts from. */
let lastPicked: string | null = null

export function TaskRow({
  task,
  depth = 0,
  showProject,
  showParent,
  collapsed,
  onToggleCollapse,
  childStats,
  reorder,
  draggable,
}: {
  task: Task
  depth?: number
  showProject?: boolean
  /** Say which task it's a part of: that one isn't above it here. */
  showParent?: boolean
  collapsed?: boolean
  onToggleCollapse?: () => void
  childStats?: { open: number; total: number }
  /** Siblings in display order: enables drag to reorder within/into this list. */
  reorder?: Task[]
  /** Draggable onto drop zones (e.g. days) even without reordering. */
  draggable?: boolean
}) {
  const { data, today, completeTask, completeForever, uncompleteTask, updateTask, openTask, selected, select } = useTasks()
  const project = task.project_id ? data.projects.find((p) => p.id === task.project_id) : null
  const section = task.section_id ? data.sections.find((s) => s.id === task.section_id) : null
  const parent = showParent && task.parent_id ? data.tasks.find((t) => t.id === task.parent_id) : null
  const labels = task.labels.map((id) => data.labels.find((l) => l.id === id)).filter(Boolean)
  const comments = data.comments.filter((c) => c.task_id === task.id).length
  const reminders = data.reminders.filter((r) => r.task_id === task.id && stillOn(r, today))
  const picked = !!selected?.has(task.id)
  const dateRef = useRef<HTMLSpanElement>(null)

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

  const { ref, mark, props } = useSortable<HTMLDivElement>({
    id: task.id,
    label: task.content,
    list: reorder,
    can: (held) => !descendants(data.tasks, held).some((t) => t.id === task.id),
    move: (id, position) => updateTask(id, { position, project_id: task.project_id, section_id: task.section_id, parent_id: task.parent_id }),
    enabled: (!!reorder || !!draggable) && !task.completed_at && !selected,
  })
  useSwipe(ref, !task.completed_at && !selected, {
    right: () => completeTask(task.id),
    left: () => dateRef.current?.querySelector('button')?.click(),
  })

  return (
    <div
      ref={ref}
      className={`task-row ${task.completed_at ? 'completed' : ''} ${mark ? `drop-${mark}` : ''} ${picked ? 'picked' : ''}`}
      data-task={task.id}
      tabIndex={-1}
      style={{ ['--depth' as string]: depth }}
      {...props}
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
          {parent && (
            <span className="meta-parent" title={`Sub-task of ${parent.content}`}>
              ↳ {parent.content}
            </span>
          )}
          {childStats && childStats.total > 0 && (
            <span className="meta-item" title="Sub-tasks done">
              ☑ {childStats.total - childStats.open}/{childStats.total}
            </span>
          )}
          <DueChip task={task} />
          <DeadlineChip task={task} />
          {reminders.length > 0 && !task.completed_at && (
            <span className="meta-item" title={`Reminder: ${reminders.map((r) => reminderWords(r, today)).join(', ')}`}>
              <BellIcon />
              <span className="sr-only">Reminder</span>
            </span>
          )}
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
          <span ref={dateRef}>
            <Popover button={<CalendarIcon />} className="icon-btn" title="Set date" align="right">
              {(close) => <DuePanel value={task} onChange={(v) => updateTask(task.id, v)} close={close} />}
            </Popover>
          </span>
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

/** Tasks in the order you put them (or in the order of `compare`), with their sub-tasks nested under them. */
export function TaskTree({
  tasks,
  depth = 0,
  compare = null,
  done,
  reorderable = !compare,
}: {
  tasks: Task[]
  depth?: number
  compare?: ((a: Task, b: Task) => number) | null
  /** Also show sub-tasks that are done. */
  done?: boolean
  reorderable?: boolean
}) {
  const { data } = useTasks()
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const sorted = [...tasks].sort((a, b) => +!!a.completed_at - +!!b.completed_at || (compare ?? bySort)(a, b))
  const siblings = sorted.filter((t) => !t.completed_at)
  return (
    <>
      {sorted.map((t) => {
        const kids = data.tasks.filter((c) => c.parent_id === t.id)
        const open = kids.filter((c) => !c.completed_at)
        const shown = done ? kids : open
        const isCollapsed = collapsed.has(t.id)
        return (
          <div key={t.id} className="tree-node">
            <TaskRow
              task={t}
              depth={depth}
              reorder={reorderable ? siblings : undefined}
              draggable
              collapsed={isCollapsed}
              onToggleCollapse={
                shown.length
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
            {!isCollapsed && shown.length > 0 && <TaskTree tasks={shown} depth={depth + 1} compare={compare} done={done} reorderable={reorderable} />}
          </div>
        )
      })}
    </>
  )
}

/** Tasks one after another, each with its project. */
export function FlatList({ tasks, showProject = true, reorder }: { tasks: Task[]; showProject?: boolean; reorder?: boolean }) {
  const { data } = useTasks()
  const siblings = tasks.filter((t) => !t.completed_at)
  return (
    <div role="list">
      {tasks.map((t) => {
        const kids = data.tasks.filter((c) => c.parent_id === t.id)
        return (
          <TaskRow
            key={t.id}
            task={t}
            showProject={showProject}
            showParent
            draggable
            reorder={reorder ? siblings : undefined}
            childStats={kids.length ? { open: kids.filter((k) => !k.completed_at).length, total: kids.length } : undefined}
          />
        )
      })}
    </div>
  )
}

/** A drop area that moves a dragged task to the end of a section/project. */
export function DropZone({
  className,
  label,
  children,
  onDropTask,
}: {
  className?: string
  /** What this part of the page is called. */
  label?: string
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
      role={label ? 'region' : undefined}
      aria-label={label}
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

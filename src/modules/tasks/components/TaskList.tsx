import { useState, type DragEvent, type ReactNode } from 'react'
import type { Task } from '../lib/model'
import { bySort, descendants, useTasks } from '../lib/store'
import { CheckCircle, DueChip, DuePanel, Dot, Flag, Initials, Popover, CalendarIcon } from './bits'

/** The task being dragged (one drag at a time). */
let dragging: string | null = null
export const draggingId = () => dragging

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
  const { data, completeTask, uncompleteTask, updateTask, openTask } = useTasks()
  const [drop, setDrop] = useState<'above' | 'below' | null>(null)
  const project = task.project_id ? data.projects.find((p) => p.id === task.project_id) : null
  const section = task.section_id ? data.sections.find((s) => s.id === task.section_id) : null
  const labels = task.labels.map((id) => data.labels.find((l) => l.id === id)).filter(Boolean)

  const onDragOver = (e: DragEvent) => {
    if (!reorder || !dragging || dragging === task.id) return
    if (descendants(data.tasks, dragging).some((t) => t.id === task.id)) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    setDrop(e.clientY < r.top + r.height / 2 ? 'above' : 'below')
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const id = dragging
    const where = drop
    setDrop(null)
    if (!reorder || !id || id === task.id || !where) return
    const list = reorder.filter((t) => t.id !== id)
    const i = list.findIndex((t) => t.id === task.id)
    const before = where === 'above' ? list[i - 1] : list[i]
    const after = where === 'above' ? list[i] : list[i + 1]
    const position =
      before && after ? (before.position + after.position) / 2 : before ? before.position + 1 : after ? after.position - 1 : 1
    updateTask(id, { position, project_id: task.project_id, section_id: task.section_id, parent_id: task.parent_id })
  }

  return (
    <div
      className={`task-row ${task.completed_at ? 'completed' : ''} ${drop ? `drop-${drop}` : ''}`}
      style={{ paddingLeft: depth * 28 }}
      draggable={(!!reorder || !!draggable) && !task.completed_at}
      onDragStart={(e) => {
        dragging = task.id
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', task.content)
      }}
      onDragEnd={() => {
        dragging = null
      }}
      onDragOver={onDragOver}
      onDragLeave={() => setDrop(null)}
      onDrop={onDrop}
      onClick={() => openTask(task.id)}
      role="listitem"
    >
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
      <CheckCircle task={task} onToggle={() => (task.completed_at ? uncompleteTask(task.id) : completeTask(task.id))} />
      <div className="task-main">
        <div className="task-content">{task.content}</div>
        {task.description && <div className="task-desc">{task.description.split('\n')[0]}</div>}
        <div className="task-meta">
          {childStats && childStats.total > 0 && (
            <span className="meta-item" title="Sub-tasks done">
              ☑ {childStats.total - childStats.open}/{childStats.total}
            </span>
          )}
          <DueChip task={task} />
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
  return (
    <div
      className={`${className ?? ''} ${over ? 'drop-into' : ''}`}
      onDragOver={(e) => {
        if (!dragging) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
      }}
      onDrop={(e) => {
        setOver(false)
        if (!dragging) return
        e.preventDefault()
        onDropTask(dragging)
        dragging = null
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

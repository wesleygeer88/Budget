import { useToast } from '../../../core/feedback'
import type { Priority, Task } from '../lib/model'
import { below, nextPosition, siblings, useTasks } from '../lib/store'
import { Flag } from './bits'

/** What the ⋯ button of a task offers, on its row and in its window. */
export function TaskMenu({ task, close }: { task: Task; close: () => void }) {
  const { data, open, updateTask, updateTasks, duplicateTasks, deleteTasks, completeForever } = useTasks()
  const toast = useToast()
  const does = (run: () => void) => () => {
    close()
    run()
  }
  const parent = task.parent_id && data.tasks.find((t) => t.id === task.parent_id)
  const above = siblings(open, task)
    .filter((t) => t.position < task.position)
    .sort((a, b) => b.position - a.position)[0]
  return (
    <div className="menu">
      <div className="flag-row" role="group" aria-label="Priority">
        {([1, 2, 3, 4] as Priority[]).map((p) => (
          <button type="button" key={p} className={p === task.priority ? 'on' : ''} title={`Priority ${p}`} aria-label={`Priority ${p}`} onClick={does(() => updateTask(task.id, { priority: p }))}>
            <Flag p={p} />
          </button>
        ))}
      </div>
      {above && !task.completed_at && (
        <button
          type="button"
          onClick={does(() =>
            updateTasks([task.id], () => ({ parent_id: above.id, position: nextPosition(open.filter((t) => t.parent_id === above.id)) }), `Now a sub-task of “${above.content}”`),
          )}
        >
          Make it a sub-task of “{above.content}”
        </button>
      )}
      {parent && !task.completed_at && (
        <button type="button" onClick={does(() => updateTasks([task.id], () => ({ parent_id: parent.parent_id, position: below(open, parent) }), `Moved out of “${parent.content}”`))}>
          Move it out of “{parent.content}”
        </button>
      )}
      <button type="button" onClick={does(() => duplicateTasks([task.id]))}>
        Duplicate
      </button>
      <button
        type="button"
        onClick={does(() =>
          void navigator.clipboard?.writeText(`${location.origin}/tasks/task/${task.id}`).then(
            () => toast('Link copied'),
            () => toast("Couldn't copy the link", { bad: true }),
          ),
        )}
      >
        Copy link to task
      </button>
      {task.recurrence && !task.completed_at && (
        <button type="button" onClick={does(() => completeForever(task.id))}>
          Complete forever
        </button>
      )}
      <button type="button" className="danger" onClick={does(() => deleteTasks([task.id]))}>
        Delete task
      </button>
    </div>
  )
}

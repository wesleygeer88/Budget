import { useEffect, useRef, useState } from 'react'
import { formatDate, formatTime, todayLocal } from '../lib/dates'
import type { Comment } from '../lib/model'
import { useTasks } from '../lib/store'
import { Rich } from '../../../core/Rich'

/** What was typed but not sent yet, per task, so closing the window doesn't lose it. */
const drafts = new Map<string, string>()

/** "Today 4:05 PM", "Dec 3 9:00 AM" */
function when(at: string): string {
  const d = new Date(at)
  return `${formatDate(todayLocal(d), todayLocal())} ${formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)}`
}

export function Comments({ taskId, focus }: { taskId: string; focus?: boolean }) {
  const { data, addComment } = useTasks()
  const [text, setText] = useState(drafts.get(taskId) ?? '')
  const field = useRef<HTMLTextAreaElement>(null)
  const list = data.comments.filter((c) => c.task_id === taskId)
  const type = (t: string) => {
    drafts.set(taskId, t)
    setText(t)
  }
  const send = () => {
    if (!text.trim()) return
    addComment(taskId, text.trim())
    type('')
  }
  useEffect(() => {
    if (focus) field.current?.focus()
  }, [focus])

  return (
    <div className="comments">
      <h3>Comments {list.length > 0 && <span className="muted">{list.length}</span>}</h3>
      {list.map((c) => (
        <CommentRow key={c.id} c={c} />
      ))}
      <div className="comment-new">
        <textarea
          ref={field}
          aria-label="Add a comment"
          placeholder="Add a comment"
          rows={1}
          value={text}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              send()
            }
          }}
        />
        <button type="button" className="small" disabled={!text.trim()} title="Ctrl + Enter" onClick={send}>
          Comment
        </button>
      </div>
    </div>
  )
}

function CommentRow({ c }: { c: Comment }) {
  const { data, updateComment, deleteComment } = useTasks()
  const [typed, setTyped] = useState<string | null>(null)
  const name = c.created_by ? (data.people.find((p) => p.email === c.created_by)?.name ?? c.created_by) : 'Someone'
  const mine = !c.created_by || c.created_by === data.me
  const save = () => {
    if (typed?.trim() && typed.trim() !== c.text) updateComment(c.id, typed.trim())
    setTyped(null)
  }
  return (
    <div className="comment">
      <span className="avatar" aria-hidden>
        {name.slice(0, 1).toUpperCase()}
      </span>
      <div className="comment-body">
        <div className="small">
          <strong>{name}</strong>{' '}
          <span className="muted">
            {when(c.created_at)}
            {c.edited_at ? ' · edited' : ''}
          </span>
          {mine && typed === null && (
            <span className="comment-does">
              <button type="button" className="link" onClick={() => setTyped(c.text)}>
                Edit
              </button>
              <button type="button" className="link" onClick={() => deleteComment(c.id)}>
                Delete
              </button>
            </span>
          )}
        </div>
        {typed === null ? (
          <div className="comment-text">
            <Rich>{c.text}</Rich>
          </div>
        ) : (
          <div className="comment-new">
            <textarea
              autoFocus
              aria-label="Edit comment"
              rows={2}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  setTyped(null)
                }
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
              }}
            />
            <button type="button" className="small" disabled={!typed.trim()} onClick={save}>
              Save
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

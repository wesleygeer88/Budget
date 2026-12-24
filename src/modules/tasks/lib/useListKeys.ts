import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { dialogOpen } from '../../../core/dialogKeys'
import { useOpenSearch } from '../../../core/openSearch'
import { NO_DUE } from '../components/bits'
import { rowsOnPage } from '../components/TaskList'
import type { Priority } from './model'
import { useTasks } from './store'

/** Where G and then another key goes. */
const GO: Record<string, string> = { i: 'inbox', t: 'today', u: 'upcoming', l: 'labels', v: 'labels', p: 'browse', a: 'assigned', c: 'completed' }

/** Keys for the lists of tasks. They act on the picked tasks, or else on the one the arrows are at. (Listed in Help.) */
export function useListKeys() {
  const store = useTasks()
  const navigate = useNavigate()
  const openSearch = useOpenSearch()
  const now = useRef(store)
  now.current = store
  useEffect(() => {
    let wentG = 0
    /** Where the arrows were, for after that row is gone. */
    let at = 0
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || dialogOpen() || el.closest('input, textarea, select, [contenteditable], .popover')) return
      const s = now.current
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const rows = rowsOnPage()
      const row = el.closest<HTMLElement>('.task-row[data-task]')
      const i = row ? rows.indexOf(row) : -1
      if (i >= 0) at = i
      const id = row?.dataset.task
      const ids = s.selected?.size ? [...s.selected] : id ? [id] : []
      const focus = (n: number) => {
        at = Math.max(0, Math.min(n, rows.length - 1))
        rows[at]?.focus({ preventScroll: true })
        rows[at]?.scrollIntoView({ block: 'nearest' })
      }
      /** Change the task (or tasks), then stop selecting. */
      const change = (patch: Parameters<typeof s.updateTasks>[1], said: string) => {
        if (ids.length > 1) s.updateTasks(ids, patch, `${ids.length} tasks ${said}`)
        else s.updateTask(ids[0], patch(s.data.tasks.find((t) => t.id === ids[0])!))
        if (s.selected) s.select(null)
      }
      const press = (what: string) => (((i >= 0 && row!.closest('.task-group')?.querySelector<HTMLElement>(what)) || document.querySelector<HTMLElement>(`.tasks-page ${what}`))?.click(), true)

      const run = (): boolean | void => {
        if (Date.now() - wentG < 1500 && GO[key]) return (wentG = 0), navigate(`/tasks/${GO[key]}`), true
        wentG = key === 'g' ? Date.now() : 0
        if (key === 'ArrowDown' || key === 'j') return rows.length > 0 && (focus(i < 0 && at === 0 ? 0 : i < 0 ? at : i + 1), true)
        if (key === 'ArrowUp' || key === 'k') return rows.length > 0 && (focus(i < 0 ? at : i - 1), true)
        if (key === 'f') return openSearch(), true
        if (key === '?') return navigate('/help/tasks#keys'), true
        if (key === 'a') return press('.add-line')
        if (key === 's') return press('.add-section')
        if (key === 'x' && id) return s.select(new Set(s.selected?.has(id) ? [...s.selected].filter((x) => x !== id) : [...(s.selected ?? []), id])), true
        if (!ids.length) return
        if (key === 'Enter' && id && !el.closest('button, a')) return s.openTask(id), true
        if (key === 'c' && id) return s.openTask(id, { comment: true }), true
        if (key === 'e' || (e.shiftKey && (key === 'Delete' || key === 'Backspace'))) {
          const next = rows.slice(i + 1).find((r) => !ids.includes(r.dataset.task!)) ?? rows.slice(0, Math.max(i, 0)).reverse().find((r) => !ids.includes(r.dataset.task!))
          if (key === 'e') s.completeTasks(ids)
          else s.deleteTasks(ids)
          s.select(null)
          next?.focus()
          return true
        }
        if (key === 't' && e.shiftKey) return change(() => NO_DUE, 'without a date now'), true
        if (key === 't') return (s.selected?.size ? document.querySelector<HTMLElement>('.select-bar .chip-btn') : row?.querySelector<HTMLElement>('.task-actions .icon-btn'))?.click(), true
        if (/^[1-4]$/.test(key)) return change(() => ({ priority: Number(key) as Priority }), `set to priority ${key}`), true
      }
      if (run()) e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navigate, openSearch])
}

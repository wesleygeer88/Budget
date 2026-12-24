import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useSuggestions, type Suggestion } from '../../../core/suggest'
import { fillIn, fitting, oneWord, typingAt } from '../lib/complete'
import { describeRecurrence, formatDate, formatDue } from '../lib/dates'
import type { Person, Project, Section } from '../lib/model'
import { matchByName, normalizeName, parseQuickAdd, type QuickParse } from '../lib/quickAdd'
import { parseReminder, reminderWords, type When } from '../lib/reminders'
import { useTasks } from '../lib/store'
import { BellIcon, CalendarIcon, DeadlineIcon, Dot, Flag, Initials } from './bits'

/** What a typed name says, with the project, section and person its words name. */
export type Line = Omit<QuickParse, 'project' | 'section' | 'assignee'> & {
  project?: Project
  section?: Section
  /** A section that doesn't exist yet. */
  newSection?: string
  person?: Person
}

const NOTHING: { items: Suggestion[]; first: boolean } = { items: [], first: false }

/** The reminders typed with "!", for the day the task is on. */
export const remindersIn = (line: Line, day: string | null): When[] => line.reminders.flatMap((r) => parseReminder(r, day) ?? [])

/**
 * A name in which "tomorrow 5pm #Home @errand p1" mean something, and ways to finish the word being typed. Spread `field`
 * on the input and put `list` after it, inside a `suggest-box`. `inside` is the project when the line doesn't name one.
 */
export function useLine(o: { text: string; setText: (text: string) => void; input: RefObject<HTMLInputElement | HTMLTextAreaElement | null>; inside: string | null; was?: string; noDate: boolean }) {
  const { text, setText, input, inside, was, noDate } = o
  const { data, projects, today, addProject } = useTasks()
  const [cursor, setCursor] = useState(0)
  /** Which one was picked for a word like "#Home", for when two have the same name. */
  const [chosen, setChosen] = useState<Record<string, string>>({})
  /** Where the cursor goes after filling in a word. */
  const goTo = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (goTo.current !== null) input.current?.setSelectionRange(goTo.current, goTo.current)
    goTo.current = null
  }, [input, text])

  const read = (text: string, noDate = false): Line => {
    const named = <T extends { name: string }>(items: T[], sign: string, name: string | undefined, idOf: (x: T) => string) =>
      items.find((x) => idOf(x) === chosen[sign + name]) ?? matchByName(items, name)
    const project = (name?: string) => named(projects.map((p) => p.project), '#', name, (p) => p.id)
    const person = (name?: string) => named(data.people, '+', name, (p) => p.email)
    const q = parseQuickAdd(text, today, { noDate, was, knows: (sign, name) => !!(sign === '#' ? project(name) : person(name)) })
    const at = project(q.project)
    const section = named(data.sections.filter((s) => s.project_id === (at ? at.id : inside)), '/', q.section, (s) => s.id)
    return { ...q, project: at, section, newSection: section ? undefined : q.section, person: person(q.assignee) }
  }
  const line = useMemo(() => read(text, noDate), [text, noDate, was, today, inside, chosen, projects, data.people, data.sections])

  const at = typingAt(text, cursor)
  /** What can finish the word being typed. When nothing does: making a new one with that name. */
  const offers = <T extends { name: string }>(items: T[], show: (x: T) => { id: string; label: ReactNode; hint?: ReactNode }, make?: { label: string; run?: (name: string) => string }) => {
    const fill = (name: string, id?: string) => {
      const next = fillIn(text, at!, name)
      if (id) setChosen({ ...chosen, [at!.sign + oneWord(name)]: id })
      goTo.current = next.cursor
      setCursor(next.cursor)
      setText(next.text)
    }
    const { typed } = at!
    const fit = fitting(items, typed)
    const exact = fit.some((x) => normalizeName(x.name) === normalizeName(typed))
    // Nothing left to finish.
    if (exact && fit.length === 1) return NOTHING
    const list = fit.slice(0, 20).map((x): Suggestion => {
      const { id, label, hint } = show(x)
      return { key: id, label, hint, pick: () => fill(x.name, id) }
    })
    if (make && typed && !fit.length) list.push({ key: 'new', label: `${make.label} “${typed}”`, pick: () => fill(typed, make.run?.(typed)) })
    return { items: list, first: !!typed && !exact && fit.length > 0 }
  }
  const offered = () => {
    switch (at?.sign) {
      case '#': {
        const inner = (p: Project) => data.projects.find((x) => x.id === p.parent_id)?.name
        const all = projects.map((p) => p.project)
        return offers(all, (p) => ({ id: p.id, label: <><Dot color={p.color} /> {p.name}</>, hint: inner(p) }), { label: 'Create project', run: (name) => addProject({ name }).id })
      }
      case '/': {
        const here = line.project ? line.project.id : inside
        return offers(data.sections.filter((s) => s.project_id === here), (s) => ({ id: s.id, label: s.name }), { label: 'New section' })
      }
      case '@':
        return offers(data.labels, (l) => ({ id: l.id, label: `@${l.name}` }), { label: 'New label' })
      case '+':
        return offers(data.people, (p) => ({ id: p.email, label: p.name }))
      default:
        return NOTHING
    }
  }
  const { items, first } = offered()
  const { onKey, field, list } = useSuggestions(items, first)

  return {
    line,
    /** Reads another line the same way. */
    read,
    /** Lets the list use a key first. */
    onKey,
    list,
    field: { ...field, onSelect: () => setCursor(input.current?.selectionStart ?? 0) },
  }
}

/** What a typed name is taken to mean. `day` is the day the task ends up on; `all` also shows what no button shows. */
export function Detected({ text, line, day, time, onNotDate, all }: { text: string; line: Line; day: string | null; time: string | null; onNotDate?: () => void; all?: boolean }) {
  const { today } = useTasks()
  const found = onNotDate && line.due
  const reminders = remindersIn(line, day)
  const { project, section, newSection, person, priority } = all ? line : ({} as Partial<Line>)
  const labels = all ? line.labels : []
  if (!found && !line.deadline && !reminders.length && !line.unknown.length && !project && !section && !newSection && !person && !priority && !labels.length) return null
  return (
    // Pressing something here doesn't take the cursor out of the name.
    <div className="te-detected" onMouseDown={(e) => e.preventDefault()}>
      {found && (
        <span className="detected">
          <CalendarIcon /> “{text.slice(found.start, found.end)}” → {formatDue(found.due.date, found.due.time, today).label}
          {found.due.recurrence && ` · ${describeRecurrence(found.due.recurrence)}`}
          <button type="button" className="link" onClick={onNotDate} title="Keep these words in the name">
            Not a date
          </button>
        </span>
      )}
      {line.deadline && (
        <span className="detected">
          <DeadlineIcon /> Deadline → {formatDate(line.deadline, today)}
        </span>
      )}
      {reminders.map((r, i) => (
        <span key={i} className={`detected ${r.at || time ? '' : 'warn'}`}>
          <BellIcon /> Reminder → {reminderWords(r, today)}
          {!r.at && !time && ', once the task has a time'}
        </span>
      ))}
      {project && (
        <span className="detected">
          <Dot color={project.color} /> {project.name}
        </span>
      )}
      {(section || newSection) && (
        <span className="detected">
          {section ? 'Section' : 'New section'} → {section?.name ?? newSection}
        </span>
      )}
      {labels.map((l) => (
        <span key={l} className="detected">
          @{l}
        </span>
      ))}
      {priority && (
        <span className="detected">
          <Flag p={priority} /> Priority {priority}
        </span>
      )}
      {person && (
        <span className="detected">
          <Initials email={person.email} /> {person.name}
        </span>
      )}
      {line.unknown.map((word) => (
        <span key={word} className="detected warn">
          No {word[0] === '#' ? 'project' : 'person'} “{word.slice(1)}”, so it stays in the name
        </span>
      ))}
    </div>
  )
}

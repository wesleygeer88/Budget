import { describe, expect, it } from 'vitest'
import { parseFilter, renameInFilter } from './filter'
import type { Project, Task, TasksData } from './model'
import { archivedIds, projectTree } from './projects'

const TODAY = '2027-03-10' // a Wednesday
const project = (id: string, name: string, more: Partial<Project> = {}): Project => ({ id, name, color: 'blue', position: 1, parent_id: null, favorite: false, archived: false, ...more })
const task = (content: string, more: Partial<Task> = {}): Task => ({
  id: content, content, description: '', project_id: null, section_id: null, parent_id: null, position: 1, priority: 4, due_date: null, due_time: null,
  due_string: null, recurrence: null, deadline: null, labels: [], assignee: null, completed_at: null, created_by: 'will@example.com', updated_by: null,
  created_at: '2027-03-01T15:00:00.000Z', updated_at: '2027-03-01T15:00:00.000Z', ...more,
})
const data: TasksData = {
  version: 1,
  me: 'will@example.com',
  projects: [project('h', 'Home'), project('hg', 'Garden', { parent_id: 'h' }), project('hb', 'Home & Bills')],
  sections: [{ id: 's', project_id: 'h', name: 'This week', position: 1 }],
  labels: [
    { id: 'e', name: 'errand', color: 'gray', position: 1, favorite: false },
    { id: 'w', name: 'waiting', color: 'gray', position: 2, favorite: false },
  ],
  filters: [],
  tasks: [
    task('late', { due_date: '2027-03-08', deadline: '2027-03-12', priority: 1, project_id: 'h', section_id: 's' }),
    task('now', { due_date: TODAY, due_time: '17:00', priority: 1, labels: ['e'] }),
    task('calm', { due_date: TODAY, assignee: 'ann@example.com' }),
    task('soon', { due_date: '2027-03-16', project_id: 'hg', recurrence: { freq: 'week', interval: 1 } as Task['recurrence'] }),
    task('far', { due_date: '2027-05-01', project_id: 'hb', created_at: '2027-03-10T18:00:00.000Z' }),
    task('someday', { priority: 2, labels: ['e', 'w'], created_by: 'ann@example.com', assignee: 'will@example.com', parent_id: 'calm', description: 'ask Kim' }),
  ],
  completions: [],
  comments: [{ id: 'c', task_id: 'far', text: 'Kim knows', created_by: null, created_at: '', edited_at: null }],
  people: [
    { email: 'will@example.com', name: 'Will' },
    { email: 'ann@example.com', name: 'Ann Lee' },
  ],
  views: {},
  settings: { daily_goal: 5, weekly_goal: 25, days_off: 65, remind_before: 0 },
  reminders: [],
  deletions: [],
}
const lists = (q: string) => {
  const f = parseFilter(q, data, TODAY)
  if (typeof f === 'string') throw new Error(f)
  return f
}
const shows = (q: string) => lists(q).map((l) => data.tasks.filter(l.match).map((t) => t.id).join(' '))

describe('filters', () => {
  it.each([
    ['today', 'now calm'],
    ['overdue', 'late'],
    ['(overdue | today) & p1', 'late now'],
    ['overdue | today & p1', 'late now'],
    ['today & !p1', 'calm'],
    ['no date', 'someday'],
    ['!no date & no time', 'late calm soon far'],
    ['next 7 days', 'now calm soon'],
    ['7 days', 'now calm soon'],
    ['next 6 days', 'now calm'],
    ['mar 16', 'soon'],
    ['due before: mar 10', 'late'],
    ['date after: today', 'soon far'],
    ['date after: +10 days', 'far'],
    ['due before: -1 day', 'late'],
    ['yesterday | tomorrow', ''],
    ['created: today', 'far'],
    ['created before: -5 days', 'late now calm soon someday'],
    ['deadline: friday', 'late'],
    ['deadline before: +3 days', 'late'],
    ['no deadline & p1', 'now'],
    ['#Home', 'late'],
    ['##Home', 'late soon'],
    ['#Inbox', 'now calm someday'],
    ['#home & bills', 'far'],
    ['#Ho*', 'late far'],
    ['/this week', 'late'],
    ['!/*', 'now calm soon far someday'],
    ['@errand', 'now someday'],
    ['@errand & !@waiting', 'now'],
    ['@*', 'now someday'],
    ['no labels', 'late calm soon far'],
    ['assigned to: me', 'someday'],
    ['assigned to: others', 'calm'],
    ['assigned to: Ann', 'calm'],
    ['!assigned', 'late now soon far'],
    ['added by: ann', 'someday'],
    ['recurring', 'soon'],
    ['subtask', 'someday'],
    ['search: kim', 'far someday'],
    ['P2 | p1', 'late now someday'],
    ['view all', 'late now calm soon far someday'],
  ])('%s', (q, expected) => expect(shows(q)).toEqual([expected]))

  it('shows a list for each part between commas', () => {
    expect(shows('overdue, today & p1, no date')).toEqual(['late', 'now', 'someday'])
    expect(lists('overdue, !( today & p1 )').map((l) => l.title)).toEqual(['overdue', '!(today & p1)'])
  })

  it('says what is wrong', () => {
    const wrong = (q: string) => parseFilter(q, data, TODAY)
    expect(wrong('')).toMatch(/^Type what/)
    expect(wrong('today & sometime')).toMatch(/“sometime”/)
    expect(wrong('#Hoem')).toBe('There\'s no project called “Hoem”')
    expect(wrong('today & @erand')).toBe('There\'s no label called “erand”')
    expect(wrong('assigned to: Bob')).toBe('There\'s nobody called “Bob”')
    expect(wrong('(today | p1')).toMatch(/closes/)
    expect(wrong('today)')).toMatch(/too many/)
    expect(wrong('today &')).toMatch(/missing/)
    expect(wrong('today (p1)')).toMatch(/Put & or \|/)
    expect(wrong('every monday')).toMatch(/every monday/)
  })

  it('knows what a task added there needs', () => {
    expect(lists('p1 & @errand & #Home')[0].defaults).toEqual({ priority: 1, labels: ['e'], project_id: 'h' })
    expect(lists('today & assigned to: Ann')[0].defaults).toMatchObject({ due_date: TODAY, assignee: 'ann@example.com' })
    expect(lists('!p1')[0].defaults).toEqual({})
  })

  it('follows a new name', () => {
    expect(renameInFilter('(##Home | #home) & !#Homework & @home', '#', 'Home', 'House & Yard')).toBe('(##House \\& Yard | #House \\& Yard) & !#Homework & @home')
    expect(renameInFilter('@errand, no date', '@', 'errand', 'errands')).toBe('@errands, no date')
  })
})

describe('projects inside projects', () => {
  const order = (ps: Project[]) => projectTree(ps).map((x) => `${'-'.repeat(x.depth)}${x.project.id}`)
  it('come right after the one they are in', () => {
    expect(order([project('a', 'A', { position: 2 }), project('b', 'B', { position: 1 }), project('c', 'C', { parent_id: 'a' }), project('d', 'D', { parent_id: 'c' })])).toEqual(['b', 'a', '-c', '--d'])
  })
  it('stand on their own when the outer one is gone or they hold each other', () => {
    expect(order([project('a', 'A', { parent_id: 'gone' })])).toEqual(['a'])
    expect(order([project('a', 'A', { parent_id: 'b' }), project('b', 'B', { parent_id: 'a' })])).toEqual(['a', '-b'])
  })
  it('are put away together', () => {
    expect([...archivedIds([project('a', 'A', { archived: true }), project('b', 'B', { parent_id: 'a' }), project('c', 'C')])]).toEqual(['a', 'b'])
  })
})

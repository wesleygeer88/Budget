import { describe, expect, it } from 'vitest'
import { comparer, groupTasks, USUAL } from './arrange'
import type { SortBy, Task, TasksData } from './model'

const TODAY = '2027-03-10'
const task = (id: string, more: Partial<Task> = {}) => ({ id, content: id, project_id: null, position: 1, priority: 4, due_date: null, due_time: null, deadline: null, labels: [], assignee: null, created_at: '2027-03-01', ...more }) as Task
const data = {
  people: [
    { email: 'a@example.com', name: 'Ann' },
    { email: 'w@example.com', name: 'Will' },
  ],
  labels: [
    { id: 'e', name: 'errand', position: 2 },
    { id: 'p', name: 'phone', position: 1 },
  ],
} as TasksData
const tasks = [
  task('Paint 10', { due_date: '2027-03-12', assignee: 'w@example.com', labels: ['e'], position: 2 }),
  task('paint 9', { due_date: '2027-03-01', priority: 1, assignee: 'a@example.com', created_at: '2027-02-01', deadline: '2027-03-20' }),
  task('Call', { labels: ['e', 'p'], priority: 2, created_at: '2027-03-02', deadline: '2027-03-11' }),
  task('Now', { due_date: TODAY, due_time: '08:00' }),
]
const order = (sort: SortBy, desc = false) => [...tasks].sort(comparer({ sort, desc }, data)!).map((t) => t.id)
const groups = (by: Parameters<typeof groupTasks>[1], all = false) => groupTasks(tasks, by, { data, projects: [], today: TODAY, all }).map((g) => `${g.title}: ${g.tasks.map((t) => t.id).join(', ')}`)

describe('sorting', () => {
  it('puts what has no value last, also from last to first', () => {
    expect(comparer(USUAL, data)).toBeNull()
    expect(order('name')).toEqual(['Call', 'Now', 'paint 9', 'Paint 10'])
    expect(order('name', true)).toEqual(['Paint 10', 'paint 9', 'Now', 'Call'])
    expect(order('date')).toEqual(['paint 9', 'Now', 'Paint 10', 'Call'])
    expect(order('date', true)).toEqual(['Paint 10', 'Now', 'paint 9', 'Call'])
    expect(order('deadline')).toEqual(['Call', 'paint 9', 'Now', 'Paint 10'])
    expect(order('priority')).toEqual(['paint 9', 'Call', 'Now', 'Paint 10'])
    expect(order('person')).toEqual(['paint 9', 'Paint 10', 'Now', 'Call'])
    expect(order('added', true)[0]).toBe('Call')
  })
})

describe('groups', () => {
  it('by date, priority, label and person', () => {
    expect(groups('date')).toEqual(['Overdue: paint 9', 'Mar 10 · Wednesday · Today: Now', 'Mar 12 · Friday: Paint 10', 'No date: Call'])
    expect(groups('deadline').at(-1)).toBe('No deadline: Paint 10, Now')
    expect(groups('priority')).toEqual(['Priority 1: paint 9', 'Priority 2: Call', 'No priority: Paint 10, Now'])
    expect(groups('priority', true)).toHaveLength(4)
    expect(groups('label')).toEqual(['@phone: Call', '@errand: Paint 10, Call', 'No label: paint 9, Now'])
    expect(groups('person')).toEqual(['Ann: paint 9', 'Will: Paint 10', 'Nobody: Call, Now'])
  })
  it('say what a task dropped there gets', () => {
    const by = (g: Parameters<typeof groupTasks>[1]) => groupTasks(tasks, g, { data, projects: [], today: TODAY })
    expect(by('date')[0].drop).toBeUndefined()
    expect(by('date')[1].drop!(tasks[0])).toEqual({ due_date: TODAY })
    expect(by('label')[0].drop!(tasks[0])).toEqual({ labels: ['e', 'p'] })
    expect(by('person').at(-1)!.drop!(tasks[0])).toEqual({ assignee: null })
  })
})

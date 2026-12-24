import { describe, expect, it } from 'vitest'
import type { Routine, Step } from './model'
import { addTime, aheadBy, backStep, byHandPayload, catchUp, completeStep, doLater, follow, isFinished, jumpTo, pause, resume, runOf, runPayload, skipStep, startPlay, stepClock, stepRemaining } from './player'

const routine = { id: 'r1', name: 'Morning', emoji: '☀️' } as Routine
const step = (id: string, min: number): Step => ({ id, routine_id: 'r1', name: id, emoji: '', duration_sec: min * 60, notes: '', position: 0 })
const steps = [step('water', 1), step('stretch', 5), step('shower', 10)]
const s = (n: number) => n * 1000

describe('playing a routine', () => {
  it('moves through steps only when checked off, and records the time each took', () => {
    let p = startPlay(routine, steps, 0)
    expect(stepRemaining(p, s(30))).toBe(30)
    expect(stepRemaining(p, s(90))).toBe(-30) // runs over, keeps counting
    p = completeStep(p, s(90))
    expect(p.queue[0].name).toBe('stretch')
    expect(p.results[0]).toMatchObject({ name: 'water', actual_sec: 90, outcome: 'done' })
    expect(aheadBy(p, s(90))).toBe(-30)
    p = skipStep(p, s(100))
    p = completeStep(p, s(100 + 500))
    expect(isFinished(p)).toBe(true)
    const run = runPayload(p, s(600))
    expect(run.status).toBe('done')
    expect(run.steps.map((x) => x.outcome)).toEqual(['done', 'skipped', 'done'])
    expect(run.steps[2].actual_sec).toBe(500)
  })

  it('pauses without counting the paused time', () => {
    let p = startPlay(routine, steps, 0)
    p = pause(p, s(10))
    expect(stepRemaining(p, s(500))).toBe(50)
    p = resume(p, s(500))
    expect(stepRemaining(p, s(510))).toBe(40)
    p = completeStep(p, s(520))
    expect(p.results[0].actual_sec).toBe(30)
    expect(p.runPausedMs).toBe(s(490))
  })

  it('puts a step off until later, keeping the time spent on it', () => {
    let p = startPlay(routine, steps, 0)
    p = doLater(p, s(20))
    expect(p.queue.map((q) => q.name)).toEqual(['stretch', 'shower', 'water'])
    p = completeStep(p, s(20 + 300))
    p = completeStep(p, s(320 + 600))
    expect(stepRemaining(p, s(920))).toBe(40)
    p = completeStep(p, s(930))
    expect(p.results[2]).toMatchObject({ name: 'water', actual_sec: 30, postponed: true })
  })

  it('jumps to a step further on; the ones skipped over come right after it', () => {
    let p = startPlay(routine, steps, 0)
    p = jumpTo(p, p.queue[2].key, s(20))
    expect(p.queue.map((q) => q.name)).toEqual(['shower', 'water', 'stretch'])
    expect(stepRemaining(p, s(20))).toBe(600)
    p = completeStep(p, s(120))
    expect(p.queue[0].name).toBe('water')
    expect(stepRemaining(p, s(120))).toBe(40) // the 20 seconds from before still count
    expect(jumpTo(p, 'not there', s(120))).toBe(p)
  })

  it('jumping while paused starts the step', () => {
    let p = pause(startPlay(routine, steps, 0), s(10))
    p = jumpTo(p, p.queue[1].key, s(100))
    expect(p.pausedAt).toBeNull()
    expect(p.queue[1].carried_ms).toBe(s(10))
    expect(p.runPausedMs).toBe(s(90))
  })

  it('keeps a step\'s notes when going back to it, and does not save them with the run', () => {
    let p = startPlay(routine, [{ ...steps[0], notes: '2 scoops' }, steps[1]], 0)
    p = completeStep(p, s(5))
    expect(runPayload(p, s(6)).steps[0]).not.toHaveProperty('notes')
    p = backStep(p, s(6))
    expect(p.queue[0]).toMatchObject({ name: 'water', notes: '2 scoops' })
  })

  it('the last step cannot be put off', () => {
    let p = startPlay(routine, [step('only', 1)], 0)
    p = doLater(p, s(5))
    expect(p.queue[0].postponed).toBe(false)
  })

  it('adds time and goes back a step', () => {
    let p = startPlay(routine, steps, 0)
    p = addTime(p, 60)
    expect(stepRemaining(p, 0)).toBe(120)
    p = completeStep(p, s(30))
    p = backStep(p, s(40))
    expect(p.queue[0].name).toBe('water')
    expect(stepRemaining(p, s(40))).toBe(90)
    expect(p.results).toHaveLength(0)
  })

  it('stopping early saves a partial run with the rest not reached', () => {
    let p = startPlay(routine, steps, 0)
    p = completeStep(p, s(60))
    const run = runPayload(p, s(100))
    expect(run.status).toBe('partial')
    expect(run.steps.map((x) => [x.name, x.outcome, x.actual_sec])).toEqual([
      ['water', 'done', 60],
      ['stretch', 'not_reached', 40],
      ['shower', 'not_reached', 0],
    ])
  })
})

describe('steps that follow each other by themselves', () => {
  const auto = { ...routine, auto_next: true } as Routine
  const names = (p: { queue: { name: string }[] }) => p.queue.map((q) => q.name)

  it('waits for Done unless the routine is set to', () => {
    const p = startPlay(routine, steps, 0)
    expect(catchUp(p, s(1000))).toBe(p)
  })
  it('a step is done when its time is up, also when several went by at once', () => {
    let p = startPlay(auto, steps, 0)
    expect(catchUp(p, s(59))).toBe(p)
    // The phone slept through the first two: each took exactly its time.
    p = catchUp(p, s(400))
    expect(names(p)).toEqual(['shower'])
    expect(p.results.map((r) => r.actual_sec)).toEqual([60, 300])
    expect(stepRemaining(p, s(400))).toBe(560)
    p = catchUp(p, s(5000))
    expect(isFinished(p)).toBe(true)
    expect(runPayload(p, s(5000))).toMatchObject({ status: 'done', finished_at: new Date(s(960)).toISOString() })
  })
  it('stands still while paused', () => {
    let p = pause(startPlay(auto, steps, 0), s(50))
    expect(catchUp(p, s(500))).toBe(p)
    p = resume(p, s(500))
    expect(names(catchUp(p, s(509)))).toHaveLength(3)
    expect(names(catchUp(p, s(511)))).toHaveLength(2)
  })
  it('a step gone back to waits for Done, or for the minutes added to it', () => {
    let p = catchUp(startPlay(auto, steps, 0), s(70))
    p = backStep(p, s(70))
    expect(names(catchUp(p, s(100)))).toEqual(['water', 'stretch', 'shower'])
    p = addTime(p, 60)
    expect(names(catchUp(p, s(129)))[0]).toBe('water')
    expect(names(catchUp(p, s(131)))[0]).toBe('stretch')
  })
  it('waits on a step without a time, which just counts up and is never behind', () => {
    const p = startPlay(auto, [step('meditate', 0), step('water', 1)], 0)
    expect(catchUp(p, s(500))).toBe(p)
    expect(stepClock(p, s(500))).toEqual({ sec: 500, over: false, untimed: true })
    expect(aheadBy(completeStep(p, s(500)), s(510))).toBe(0)
    expect(stepClock(completeStep(p, s(500)), s(570))).toEqual({ sec: -10, over: true, untimed: false })
  })
  it('turned on while a step is over time: that one still waits', () => {
    let p = follow(startPlay(routine, steps, 0), auto, steps, s(90))
    expect(names(catchUp(p, s(100)))[0]).toBe('water')
    p = completeStep(p, s(100))
    expect(names(catchUp(p, s(401)))[0]).toBe('shower')
    // And turned off again, everything waits.
    p = follow(p, routine, steps, s(110))
    expect(names(catchUp(p, s(401)))[0]).toBe('stretch')
  })
})

describe('changing a routine while it plays', () => {
  const names = (p: { queue: { name: string }[] }) => p.queue.map((q) => q.name)

  it('nothing changed: the same run', () => {
    const p = startPlay(routine, steps, 0)
    expect(follow(p, routine, steps, s(5))).toBe(p)
  })
  it('new steps join in their place, deleted ones go, others move', () => {
    const p = completeStep(startPlay(routine, steps, 0), s(30))
    expect(names(p)).toEqual(['stretch', 'shower'])
    expect(names(follow(p, routine, [steps[0], steps[1], step('floss', 2), steps[2], step('dress', 5)], s(40)))).toEqual(['stretch', 'floss', 'shower', 'dress'])
    expect(names(follow(p, routine, [steps[0], steps[1]], s(40)))).toEqual(['stretch'])
    const long = startPlay(routine, [...steps, step('dress', 5)], 0)
    expect(names(follow(long, routine, [steps[0], step('dress', 5), steps[2], steps[1]], s(1)))).toEqual(['water', 'dress', 'shower', 'stretch'])
  })
  it('the step being done stays when it is deleted, and one put off stays last', () => {
    const p = doLater(startPlay(routine, steps, 0), s(5))
    expect(names(p)).toEqual(['stretch', 'shower', 'water'])
    expect(names(follow(p, routine, [steps[0], steps[2]], s(6)))).toEqual(['stretch', 'shower', 'water'])
  })
  it('follows a new length, keeping the minutes added for this run', () => {
    let p = addTime(startPlay(routine, steps, 0), 60)
    p = follow(p, { ...routine, name: 'Early' }, [{ ...steps[0], duration_sec: 90, name: 'Drink water' }, steps[1], { ...steps[2], duration_sec: 300 }], s(5))
    expect(p.routineName).toBe('Early')
    expect(p.queue[0]).toMatchObject({ name: 'Drink water', planned_sec: 150 })
    expect(p.queue[2].planned_sec).toBe(300)
  })
  it('playing one step only stays one step', () => {
    const p = startPlay(routine, steps, 0, 'stretch')
    expect(names(follow(p, routine, steps, s(5)))).toEqual(['stretch'])
  })
})

describe('what a run counts for', () => {
  it('one step of several is not the whole routine; the only step is', () => {
    const played = (list: Step[]) => runPayload(completeStep(startPlay(routine, list, 0, 'stretch'), s(60)), s(60))
    expect(played(steps)).toMatchObject({ status: 'partial', steps: [{ outcome: 'done', actual_sec: 60 }] })
    expect(played([steps[1]]).status).toBe('done')
  })
  it('done by hand has all steps done, without times or links to the averages', () => {
    const run = byHandPayload(routine, steps, '2027-01-04', new Date('2027-01-04T21:30:00Z'))
    expect(run).toMatchObject({ status: 'done', local_date: '2027-01-04', started_at: run.finished_at })
    expect(run.steps.every((x) => x.step_id === null && x.outcome === 'done' && !x.actual_sec)).toBe(true)
    expect(runOf(run, 'will@example.com')).toMatchObject({ run_by: 'will@example.com', steps_done: 3, steps_total: 3, actual_sec: 0, planned_sec: 960 })
  })
})

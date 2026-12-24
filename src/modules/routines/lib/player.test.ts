import { describe, expect, it } from 'vitest'
import type { Routine, Step } from './model'
import { addTime, aheadBy, backStep, completeStep, doLater, isFinished, jumpTo, pause, resume, runPayload, skipStep, startPlay, stepRemaining } from './player'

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

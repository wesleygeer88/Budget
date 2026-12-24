import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { findAmong, type Findable, type Findings } from '../../../core/find'
import { byTime, stepCount } from './derive'
import type { RoutinesData } from './model'
import { useRoutines } from './store'
import { describeDays, formatTime } from './time'

/** What Search can find in Routines: by name, what comes before it, and its steps. */
export const routinesToFind = (data: RoutinesData): Findable[] =>
  data.routines
    .filter((r) => !r.archived)
    .sort(byTime)
    .map((r) => {
      const steps = data.steps.filter((s) => s.routine_id === r.id)
      return {
        key: r.id,
        icon: r.emoji,
        label: r.name,
        detail: [r.start_time && formatTime(r.start_time), describeDays(r.days_mask), stepCount(steps.length)].filter(Boolean).join(' · '),
        to: `/routines/r/${r.id}`,
        text: `routine start ${r.cue} ${steps.map((s) => s.name).join(' ')}`,
      }
    })

export function useFindRoutines(query: string): Findings {
  const { data } = useRoutines()
  const navigate = useNavigate()
  const all = useMemo(() => routinesToFind(data), [data])
  return {
    found: useMemo(() => findAmong(all, query), [all, query]),
    add: [{ label: 'New routine', words: 'add create template', run: () => navigate('/routines/new') }],
  }
}

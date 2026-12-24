import { useState } from 'react'

const KEY = 'life-app.tasks.folded'

/** What's folded away (sections, projects with others inside them), remembered on this device. */
export function useAllFolded() {
  const [, redraw] = useState(0)
  const all = JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]
  return {
    folded: (what: string) => all.includes(what),
    /** Fold it away, or unfold it. */
    fold(what: string) {
      // Only the newest few hundred are kept, so sections deleted long ago don't pile up.
      localStorage.setItem(KEY, JSON.stringify(all.includes(what) ? all.filter((x) => x !== what) : [...all, what].slice(-300)))
      redraw((n) => n + 1)
    },
  }
}

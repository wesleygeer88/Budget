import type { Project } from './model'

/** How projects sit inside each other. A project whose outer one is deleted (or that somehow holds itself) is on its own. */

export interface Placed {
  project: Project
  /** How far in: 0 = not inside another project. */
  depth: number
}

/** All projects in the order they show: each one followed by the ones inside it. */
export function projectTree(projects: Project[]): Placed[] {
  const out: Placed[] = []
  const seen = new Set<string>()
  const ids = new Set(projects.map((p) => p.id))
  const sorted = [...projects].sort((a, b) => a.position - b.position)
  const add = (project: Project, depth: number) => {
    if (seen.has(project.id)) return
    seen.add(project.id)
    out.push({ project, depth })
    for (const p of sorted) if (p.parent_id === project.id) add(p, depth + 1)
  }
  for (const p of sorted) if (!p.parent_id || !ids.has(p.parent_id)) add(p, 0)
  for (const p of sorted) add(p, 0)
  return out
}

/** A project and every project inside it. */
export function withInner(projects: Project[], id: string): Set<string> {
  const all = new Set([id])
  for (let grew = true; grew; ) {
    grew = false
    for (const p of projects)
      if (p.parent_id && all.has(p.parent_id) && !all.has(p.id)) {
        all.add(p.id)
        grew = true
      }
  }
  return all
}

/** The projects put away: the archived ones and everything inside them. */
export function archivedIds(projects: Project[]): Set<string> {
  return new Set(projects.filter((p) => p.archived).flatMap((p) => [...withInner(projects, p.id)]))
}

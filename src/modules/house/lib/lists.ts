import { plain } from '../../../core/find'

/**
 * The lists in Tasks that House works with. W's own were added with these ids, which are also the ids of the matching
 * places in House, so either can get another name. A list made by hand counts by its name.
 */
export const CHORES = { id: 'house-chores', name: 'Chores and scheduled tidy', color: 'teal' }
export const OUTDOORS = { id: 'house-outdoors', name: 'Outdoors', color: 'green' }
export const TODOS = { id: 'house-todos', name: 'Projects and To dos', color: 'orange' }
export const GENERAL = { id: 'house-general', name: 'General' }

interface Named {
  id: string
  name: string
}
type Section = Named & { project_id: string | null }
type Place = Named & { parent_id: string | null; kind: string }

const byIdOrName = <T extends Named>(all: T[], want: Named): T | undefined => all.find((x) => x.id === want.id) ?? all.find((x) => plain(x.name) === plain(want.name))

/** One of the lists above, among the projects that are neither archived nor deleted. */
export const listOf = <T extends Named & { archived?: unknown }>(projects: T[], want: Named): T | undefined => byIdOrName(projects.filter((p) => !p.archived), want)

/**
 * Where upkeep for a place goes in Tasks: the section for that place, or for the nearest one around it ("Laundry closet"
 * in "Basement" → Basement). Outside without a section of its own → Outdoors. Anything else → General under Chores.
 * `project_id` is null when there's no Chores list.
 */
export function upkeepList(placeId: string | null | undefined, places: Place[], projects: (Named & { archived?: unknown })[], sections: Section[]): { project_id: string | null; section_id: string | null } {
  const chores = listOf(projects, CHORES)
  const outdoors = listOf(projects, OUTDOORS)
  const inLists = sections.filter((s) => s.project_id && (s.project_id === chores?.id || s.project_id === outdoors?.id))
  let outside = false
  let at = places.find((p) => p.id === placeId)
  for (let i = 0; at && i < 50; i++) {
    const s = byIdOrName(inLists, at)
    if (s) return { project_id: s.project_id, section_id: s.id }
    outside = at.kind === 'outside'
    const up = at.parent_id
    at = places.find((p) => p.id === up)
  }
  if (outside && outdoors) return { project_id: outdoors.id, section_id: null }
  return { project_id: chores?.id ?? null, section_id: byIdOrName(inLists.filter((s) => s.project_id === chores?.id), GENERAL)?.id ?? null }
}

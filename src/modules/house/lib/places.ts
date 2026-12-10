import type { Item, Place } from './model'

/** "Garage > Tool shelf > Top" for a place id. */
export function placePath(places: Place[], id: string | null | undefined): string {
  const byId = new Map(places.map((p) => [p.id, p]))
  const names: string[] = []
  let at = id ? byId.get(id) : undefined
  for (let i = 0; at && i < 30; i++) {
    names.unshift(at.name)
    at = at.parent_id ? byId.get(at.parent_id) : undefined
  }
  return names.join(' › ')
}

/** A place and every place inside it, at any depth. */
export function placeAndInside(places: Place[], id: string): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const p of places) {
      if (p.parent_id && out.has(p.parent_id) && !out.has(p.id)) {
        out.add(p.id)
        grew = true
      }
    }
  }
  return out
}

/** Places in tree order with their depth, for pickers and the sidebar tree. */
export function placeTree(places: Place[]): { place: Place; depth: number }[] {
  const ids = new Set(places.map((p) => p.id))
  const kids = new Map<string | null, Place[]>()
  for (const p of places) {
    const parent = p.parent_id && ids.has(p.parent_id) ? p.parent_id : null
    kids.set(parent, [...(kids.get(parent) ?? []), p])
  }
  const order = (a: Place, b: Place) => (a.kind === 'outside' ? 1 : 0) - (b.kind === 'outside' ? 1 : 0) || a.position - b.position || a.name.localeCompare(b.name)
  const out: { place: Place; depth: number }[] = []
  const seen = new Set<string>()
  const walk = (parent: string | null, depth: number) => {
    for (const p of (kids.get(parent) ?? []).sort(order)) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      out.push({ place: p, depth })
      walk(p.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

/** Where an item is: its own place, or the place of the bin it sits in. */
export function whereIs(places: Place[], items: Item[], item: Item): string {
  const bin = item.in_item_id ? items.find((i) => i.id === item.in_item_id) : undefined
  const path = placePath(places, item.place_id ?? bin?.place_id)
  if (bin) return path ? `${path} › in ${bin.name}` : `in ${bin.name}`
  return path
}

/** Items in a place or anything inside it (including things in bins kept there). */
export function itemsIn(places: Place[], items: Item[], placeId: string): Item[] {
  const inside = placeAndInside(places, placeId)
  const here = new Set(items.filter((i) => i.place_id && inside.has(i.place_id)).map((i) => i.id))
  let grew = true
  while (grew) {
    grew = false
    for (const i of items) {
      if (i.in_item_id && here.has(i.in_item_id) && !here.has(i.id)) {
        here.add(i.id)
        grew = true
      }
    }
  }
  return items.filter((i) => here.has(i.id))
}

/** Case-insensitive match on all words, against name, notes, place and facts text. */
export function matches(haystack: string, query: string): boolean {
  const h = haystack.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => h.includes(w))
}

export const money = (cents: number | null | undefined) =>
  cents == null ? '' : (cents / 100).toLocaleString(undefined, { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 ? 2 : 0 })

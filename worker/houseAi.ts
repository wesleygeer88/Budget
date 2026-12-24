/// <reference types="@cloudflare/workers-types" />
import Anthropic from '@anthropic-ai/sdk'
import { ID, bad, json, now, type Json } from './http'
import { bump, insert, update } from './db'
import { clean, RESOURCES } from './house'

/**
 * The House assistant: ask where something is or what size it takes, tell it where you put
 * something, or send a photo and have the items added. The whole house record (places, items,
 * facts, upkeep, contractors, providers) goes into the prompt, so questions are answered from
 * it directly; changes happen through a few tools that write the same rows the screens do.
 */

const MODEL = 'claude-opus-5-5'
const MAX_ROUNDS = 6
const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
type Media = (typeof MEDIA)[number]

const SYSTEM = `You are the assistant inside the House section of a family's private home app. Two people share it.
You know what they own, where each thing is kept, facts about the house, maintenance, contractors and service providers; all of it is in the HOUSE RECORD below, with ids.

How to help:
- Questions ("where is the drill?", "what socket size does the lawn mower blade take?", "what furnace filter do we buy?"): answer from the record in one or two short sentences, naming the full place (e.g. "Garage > Tool shelf > Red bin"). If it isn't in the record, say so plainly and suggest they tell you once they know. Never invent a location or a fact.
- Telling you where something went ("I put the tent in the attic", "the spare keys are in the kitchen junk drawer"): update the item's place, or add the item if it isn't there yet. Add missing places with add_place first and wait for its id before using it. A spot inside a room (closet, shelf, drawer, cabinet) is kind "spot" with the room as its parent.
- Facts ("the mower blade bolt is 15 mm", "the water shutoff is behind the furnace"): save them with add_fact, on the item or place they're about.
- A photo: list the distinct things you can clearly see that are worth tracking (skip tiny clutter), then add them with add_items in the place the person names. If they didn't name a place and it isn't obvious, ask before adding.
- Match existing items and places by meaning, not exact spelling, before creating new ones, so nothing is duplicated.
- After changes, reply with one short sentence saying what you did. Plain text, no markdown headings or tables. Keep every reply brief.`

const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'add_place',
    description: 'Create a place (a room, an outside area, or a spot inside another place such as a closet, shelf, drawer or bin location). Returns the new place id.',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string' },
        kind: { type: 'string', enum: ['room', 'outside', 'spot'] },
        parent_id: { type: ['string', 'null'], description: 'Id of the place it is inside, or null for a top-level room/outside area.' },
      },
      required: ['name', 'kind', 'parent_id'],
    },
  },
  {
    name: 'add_items',
    description: 'Add one or more things to the inventory.',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              name: { type: 'string' },
              place_id: { type: ['string', 'null'] },
              in_item_id: { type: ['string', 'null'], description: 'Id of a bin/box item it is inside, if any.' },
              category: { type: ['string', 'null'], description: 'An existing category name, or a short new one.' },
              quantity: { type: 'integer' },
              notes: { type: 'string' },
              facts: {
                type: 'array',
                items: { type: 'object', additionalProperties: false, properties: { label: { type: 'string' }, value: { type: 'string' } }, required: ['label', 'value'] },
              },
            },
            required: ['name', 'place_id', 'in_item_id', 'category', 'quantity', 'notes', 'facts'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'update_item',
    description: 'Change an existing item: move it, rename it, change the count or notes. Send null for anything that stays the same.',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        item_id: { type: 'string' },
        name: { type: ['string', 'null'] },
        place_id: { type: ['string', 'null'] },
        in_item_id: { type: ['string', 'null'], description: 'Bin it is now inside; "" to take it out of a bin.' },
        quantity: { type: ['integer', 'null'] },
        notes: { type: ['string', 'null'] },
      },
      required: ['item_id', 'name', 'place_id', 'in_item_id', 'quantity', 'notes'],
    },
  },
  {
    name: 'add_fact',
    description: 'Save a fact about an item, a place, or the house in general (sizes, filter sizes, shutoff locations, part numbers, settings).',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        label: { type: 'string', description: 'e.g. "Blade bolt socket size"' },
        value: { type: 'string', description: 'e.g. "15 mm"' },
        topic: { type: 'string', enum: ['filter', 'shutoff', 'size', 'other'] },
        item_id: { type: ['string', 'null'] },
        place_id: { type: ['string', 'null'] },
      },
      required: ['label', 'value', 'topic', 'item_id', 'place_id'],
    },
  },
]

type Row = Record<string, unknown>

/** The house as compact text for the prompt. */
export function describeHouse(d: { places: Row[]; items: Row[]; categories: Row[]; facts: Row[]; maintenance: Row[]; contacts: Row[]; jobs: Row[]; providers: Row[] }): string {
  const place = new Map(d.places.map((p) => [p.id as string, p]))
  const pathOf = (id: unknown): string => {
    const names: string[] = []
    let at = typeof id === 'string' ? place.get(id) : undefined
    for (let i = 0; at && i < 20; i++) {
      names.unshift(at.name as string)
      at = at.parent_id ? place.get(at.parent_id as string) : undefined
    }
    return names.join(' > ')
  }
  const item = new Map(d.items.map((i) => [i.id as string, i]))
  const cat = new Map(d.categories.map((c) => [c.id as string, c.name as string]))
  const factsOf = (key: 'item_id' | 'place_id', id: unknown) =>
    d.facts.filter((f) => f[key] === id && (key === 'place_id' ? !f.item_id : true)).map((f) => `${f.label}: ${f.value}`)
  const lines: string[] = ['HOUSE RECORD', '', 'PLACES (id | path | notes | facts)']
  for (const p of d.places) lines.push(`${p.id} | ${pathOf(p.id)} (${p.kind})${p.notes ? ` | ${p.notes}` : ''}${factsOf('place_id', p.id).length ? ` | ${factsOf('place_id', p.id).join('; ')}` : ''}`)
  if (!d.places.length) lines.push('(none yet)')
  lines.push('', 'ITEMS (id | name | where | category | qty | notes | facts)')
  for (const i of d.items) {
    const bin = i.in_item_id ? item.get(i.in_item_id as string) : undefined
    const where = [pathOf(i.place_id ?? bin?.place_id), bin ? `in "${bin.name}"` : ''].filter(Boolean).join(' ') || 'place unknown'
    const facts = factsOf('item_id', i.id)
    lines.push(`${i.id} | ${i.name} | ${where} | ${cat.get(i.category_id as string) ?? ''} | ${i.quantity}${i.notes ? ` | ${i.notes}` : ''}${facts.length ? ` | ${facts.join('; ')}` : ''}`)
  }
  if (!d.items.length) lines.push('(none yet)')
  const general = d.facts.filter((f) => !f.item_id && !f.place_id)
  if (general.length) {
    lines.push('', 'HOUSE FACTS')
    for (const f of general) lines.push(`${f.label}: ${f.value}${f.notes ? ` (${f.notes})` : ''}`)
  }
  lines.push('', `CATEGORIES: ${d.categories.map((c) => c.name).join(', ')}`)
  if (d.maintenance.length) {
    lines.push('', 'MAINTENANCE (name | for | schedule | next due | last done)')
    for (const m of d.maintenance)
      lines.push(`${m.name} | ${[item.get(m.item_id as string)?.name, pathOf(m.place_id)].filter(Boolean).join(', ')} | ${m.due_string ?? ''}${m.season ? ` (${m.season})` : ''} | ${m.due_date ?? ''} | ${m.last_done_at ?? 'never'}`)
  }
  if (d.contacts.length) {
    lines.push('', 'CONTRACTORS (name | trade | phone | hire again | notes)')
    for (const c of d.contacts) lines.push(`${c.name} | ${c.trade} | ${c.phone} | ${c.hire_again === 1 ? 'yes' : c.hire_again === 0 ? 'no' : '?'}${c.notes ? ` | ${c.notes}` : ''}`)
  }
  if (d.jobs.length) {
    const contact = new Map(d.contacts.map((c) => [c.id as string, c.name as string]))
    lines.push('', 'REPAIRS AND PROJECTS (kind | title | status | by | dates | notes)')
    for (const j of d.jobs)
      lines.push(`${j.kind} | ${j.title} | ${j.status} | ${contact.get(j.contact_id as string) ?? ''} | ${[j.started_on, j.done_on].filter(Boolean).join(' to ')}${j.notes ? ` | ${j.notes}` : ''}`)
  }
  if (d.providers.length) {
    lines.push('', 'PROVIDERS (service | name | account | phone | website)')
    for (const p of d.providers) lines.push(`${p.service} | ${p.name} | ${p.account_number} | ${p.phone} | ${p.website}`)
  }
  return lines.join('\n')
}

async function loadForPrompt(db: D1Database) {
  const [places, items, categories, facts, maintenance, contacts, jobs, providers] = await db.batch([
    db.prepare('SELECT * FROM house_places ORDER BY position, name'),
    db.prepare('SELECT * FROM house_items ORDER BY name COLLATE NOCASE'),
    db.prepare('SELECT * FROM house_categories ORDER BY position, name'),
    db.prepare('SELECT * FROM house_facts ORDER BY position, created_at'),
    db.prepare('SELECT m.*, t.due_date, t.due_string, (SELECT MAX(c.completed_at) FROM task_completions c WHERE c.task_id = m.task_id) AS last_done_at FROM house_maintenance m LEFT JOIN tasks t ON t.id = m.task_id AND t.deletion_id IS NULL'),
    db.prepare('SELECT * FROM house_contacts ORDER BY name'),
    db.prepare('SELECT * FROM house_jobs ORDER BY created_at DESC LIMIT 200'),
    db.prepare('SELECT * FROM house_providers ORDER BY service, name'),
  ])
  return {
    places: places.results as Row[],
    items: items.results as Row[],
    categories: categories.results as Row[],
    facts: facts.results as Row[],
    maintenance: maintenance.results as Row[],
    contacts: contacts.results as Row[],
    jobs: jobs.results as Row[],
    providers: providers.results as Row[],
  }
}

const idOrNull = (v: unknown) => (typeof v === 'string' && ID.test(v) ? v : null)

/** Carry out one tool call. Returns text for the model and, on success, a line for the person. */
async function runTool(db: D1Database, who: string | null, name: string, input: Json): Promise<{ result: string; change?: string; error?: boolean }> {
  const exists = async (table: string, id: string | null) => !id || !!(await db.prepare(`SELECT 1 FROM ${table} WHERE id = ?1`).bind(id).first())
  switch (name) {
    case 'add_place': {
      const parent = idOrNull(input.parent_id)
      if (!(await exists('house_places', parent))) return { result: 'parent_id not found', error: true }
      const fields = clean({ name: input.name, kind: parent ? 'spot' : input.kind === 'outside' ? 'outside' : input.kind === 'spot' ? 'spot' : 'room', parent_id: parent }, RESOURCES.places, true)
      if (typeof fields === 'string') return { result: fields, error: true }
      const id = crypto.randomUUID()
      await db.batch([insert(db, 'house_places', { id, ...fields, position: Date.now() / 1000, created_by: who }), bump(db, 'house_version')])
      return { result: `Created place ${id}`, change: `Added place “${fields.name}”` }
    }
    case 'add_items': {
      const list = Array.isArray(input.items) ? (input.items as Json[]).slice(0, 60) : []
      if (!list.length) return { result: 'No items given', error: true }
      const cats = (await db.prepare('SELECT id, name FROM house_categories').all<{ id: string; name: string }>()).results
      const stmts: D1PreparedStatement[] = []
      const names: string[] = []
      for (const it of list) {
        const place = idOrNull(it.place_id)
        const bin = idOrNull(it.in_item_id)
        if (!(await exists('house_places', place))) return { result: `place_id ${place} not found`, error: true }
        if (!(await exists('house_items', bin))) return { result: `in_item_id ${bin} not found`, error: true }
        let categoryId: string | null = null
        const cname = typeof it.category === 'string' ? it.category.trim().slice(0, 60) : ''
        if (cname) {
          const found = cats.find((c) => c.name.toLowerCase() === cname.toLowerCase())
          if (found) categoryId = found.id
          else {
            categoryId = crypto.randomUUID()
            cats.push({ id: categoryId, name: cname })
            stmts.push(insert(db, 'house_categories', { id: categoryId, name: cname, position: cats.length }))
          }
        }
        const fields = clean({ name: it.name, place_id: place, in_item_id: bin, category_id: categoryId, quantity: typeof it.quantity === 'number' && it.quantity > 0 ? it.quantity : 1, notes: typeof it.notes === 'string' ? it.notes : '' }, RESOURCES.items, true)
        if (typeof fields === 'string') return { result: fields, error: true }
        const id = crypto.randomUUID()
        stmts.push(insert(db, 'house_items', { id, ...fields, created_by: who, updated_by: who }))
        for (const [i, f] of (Array.isArray(it.facts) ? (it.facts as Json[]) : []).slice(0, 20).entries()) {
          if (typeof f.label !== 'string' || !f.label.trim()) continue
          stmts.push(insert(db, 'house_facts', { id: crypto.randomUUID(), label: f.label.slice(0, 300), value: String(f.value ?? '').slice(0, 5000), item_id: id, topic: 'other', position: i, created_by: who }))
        }
        names.push(fields.name as string)
      }
      await db.batch([...stmts, bump(db, 'house_version')])
      return { result: `Added ${names.length} item(s)`, change: names.length === 1 ? `Added “${names[0]}”` : `Added ${names.length} items: ${names.join(', ')}` }
    }
    case 'update_item': {
      const id = idOrNull(input.item_id)
      const cur = id ? await db.prepare('SELECT name FROM house_items WHERE id = ?1').bind(id).first<{ name: string }>() : null
      if (!id || !cur) return { result: 'item_id not found', error: true }
      const patch: Json = {}
      if (typeof input.name === 'string' && input.name.trim()) patch.name = input.name
      if (input.place_id !== null && input.place_id !== undefined) {
        const place = idOrNull(input.place_id)
        if (!place || !(await exists('house_places', place))) return { result: 'place_id not found', error: true }
        patch.place_id = place
      }
      if (input.in_item_id === '') patch.in_item_id = null
      else if (input.in_item_id !== null && input.in_item_id !== undefined) {
        const bin = idOrNull(input.in_item_id)
        if (!bin || bin === id || !(await exists('house_items', bin))) return { result: 'in_item_id not found', error: true }
        patch.in_item_id = bin
      }
      if (typeof input.quantity === 'number') patch.quantity = input.quantity
      if (typeof input.notes === 'string') patch.notes = input.notes
      const fields = clean(patch, RESOURCES.items, false)
      if (typeof fields === 'string') return { result: fields, error: true }
      if (!Object.keys(fields).length) return { result: 'Nothing to change' }
      // Moving to a place without naming a bin takes it out of any bin it was in.
      if ('place_id' in fields && !('in_item_id' in fields)) fields.in_item_id = null
      await db.batch([update(db, 'house_items', id, { ...fields, updated_at: now(), updated_by: who }), bump(db, 'house_version')])
      return { result: 'Updated', change: 'place_id' in fields || 'in_item_id' in fields ? `Moved “${cur.name}”` : `Updated “${cur.name}”` }
    }
    case 'add_fact': {
      const item = idOrNull(input.item_id)
      const place = idOrNull(input.place_id)
      if (!(await exists('house_items', item))) return { result: 'item_id not found', error: true }
      if (!(await exists('house_places', place))) return { result: 'place_id not found', error: true }
      const fields = clean({ label: input.label, value: input.value, topic: input.topic, item_id: item, place_id: place }, RESOURCES.facts, true)
      if (typeof fields === 'string') return { result: fields, error: true }
      await db.batch([insert(db, 'house_facts', { id: crypto.randomUUID(), ...fields, position: Date.now() / 1000, created_by: who }), bump(db, 'house_version')])
      return { result: 'Saved', change: `Saved “${fields.label}: ${fields.value}”` }
    }
  }
  return { result: `Unknown tool ${name}`, error: true }
}

interface Turn {
  role: 'user' | 'assistant'
  text: string
}

export function parseAsk(body: Json): { history: Turn[]; text: string; image: { media_type: Media; data: string } | null } | string {
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 4000) : ''
  let image: { media_type: Media; data: string } | null = null
  if (body.image) {
    const im = body.image as Json
    if (typeof im.data !== 'string' || !MEDIA.includes(im.media_type as Media)) return 'image must be { media_type, data }'
    if (im.data.length > 7_000_000) return 'That photo is too large'
    image = { media_type: im.media_type as Media, data: im.data }
  }
  if (!text && !image) return 'Type a question or add a photo'
  const history: Turn[] = []
  for (const t of Array.isArray(body.history) ? (body.history as Json[]).slice(-12) : []) {
    if ((t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.trim()) history.push({ role: t.role, text: t.text.slice(0, 4000) })
  }
  // The conversation must start with the person and alternate.
  while (history.length && history[0].role !== 'user') history.shift()
  const merged: Turn[] = []
  for (const t of history) {
    const last = merged[merged.length - 1]
    if (last && last.role === t.role) last.text += `\n${t.text}`
    else merged.push({ ...t })
  }
  if (merged.length && merged[merged.length - 1].role === 'user') merged.pop()
  return { history: merged, text, image }
}

export async function askHouse(body: Json, db: D1Database, who: string | null, apiKey: string | undefined): Promise<Response> {
  if (!apiKey) return json({ error: 'The assistant needs an Anthropic API key. Add ANTHROPIC_API_KEY as a secret on the life-app Worker in Cloudflare.' }, 503)
  const parsed = parseAsk(body)
  if (typeof parsed === 'string') return bad(parsed)
  const { history, text, image } = parsed

  const client = new Anthropic({ apiKey })
  const record = describeHouse(await loadForPrompt(db))
  const today = new Date().toISOString().slice(0, 10)
  const userContent: Anthropic.Beta.BetaContentBlockParam[] = []
  if (image) userContent.push({ type: 'image', source: { type: 'base64', media_type: image.media_type, data: image.data } })
  userContent.push({ type: 'text', text: text || 'Add what you see in this photo.' })

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...history.map((t) => ({ role: t.role, content: t.text })),
    { role: 'user', content: userContent },
  ]
  const changes: string[] = []

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        cache_control: { type: 'ephemeral' },
        system: [
          { type: 'text', text: SYSTEM },
          { type: 'text', text: `Today is ${today}. The person asking is ${who ?? 'one of the household'}.\n\n${record}` },
        ],
        tools: TOOLS,
        messages,
      })
      if (response.stop_reason === 'refusal') return json({ reply: "Sorry, I can't help with that one.", changes })
      const uses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
      if (response.stop_reason !== 'tool_use' || !uses.length) {
        const reply = response.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim()
        return json({ reply: reply || (changes.length ? 'Done.' : "I'm not sure."), changes })
      }
      messages.push({ role: 'assistant', content: response.content })
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
      for (const u of uses) {
        const r = await runTool(db, who, u.name, (u.input ?? {}) as Json)
        if (r.change) changes.push(r.change)
        results.push({ type: 'tool_result', tool_use_id: u.id, content: r.result, is_error: r.error || undefined })
      }
      messages.push({ role: 'user', content: results })
    }
    return json({ reply: changes.length ? 'Done.' : 'That took too many steps; try asking a simpler way.', changes })
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The Anthropic API key on the Worker was refused. Check ANTHROPIC_API_KEY in Cloudflare.', changes }, 502)
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'The assistant is busy; try again in a minute.', changes }, 429)
    if (e instanceof Anthropic.APIError) return json({ error: `Assistant error ${e.status ?? ''}: ${e.message}`, changes }, 502)
    throw e
  }
}

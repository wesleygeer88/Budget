/// <reference types="@cloudflare/workers-types" />
import Anthropic from '@anthropic-ai/sdk'
import { bad, json, type Json } from './http'

/**
 * Read a receipt (a phone photo, or now and then a PDF) with Claude and hand back what it says:
 * store, date, total, tax and the line items, with a suggested budget category for the whole
 * receipt and for each item. Nothing is saved here; the person reviews it in the browser first.
 */

const MODEL = 'claude-opus-5-5'
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
type ImageType = (typeof IMAGE_TYPES)[number]
/** Base64 characters; about 7.5 MB of photo or 15 MB of PDF. */
const MAX_IMAGE = 10_000_000
const MAX_PDF = 20_000_000

const SYSTEM = `You read shopping receipts for a family's private budget app. You get one receipt: usually a phone photo (possibly crooked, crumpled, shadowed or cut off), sometimes a PDF or an emailed receipt.
Read it carefully and fill in the JSON:
- is_receipt: false if this is clearly not a receipt or invoice (then leave the rest empty or null).
- merchant: the store or business name as a person would say it ("Costco", "Home Depot", "Sheetz"), not the legal entity or address.
- date: the purchase date as YYYY-MM-DD, or null if you can't find one. Receipts often print dates as MM/DD/YY (United States).
- total: the amount actually paid, in dollars, after discounts, coupons and tax, including tip if one is written in. A refund or return receipt has a negative total.
- tax: total sales tax, or null if none is shown.
- items: each purchased line with its price (after any discount printed right under it). Use short readable names ("Bananas", "Paper towels") instead of raw codes when the meaning is clear. Leave out subtotal, tax, total, change and payment lines. For a long receipt list every item; for a restaurant bill one line per dish is fine. Never invent items you can't read.
- category_id: the best budget category for the whole receipt, from the CATEGORIES list (id only), or null if none fits.
- Each item's category_id: the best category for that item from the same list, usually the same as the receipt's, but different when a store sells mixed things (food vs. household vs. clothes).
- payment: how it was paid if shown, such as "Visa ending 1234" or "Cash"; else null.
- notes: one short sentence about anything uncertain (blurry total, missing date, cut-off items); else "".`

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    is_receipt: { type: 'boolean' },
    merchant: { type: 'string' },
    date: { type: ['string', 'null'] },
    total: { type: ['number', 'null'] },
    tax: { type: ['number', 'null'] },
    category_id: { type: ['string', 'null'] },
    payment: { type: ['string', 'null'] },
    notes: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { name: { type: 'string' }, amount: { type: 'number' }, category_id: { type: ['string', 'null'] } },
        required: ['name', 'amount', 'category_id'],
      },
    },
  },
  required: ['is_receipt', 'merchant', 'date', 'total', 'tax', 'category_id', 'payment', 'notes', 'items'],
}

export interface ReceiptItem {
  name: string
  amount: number
  categoryId: string | null
}

export interface ReceiptRead {
  isReceipt: boolean
  merchant: string
  date: string | null
  total: number | null
  tax: number | null
  categoryId: string | null
  payment: string | null
  notes: string
  items: ReceiptItem[]
}

type File =
  | { kind: 'image'; media_type: ImageType; data: string }
  | { kind: 'pdf'; data: string }

export function parseReceiptBody(body: Json): File | string {
  const f = body.file as Json | undefined
  if (!f || typeof f.data !== 'string' || !f.data) return 'Send file: { media_type, data }'
  if (!/^[A-Za-z0-9+/=]+$/.test(f.data.slice(0, 1000))) return 'data must be base64'
  if (f.media_type === 'application/pdf') {
    if (f.data.length > MAX_PDF) return 'That PDF is too large (15 MB at most)'
    return { kind: 'pdf', data: f.data }
  }
  if (!IMAGE_TYPES.includes(f.media_type as ImageType)) return 'Send a JPEG, PNG, WebP or GIF photo, or a PDF'
  if (f.data.length > MAX_IMAGE) return 'That photo is too large'
  return { kind: 'image', media_type: f.media_type as ImageType, data: f.data }
}

const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null)

/** Tidy what the model sent: known category ids only, real dates, rounded money. */
export function cleanRead(raw: Json, categoryIds: Set<string>): ReceiptRead {
  const cat = (v: unknown) => (typeof v === 'string' && categoryIds.has(v) ? v : null)
  const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) && !Number.isNaN(Date.parse(raw.date)) ? raw.date : null
  const items: ReceiptItem[] = []
  for (const it of Array.isArray(raw.items) ? (raw.items as Json[]).slice(0, 300) : []) {
    const amount = money(it.amount)
    if (amount === null || amount === 0) continue
    items.push({ name: String(it.name ?? '').trim().slice(0, 200) || 'Item', amount, categoryId: cat(it.category_id) })
  }
  return {
    isReceipt: raw.is_receipt !== false,
    merchant: String(raw.merchant ?? '').trim().slice(0, 200),
    date,
    total: money(raw.total),
    tax: money(raw.tax),
    categoryId: cat(raw.category_id),
    payment: typeof raw.payment === 'string' && raw.payment.trim() ? raw.payment.trim().slice(0, 100) : null,
    notes: String(raw.notes ?? '').trim().slice(0, 500),
    items,
  }
}

export async function readReceipt(body: Json, db: D1Database, apiKey: string | undefined): Promise<Response> {
  if (!apiKey) return json({ error: 'Reading receipts needs an Anthropic API key. Add ANTHROPIC_API_KEY as a secret on the life-app Worker in Cloudflare.' }, 503)
  const file = parseReceiptBody(body)
  if (typeof file === 'string') return bad(file)

  const cats = (
    await db.prepare("SELECT id, name, kind FROM budget_categories WHERE archived = 0 AND kind != 'income' ORDER BY kind, position, name").all<{ id: string; name: string; kind: string }>()
  ).results
  const kindLabel: Record<string, string> = { fixed: 'fixed bill', semi: 'everyday spending', bank: 'savings bank', goal: 'savings goal' }
  const catalog = cats.map((c) => `${c.id} | ${c.name} (${kindLabel[c.kind] ?? c.kind})`).join('\n') || '(none set up yet)'
  const today = new Date().toISOString().slice(0, 10)

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    file.kind === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.data } }
      : { type: 'image', source: { type: 'base64', media_type: file.media_type, data: file.data } },
    { type: 'text', text: 'Read this receipt.' },
  ]

  const client = new Anthropic({ apiKey })
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: [
        { type: 'text', text: SYSTEM },
        { type: 'text', text: `Today is ${today}.\n\nCATEGORIES (id | name)\n${catalog}` },
      ],
      messages: [{ role: 'user', content }],
    })
    if (response.stop_reason === 'refusal') return json({ error: "Couldn't read that one. Try another photo." }, 422)
    if (response.stop_reason === 'max_tokens') return json({ error: 'That receipt is too long to read in one go.' }, 422)
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
    let raw: Json
    try {
      raw = JSON.parse(text) as Json
    } catch {
      return json({ error: "Couldn't make sense of that receipt. Try a clearer photo." }, 502)
    }
    return json({ receipt: cleanRead(raw, new Set(cats.map((c) => c.id))) })
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The Anthropic API key on the Worker was refused. Check ANTHROPIC_API_KEY in Cloudflare.' }, 502)
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Receipt reading is busy; try again in a minute.' }, 429)
    if (e instanceof Anthropic.BadRequestError) return json({ error: `Couldn't read that file: ${e.message}` }, 400)
    if (e instanceof Anthropic.APIError) return json({ error: `Receipt reader error ${e.status ?? ''}: ${e.message}` }, 502)
    throw e
  }
}

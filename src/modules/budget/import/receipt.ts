import { preparePhoto } from '../../../core/photo'

/** What the server read off a receipt (see worker/receiptAi.ts). */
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

const MAX_PDF_BYTES = 15 * 1024 * 1024

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

/**
 * Turn the chosen file into what the server takes. Photos are shrunk in the browser first (receipts are
 * long and full of small print, so they keep more pixels than other photos); PDFs go as they are.
 */
export async function prepareReceipt(f: File): Promise<{ file: { media_type: string; data: string }; preview?: string }> {
  if (isPdf(f)) {
    if (f.size > MAX_PDF_BYTES) throw new Error('That PDF is over 15 MB.')
    return { file: { media_type: 'application/pdf', data: toBase64(await f.arrayBuffer()) } }
  }
  try {
    const p = await preparePhoto(f, 2576, 0.85)
    return { file: { media_type: p.media_type, data: p.data }, preview: p.preview }
  } catch {
    throw new Error(
      /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name)
        ? "This browser can't open HEIC photos. Pick it from your phone's photo library, or save it as a JPEG first."
        : "Couldn't open that photo.",
    )
  }
}

export async function readReceipt(file: { media_type: string; data: string }): Promise<ReceiptRead> {
  const r = await fetch('/api/budget/receipt', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ file }),
  })
  const j = (await r.json().catch(() => ({}))) as { receipt?: ReceiptRead; error?: string }
  if (!r.ok || !j.receipt) throw new Error(j.error ?? `Couldn't read the receipt (${r.status})`)
  return j.receipt
}

const cents = (n: number) => Math.round(n * 100)

/**
 * Split a receipt's total across categories by its items: each category gets its items' share of the
 * total, so tax, discounts and tip spread in proportion and the parts add up to the total exactly.
 * Items with no category go to `fallback`. Returns one entry when there's nothing to split.
 */
export function splitTotal(total: number, items: { amount: number; categoryId: string | null }[], fallback: string): { categoryId: string; amount: number }[] {
  const sums = new Map<string, number>()
  for (const it of items) {
    const k = it.categoryId || fallback
    sums.set(k, (sums.get(k) ?? 0) + cents(it.amount))
  }
  const base = [...sums.values()].reduce((a, b) => a + b, 0)
  const parts = [...sums.entries()].filter(([, v]) => v !== 0)
  if (parts.length <= 1 || base === 0 || Math.sign(base) !== Math.sign(total)) return [{ categoryId: parts[0]?.[0] ?? fallback, amount: total }]
  // Biggest first, so the rounding remainder lands on the largest part.
  parts.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  const totalCents = cents(total)
  const out = parts.map(([categoryId, v]) => ({ categoryId, c: Math.round((v / base) * totalCents) }))
  out[0].c += totalCents - out.reduce((a, p) => a + p.c, 0)
  return out.map((p) => ({ categoryId: p.categoryId, amount: p.c / 100 }))
}

import { readFileSync } from 'node:fs'
import { expect, type APIRequestContext } from '@playwright/test'

/** Replace the whole budget with a made-up fixture from e2e/fixtures. */
export async function loadBudget(request: APIRequestContext, name = 'budget') {
  const data = JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
  const r = await request.post('/api/budget/restore', { data: { data } })
  expect(r.ok(), await r.text()).toBeTruthy()
}

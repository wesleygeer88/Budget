import { expect, test } from './app'

test('Quick add asks before closing, however soon after typing the press comes', async ({ page, isMobile }) => {
  await page.goto('/tasks/inbox')
  await expect(page.getByRole('heading', { name: 'Inbox' }).first()).toBeVisible()
  if (isMobile) await page.getByRole('button', { name: /^(Add task|\+ Add)$/ }).click()
  else await page.keyboard.press('q')
  await expect(page.getByRole('dialog', { name: 'Quick add' })).toBeVisible()
  // Typing and pressing next to the window without a pause, like a busy phone can make it.
  await page.evaluate(async () => {
    const name = document.querySelector<HTMLInputElement>('.quick-add input')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Ask about the roof')
    name.dispatchEvent(new Event('input', { bubbles: true }))
    for (let i = 0; i < 20; i++) await Promise.resolve()
    document.querySelector('.dialog-backdrop.top')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  })
  await expect(page.getByRole('alertdialog', { name: 'Close without saving?' })).toBeVisible()
})

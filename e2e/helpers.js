import { expect } from '@playwright/test';

// Pins "today" to Monday 02/11/2026 in Dublin, so the November timetable checks don't depend on the real date.
export const TODAY = '2026-11-02';
export async function open(page, path = '/?mock') {
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.clock.setFixedTime(new Date(TODAY + 'T10:00:00Z'));
  await page.goto(path);
  await expect(page.locator('#who')).toHaveText('Artur (admin)');
  return errs;
}
export const helpers = page => ({
  btn: t => page.getByRole('button', { name: t, exact: true }),
  list: () => page.locator('#list'),
  submit: () => page.locator('form button[type=submit]').first().click(),
  type: t => page.selectOption('#f-type', t),
  on: v => page.fill('#f-date', v),
  fillBlock: async (blk, o) => { for (const [k, v] of Object.entries(o)) await blk.locator('.b-' + k).fill(v); },
  fillEx: async (blk, o) => { for (const [k, v] of Object.entries(o)) await blk.locator('.x-' + k).fill(v); },
  swap: () => page.evaluate(() => window.ulrcDev.swap()),   // the admin Artur becomes the member Sean, and back
  // Settings is its own page: the button says Settings to open it and Menu to go back to the sessions
  settings: async () => { if (await page.locator('#menubtn').textContent() === 'Settings') await page.click('#menubtn'); await expect(page.locator('#menu')).toBeVisible(); },
  home: async () => { if (await page.locator('#menubtn').textContent() === 'Menu') await page.click('#menubtn'); await expect(page.locator('#main')).toBeVisible(); }
});

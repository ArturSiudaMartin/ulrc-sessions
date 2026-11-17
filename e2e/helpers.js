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
// The real app: the project refuses a quick burst of about 30 logins (it protects against password guessing), so the tests wait and press again.
export async function press(page, name) {
  for (let i = 0; i < 30; i++) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('#auth [type=submit]:disabled'));   // the server has answered
    const err = page.locator('#a-err');
    if (!(await err.isVisible()) || !/Too many tries/.test(await err.textContent())) return;
    await page.waitForTimeout(1000);
  }
}
export async function logIn(page, who, password, remember = true) {   // who: { first, last }
  await page.goto('/');
  await page.fill('#a-first', who.first); await page.fill('#a-last', who.last); await page.fill('#a-pass', password); await page.setChecked('#a-remember', remember); await press(page, 'Log in');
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
  settings: async () => { if (await page.locator('#menubtn').isEnabled()) await page.click('#menubtn'); await expect(page.locator('#menubtn')).toHaveAttribute('aria-current', 'page'); },   // a member's Settings is empty on test data, so the button says where we are
  home: async () => { if (await page.locator('#homebtn').isEnabled()) await page.click('#homebtn'); await expect(page.locator('#main')).toBeVisible(); }
});

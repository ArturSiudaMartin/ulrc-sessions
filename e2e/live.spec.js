// Live updates in the real app against the Supabase TEST project: what one person changes shows on another person's
// page without reloading, but never wipes a form someone is filling in. Everything made here is removed at the end.
import { test, expect } from '@playwright/test';
import { run, keeper, member, tidy, day } from '../db/helpers.js';
import { logIn } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.afterAll(tidy);
const btn = (page, t) => page.getByRole('button', { name: t, exact: true });
const LIVE = { timeout: 15000 };   // a change reaches other pages within a second or two

test('changes show on everyone\'s page without reloading, and never wipe a form', async ({ browser }, info) => {
  const t = info.project.name[0], note = `test ${run} ${t} live`;
  await keeper();
  const [A, M] = await Promise.all([member(t + 'liveadm', true), member(t + 'livemem')]);
  const page = async () => (await browser.newContext()).newPage();
  const [adm, mem] = await Promise.all([page(), page()]);
  await logIn(adm, A, A.password); await logIn(mem, M, M.password);
  await expect(adm.locator('#admin')).toBeVisible(); await expect(mem.locator('#main')).toBeVisible();
  const card = p => p.locator('.sess', { hasText: note });

  // an admin adds a session: the member's page shows it
  await btn(adm, 'Add session').click();
  await adm.fill('#f-date', day(8)); await adm.fill('#f-time', t === 'a' ? '07:10' : '07:11'); await adm.selectOption('#f-type', 'run'); await adm.fill('#f-note', note);
  await adm.locator('#admin form').getByRole('button', { name: 'Save' }).click(); await expect(card(adm)).toHaveCount(1);
  await expect(card(mem)).toHaveCount(1, LIVE);

  // the member joins: the admin's page shows their name and the count
  await card(mem).getByRole('button', { name: 'Join', exact: true }).click(); await expect(card(mem)).toContainText('1 going');
  await expect(card(adm)).toContainText('1 going', LIVE); await expect(card(adm).locator('.names')).toContainText(`Test ${run} ${t}livemem`);

  // the admin is filling in a form when the member leaves: the form and what's typed stay, the change waits
  await btn(adm, 'Add session').click(); await adm.fill('#f-time', '19:45'); await adm.fill('#f-note', 'half typed');
  await card(mem).getByRole('button', { name: 'Leave', exact: true }).click(); await expect(card(mem)).toContainText('0 going');
  await adm.waitForTimeout(4000);                                                         // long enough for a live update to have arrived
  await expect(adm.locator('#f-time')).toHaveValue('19:45'); await expect(adm.locator('#f-note')).toHaveValue('half typed');
  await expect(card(adm)).toContainText('1 going');                                       // not redrawn yet
  await btn(adm, 'Cancel').click();
  await expect(card(adm)).toContainText('0 going', LIVE);                                 // shown once the form is closed
});

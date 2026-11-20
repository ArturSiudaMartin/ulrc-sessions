// The tracker in the real app against the Supabase TEST project and the TEST COPY of the men's sheet: a men's squad admin
// adds what they did on a session, and it lands in their tab of the sheet; changing it and removing it update the sheet too.
// Everything made here is removed at the end.
import { test, expect } from '@playwright/test';
import { server, run, ok, keeper, member, tidy } from '../db/helpers.js';
import { cell, google, MEN, WHITE, GREEN, copyTab } from '../db/google.js';
import { logIn } from './helpers.js';

test.describe.configure({ mode: 'serial' });
let dropTab;
test.afterAll(async () => { if (dropTab) await dropTab(); await tidy(); });
const SLOW = { timeout: 20000 };   // the server function writes the sheet, which takes a few seconds

test('add to tracker puts the km in the sheet, and changes and removal follow', async ({ page }, info) => {
  const t = info.project.name[0], tab = `Test ${run} ${t}trk`;   // their tab is named after them
  await keeper();
  dropTab = await copyTab(tab);
  const A = await member(t + 'trk');                                                   // a member of the squad, not an admin
  await ok(server.from('profiles').update({ squad: 'men' }).eq('id', A.id));
  const [s] = await ok(server.from('sessions').insert({ day: '2026-11-03', start_time: '06:00', type: 'erg', row_limit: 20, note: `test ${run} ${t} tracker` }).select('id'));
  await ok(server.from('signups').insert({ session_id: s.id, member: A.id }));
  await logIn(page, A, A.password); await expect(page.locator('#main')).toBeVisible();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  const card = page.locator('.sess', { hasText: `test ${run} ${t} tracker` });

  await card.getByRole('button', { name: 'Add to mileage tracker' }).click();
  await expect(page.locator('#k-time')).toHaveCount(0);                                 // a tab in the men's sheet: no time
  await page.fill('#k-m', '6.001'); await page.getByRole('button', { name: 'Save', exact: true }).click();   // km
  await expect(card.locator('.trk p').first()).toHaveText('In the tracker: 6.1 km erg', SLOW);
  expect(await card.locator('.trk').innerText()).not.toContain('Not in the spreadsheet');
  expect(await cell(MEN, tab, 'H7')).toEqual({ value: 6.1, colour: WHITE });          // Tuesday AM says "Weights", so the PM

  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.selectOption('#k-kind', 'bike'); await page.fill('#k-m', '10'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card.locator('.trk p').first()).toHaveText('In the tracker: 5 km bike', SLOW);
  expect(await cell(MEN, tab, 'H7')).toEqual({ value: 5, colour: GREEN });

  await card.getByRole('button', { name: 'Edit', exact: true }).click(); await page.getByRole('button', { name: 'Remove from tracker' }).click();
  await expect(card.getByRole('button', { name: 'Add to mileage tracker' })).toBeVisible(SLOW);
  expect(await cell(MEN, tab, 'H7')).toEqual({ value: '', colour: WHITE });
  expect(await ok(server.from('tracker_entries').select('id').eq('member', A.id))).toEqual([]);

  // the Tracker page reads the test copies of the erg and men's sheets
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  const tr = page.locator('#tracker');
  await expect(tr).toContainText('No erg sessions with your name in the spreadsheet yet.', SLOW);   // their name isn't in the erg sheet: no one else's pieces
  await expect(tr.locator('[data-erg]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Mileage tracker' }).click();
  const gid = (await google(MEN, 'GET', '?fields=sheets.properties(title,sheetId)')).sheets.find(s => s.properties.title === tab).properties.sheetId;
  await expect(tr.getByRole('link', { name: 'Spreadsheet' })).toHaveAttribute('href', `https://docs.google.com/spreadsheets/d/${MEN}/edit#gid=${gid}`, SLOW);   // their own tab
  // the newest week is picked; the copy still gets this week's km from Artur's own sheet, so it can be newer than the weeks as copied
  await expect(tr.locator('#t-week option', { hasText: 'Week 10, from 9/11 (November)' })).toHaveCount(1, SLOW);
  await expect(tr.locator('#t-week option:checked')).toHaveText(await tr.locator('#t-week option').first().innerText());
  await expect(tr.locator('table').nth(1).locator('tbody tr').first()).toContainText('Artur');
});

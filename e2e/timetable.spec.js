// Uploading, checking, correcting and deleting the monthly training timetable, in the Menu.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { open, helpers } from './helpers.js';

test('upload the timetable PDF, check and correct it, save, use it in Add session', async ({ page }) => {
  const errs = await open(page);
  const { btn, settings, home, on } = helpers(page);
  const msg = page.locator('#t-msg'), day = iso => page.locator(`fieldset[data-day="${iso}"]`), tt = page.locator('#f-tt');
  await settings();
  const saved = page.locator('#menu .adm li', { hasText: 'November 2026' });
  await expect(saved).toHaveCount(1);
  // delete, with a second tap
  await saved.getByRole('button', { name: 'Delete' }).click(); await saved.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(saved).toHaveCount(0);
  await home(); await btn('Add session').click(); await on('2026-11-04'); await expect(tt).toContainText('nothing for 04/11/2026'); await btn('Cancel').click();
  await settings();
  // the month and year are confirmed first
  await expect(page.locator('#t-mon')).toHaveValue('11'); await expect(page.locator('#t-year')).toHaveValue('2026');
  await page.selectOption('#t-mon', '10');
  await page.setInputFiles('#t-file', path.resolve('reference/Nov_26.pdf'));
  await expect(msg).toHaveText('Nov_26.pdf looks like the timetable for November 2026, not October 2026. Pick the right month above, or the right file.', { timeout: 20000 });
  await page.setInputFiles('#t-file', path.resolve('reference/samples/gym1.pdf'));
  await expect(msg).toContainText('No timetable was found in gym1.pdf', { timeout: 20000 });
  await page.selectOption('#t-mon', '11');
  await page.setInputFiles('#t-file', path.resolve('reference/Nov_26.pdf'));
  await expect(page.locator('form[data-kind=tt] fieldset')).toHaveCount(28, { timeout: 20000 });
  // what was read, day by day
  const mon = day('2026-11-02').locator('.tte');
  await expect(day('2026-11-02').locator('legend')).toHaveText('Monday 02/11/2026');
  expect(await mon.evaluate(el => ['type', 'label', 'n', 'piece', 'rest', 'rate', 'notes'].map(k => el.querySelector('.t-' + k).value))).toEqual(['erg', 'Ergo', '8', '500m', '5min', 'RP', 'Distance: 16k']);
  await expect(day('2026-11-08')).toContainText('Off');
  await expect(day('2026-11-03').locator('.tte')).toHaveCount(2);
  await expect(day('2026-11-03').locator('.tte').nth(1).locator('.t-plan')).toHaveValue('GYM 1');
  await expect(mon.locator('.t-sum')).toContainText('Ergo8 x 500m, 5min Rest, Rate RP'); await expect(mon.locator('.t-fields')).toBeHidden();   // one line per session
  // corrections: change a rate, add a session on a day off, remove one, and a missing name is refused
  await mon.getByRole('button', { name: 'Change' }).click(); await mon.locator('.t-rate').fill('28');
  await day('2026-11-08').getByRole('button', { name: 'Add a session' }).click();
  const sun = day('2026-11-08').locator('.tte');
  await expect(mon.locator('.t-rate')).toHaveValue('28');                               // adding keeps what was typed
  await sun.locator('.t-type').selectOption('run'); await expect(sun.locator('.t-erg').first()).toBeHidden();
  await sun.locator('.t-label').fill('Run'); await sun.locator('.t-note').fill('Easy run');
  await day('2026-11-03').locator('.tte').nth(1).getByRole('button', { name: 'Remove' }).click();
  await mon.locator('.t-label').fill('');
  await btn('Save timetable').click(); await expect(page.locator('#t-err')).toHaveText('Check 02/11/2026: each session needs a name, such as Ergo or GYM 1.');
  await mon.locator('.t-label').fill('Ergo');
  await btn('Save timetable').click();
  await expect(msg).toHaveText('Saved the November 2026 timetable. It now shows in Add session for those dates.');
  await expect(saved).toHaveCount(1);
  // the saved timetable in Add session
  await home(); await btn('Add session').click();
  await on('2026-11-02'); await expect(tt).toContainText('8 x 500m, 5min Rest, Rate 28');
  await on('2026-11-08'); await expect(tt).toContainText('Easy run');
  await on('2026-11-03'); await expect(tt.getByRole('button', { name: 'Use this' })).toHaveCount(1);
  await btn('Cancel').click();
  await expect(page.locator('#wod')).toContainText('Rate 28');                          // today's timetable erg on the home screen
  // check again shows what was saved
  await settings(); await saved.getByRole('button', { name: 'Check again' }).click();
  await expect(day('2026-11-02').locator('.t-rate')).toHaveValue('28');
  await expect(page.locator('form[data-kind=tt]')).toContainText('Saving replaces the November 2026 timetable already saved.');
  await btn('Cancel').click(); await expect(page.locator('form[data-kind=tt]')).toHaveCount(0);
  expect(errs).toEqual([]);
});

test('members see no timetable controls', async ({ page }) => {
  await open(page);
  const { swap, settings } = helpers(page);
  await swap(); await settings();
  await expect(page.locator('#menu')).not.toContainText('Timetables');
  await expect(page.locator('#t-file')).toHaveCount(0);
});

// Port of reference/tests/imp.js: reading plans from the sample PDF, Excel and CSV files in a real browser.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { open, helpers } from './helpers.js';

const sample = f => path.resolve('reference/samples', f);

test('plan file reader', async ({ page }) => {
  const errs = await open(page);
  const { btn, swap, settings, home, submit } = helpers(page);
  const msg = page.locator('#f-pmsg'), adm = page.locator('#menu');
  const cancel = async () => { if (await page.locator('form').count()) await btn('Cancel').click(); };
  const addPlan = async () => { await cancel(); await btn('Add plan').click(); };
  const pick = async f => { await page.setInputFiles('#f-pfile', sample(f)); await expect(msg).not.toHaveText(/^Reading/, { timeout: 20000 }); };
  const rows = (keys = ['name', 'sets', 'reps']) => page.locator('.blk').evaluateAll((els, k) => els.map(e => k.map(x => e.querySelector('.x-' + x).value).join('|')), keys);
  const groups = (keys = ['name', 'sets', 'reps']) => page.locator('.pgrp').evaluateAll((gs, k) => gs.map(g => ({ name: g.querySelector('.p-name').value,
    rows: [...g.querySelectorAll('.blk')].map(e => k.map(x => e.querySelector('.x-' + x).value).join('|')) })), keys);
  const pickMany = async (f, keys) => { await addPlan(); await page.setInputFiles('#f-pfile', sample(f)); await page.waitForSelector('.pgrp', { timeout: 20000 }); return groups(keys); };
  await settings();

  const out = {};
  for (const f of ['gym1.pdf', 'gym2.pdf', 'gym3.xlsx', 'gym4.csv', 'empty.pdf', 'broken.pdf']) {
    await addPlan(); await pick(f);
    out[f] = { msg: await msg.textContent(), rows: await rows(), name: await page.inputValue('#f-pname') };
  }
  expect(out['gym1.pdf'].rows).toEqual(['Back squat|4|6', 'Bench press|4|8', 'Romanian deadlift|3|10', 'Pull-ups|3|AMRAP']);
  expect([out['gym1.pdf'].name, out['gym3.xlsx'].name, out['gym4.csv'].name]).toEqual(['GYM 1 - Strength', 'GYM 3', 'gym4']);
  expect(out['gym2.pdf'].rows).toEqual(['Deadlift|5|5', 'Bulgarian split squat|3|8-10', 'Plank|3|30s']);
  expect(out['gym3.xlsx'].rows).toEqual(['Leg press|4|12', 'Hip thrust|3|10', 'Calf raise|3|15']);
  expect(out['gym4.csv'].rows).toEqual(['Goblet squat|3|12', 'Push-up|3|15', 'Face pull|3|15']);
  expect(out['empty.pdf'].msg).toMatch(/^No exercises/); expect(out['broken.pdf'].msg).toMatch(/^Could not read/);

  // typed rows are kept and the file rows are added after them; the typed plan name is not replaced
  await addPlan(); await page.fill('#f-pname', 'My plan'); await page.fill('.x-name', 'Dips'); await page.fill('.x-sets', '3'); await page.fill('.x-reps', '10');
  await pick('gym4.csv');
  expect(await rows()).toEqual(['Dips|3|10', 'Goblet squat|3|12', 'Push-up|3|15', 'Face pull|3|15']); expect(await page.inputValue('#f-pname')).toBe('My plan');
  await btn('Save plan').click(); await expect(adm).toContainText('My plan');

  // several plans in one file
  expect(await pickMany('both.pdf')).toEqual([{ name: 'GYM 1', rows: ['Back squat|4|6', 'Bench press|4|8'] }, { name: 'GYM 2', rows: ['Deadlift|5|5', 'Pull-ups|3|AMRAP', 'Plank|3|30s'] }]);
  expect(await pickMany('lines3.pdf')).toEqual([{ name: 'Day 1', rows: ['Squat|4|8', 'Lunge|3|10'] }, { name: 'Day 2', rows: ['Bench press|4|6', 'Row|4|8'] }, { name: 'Day 3 - Full body', rows: ['Clean|5|3'] }]);
  expect(await pickMany('two.xlsx')).toEqual([{ name: 'GYM 1', rows: ['Leg press|4|12', 'Hip thrust|3|10'] }, { name: 'GYM 2', rows: ['Overhead press|4|8', 'Lat pulldown|3|12'] }]);
  expect(await pickMany('two.csv')).toEqual([{ name: 'GYM 1', rows: ['Goblet squat|3|12', 'Push-up|3|15'] }, { name: 'GYM 2', rows: ['Face pull|3|15', 'Curl|3|12'] }]);

  // leave one out, a missing name is refused, then save all
  await pickMany('lines3.pdf');
  await page.locator('.pgrp').nth(2).getByRole('button', { name: 'Leave this plan out' }).click(); expect((await groups()).length).toBe(2);
  await page.locator('.pgrp').nth(0).locator('.p-name').fill(''); await btn('Save these plans').click();
  await expect(page.locator('#f-err')).toContainText('Plan 1'); await expect(page.locator('#f-err')).toContainText('name');
  await page.locator('.pgrp').nth(0).locator('.p-name').fill('Legs day'); await page.locator('.pgrp').nth(1).getByRole('button', { name: 'Add exercise' }).click();
  await page.locator('.pgrp').nth(1).locator('.blk').nth(2).locator('.x-name').fill('Dips');
  await btn('Save these plans').click();
  await expect(adm).toContainText('Legs day'); await expect(adm).toContainText('Day 2'); await expect(adm).not.toContainText('Day 3'); await expect(page.locator('.pgrp')).toHaveCount(0);

  // a typed plan is kept as its own plan in the list; duplicate name warning
  await addPlan(); await page.fill('#f-pname', 'Extra'); await page.fill('.x-name', 'Shrug'); await page.fill('.x-sets', '3'); await page.fill('.x-reps', '12');
  await page.setInputFiles('#f-pfile', sample('lines3.pdf')); await page.waitForSelector('.pgrp');
  const g2 = await groups(); expect(g2.map(g => g.name)).toEqual(['Extra', 'Day 1', 'Day 2', 'Day 3 - Full body']); expect(g2[0].rows).toEqual(['Shrug|3|12']);
  await expect(page.locator('form')).toContainText('A plan called Day 2 already exists');
  // leaving every plan out closes the form
  for (let i = 0; i < 4; i++) await page.locator('.pgrp').nth(0).getByRole('button', { name: 'Leave this plan out' }).click();
  await expect(page.locator('form')).toHaveCount(0);

  // editing an existing plan with a multi-plan file does not split it
  await adm.getByRole('button', { name: 'Edit', exact: true }).first().click(); await pick('two.csv');
  await expect(msg).toContainText('use Add plan instead');

  // split by day, with coach's notes
  const N = ['name', 'sets', 'reps', 'notes'];
  expect(await pickMany('days.pdf', N)).toEqual([{ name: 'Tuesday', rows: ['Back squat|4|6|Keep chest up', 'Bench press|4|8|', 'Pull-ups|3|AMRAP|Full range'] }, { name: 'Thursday', rows: ['Deadlift|5|5|Brace hard', 'Plank|3|30s|'] }]);
  expect(await pickMany('dayslines.pdf', N)).toEqual([{ name: 'Tuesday', rows: ['Squat|4|8|keep chest up', 'Lunge|3|10|each leg', 'Calf raise|3|15|'] }, { name: 'Thursday', rows: ['Bench|4|6|'] }]);
  expect(await pickMany('daycol.xlsx', N)).toEqual([{ name: 'Tuesday', rows: ['Leg press|4|12|Slow down', 'Hip thrust|3|10|'] }, { name: 'Thursday', rows: ['Overhead press|4|8|Strict', 'Lat pulldown|3|12|'] }]);
  expect(await pickMany('daysheets.xlsx', N)).toEqual([{ name: 'Tuesday', rows: ['Front squat|4|6|Elbows up'] }, { name: 'Thursday', rows: ['Row|4|10|'] }]);
  const GYM = [{ name: 'Tuesday', rows: ['Barbell back squat|3|5|Brace trunk. Controlled depth.', 'Dumbbell bench press|3|5|Press smoothly. Stable shoulders.', 'Supported one-arm dumbbell row|3|5|Per side. Keep trunk still. No twisting.'] },
    { name: 'Thursday', rows: ['Barbell deadlift from floor|3|5|Bar close. Reset each rep.', 'Dumbbell split squat|3|5|Per leg. Feet planted. Controlled depth.', 'Standing dumbbell overhead press|3|5|Brace trunk. Avoid leaning back.'] }];
  expect(await pickMany('real_gym.xlsx', N)).toEqual(GYM);
  // the club's real programme, as listed in the brief's appendix
  expect(await pickMany('../Gym_Nov_6_weeks.xlsx', N)).toEqual(GYM);
  await btn('Save these plans').click();

  // members see the note beside the exercise on a weights session
  await home(); await btn('Add session').click(); await page.selectOption('#f-type', 'weights'); await page.selectOption('#f-plan', { label: 'Tuesday' }); await page.fill('#f-time', '18:00'); await submit();
  await swap(); const vis = await page.locator('#list').textContent(); await swap();
  expect(vis.includes('Barbell back squat') && vis.includes('Brace trunk. Controlled depth.') && vis.includes('3 x 5')).toBe(true);
  expect(vis.includes('Front squat')).toBe(false);
  expect(errs).toEqual([]);
});

test('files over 10 MB get a plain message', async ({ page }) => {
  await open(page);
  const { btn, settings } = helpers(page);
  await settings(); await btn('Add plan').click();
  await page.setInputFiles('#f-pfile', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10e6 + 1) });
  await expect(page.locator('#f-pmsg')).toHaveText('That file is over 10 MB. Pick a smaller one.');
});

test('a reader that cannot load says so', async ({ page }) => {
  await open(page);
  const { btn, settings } = helpers(page);
  await page.route(/xlsx/, r => r.abort());
  await settings(); await btn('Add plan').click(); await page.setInputFiles('#f-pfile', sample('gym3.xlsx'));
  await expect(page.locator('#f-pmsg')).toHaveText('The file reader could not load. Check your connection and try again.');
});

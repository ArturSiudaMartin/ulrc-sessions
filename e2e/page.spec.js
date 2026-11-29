// Port of reference/tests/run.js. The example-session buttons are gone from the app, so examples come from ?examples instead.
import { test, expect } from '@playwright/test';
import { open, helpers, TODAY } from './helpers.js';

test('sessions, pieces, plans and the timetable in admin and member view', async ({ page }) => {
  test.slow();   // one long walk through the whole app (about 500 steps): on the iPhone engine beside another test it can pass 2 minutes
  const errs = await open(page);
  const { btn, list, submit, type, on, fillBlock, fillEx, swap, settings, home } = helpers(page);
  const wod = page.locator('#wod'), adm = page.locator('#admin'), plans = page.locator('#menu'), err = page.locator('#f-err'), tt = page.locator('#f-tt');
  const editFirst = async () => { await btn('Manage').first().click(); await btn('Edit session').click(); };   // admins: Manage opens Add someone, Edit session and Delete session
  const sel = () => page.locator('#f-plan option:checked');
  const planOpts = () => page.locator('#f-plan option').allTextContents();
  const pickPlan = async name => page.selectOption('#f-plan', { label: name });
  const card = t => page.locator('.sess', { hasText: t });

  await expect(list()).toContainText('No sessions yet.');
  await expect(list()).not.toContainText('Use Admin view');
  await expect(adm).toBeVisible(); await expect(page.locator('#adminbtn')).toHaveCount(0);   // admins always see the admin controls
  await settings(); await expect(page.locator('#main')).toBeHidden();                 // Settings is its own page
  await home(); await expect(page.locator('#menu')).toBeHidden();
  // three pages, always a button for each: the one you're on is green and can't be tapped
  const nav = () => page.locator('.btns button:visible'), tr = page.locator('#tracker');
  const onPage = async name => { await expect(page.locator('.btns [aria-current=page]')).toHaveText(name); await expect(btn(name)).toBeDisabled();
    await expect(btn(name)).toHaveCSS('background-color', 'rgb(20, 83, 45)'); await expect(page.locator('.btns button:visible:enabled')).toHaveCount((await nav().count()) - 1); };
  await expect(nav()).toHaveText(['Menu', 'Tracker', 'Settings']); await onPage('Menu');
  await btn('Tracker').click(); await expect(nav()).toHaveText(['Menu', 'Tracker', 'Settings']); await onPage('Tracker');
  await expect(tr).toBeVisible(); await expect(page.locator('#main')).toBeHidden(); await expect(page.locator('#menu')).toBeHidden();
  await expect(tr.locator('[data-ttab]')).toHaveText(['Erg rankings', 'Mileage tracker']);   // two tabs across the top
  await expect(btn('Erg rankings')).toHaveAttribute('aria-pressed', 'true'); await expect(tr).toContainText('Week 10: 3x18mins');
  // your pieces over the last 3 weeks, from the erg sheet's Attendance page, above the rankings; the season under it
  const att = tr.locator('#t-att'); await expect(att.locator('.big')).toHaveText('93% 6.5/7 pieces');
  await expect(att).toContainText('Rank 2 of 3 in the squad'); await expect(att).toContainText('Whole season: 96% (24/25 (trialing for 4))');
  expect((await att.boundingBox()).y).toBeLessThan((await tr.locator('#t-erg-month').boundingBox()).y);
  await btn('Mileage tracker').click(); await expect(btn('Mileage tracker')).toHaveAttribute('aria-pressed', 'true'); await expect(tr).toContainText('Weekly mileage');
  await btn('Settings').click(); await onPage('Settings'); await expect(tr).toBeHidden();
  await btn('Menu').click(); await onPage('Menu'); await expect(page.locator('#main')).toBeVisible();
  await btn('Tracker').click(); await btn('Menu').click(); await expect(page.locator('#main')).toBeVisible();
  await swap(); await expect(nav()).toHaveText(['Menu', 'Settings']); await swap();          // only for admins in the men's squad, for now
  await page.evaluate(() => { window.ulrcDev.db.me = 'daniel'; return window.ulrcDev.refresh(); });   // an admin with no squad
  await expect(nav()).toHaveText(['Menu', 'Settings']); await page.evaluate(() => { window.ulrcDev.db.me = 'artur'; return window.ulrcDev.refresh(); });
  await expect(btn('Load example sessions')).toHaveCount(0); await expect(btn('Remove example sessions')).toHaveCount(0);

  // add a session through the form; the Add session button is gone while the form is open
  await btn('Add session').click(); await expect(btn('Add session')).toHaveCount(0);
  await btn('Cancel').click(); await expect(btn('Add session')).toBeVisible(); await btn('Add session').click();
  await on('2026-11-03'); await page.fill('#f-time', '6:45'); await type('run'); await expect(page.locator('#f-limit-wrap')).toBeHidden();
  await type('weights'); await expect(page.locator('#f-limit-wrap')).toBeVisible();
  await btn('Change').click(); await page.fill('#f-limit', '0'); await submit();
  await expect(err).toBeVisible(); await expect(err).toContainText('limit');
  await page.fill('#f-limit', '6'); await submit();
  await expect(page.locator('form')).toHaveCount(0); await expect(list()).toContainText('06:45'); await expect(list()).toContainText('0 of 6');
  await expect(btn('Add session')).toBeVisible();                                      // back once it's saved
  // no adding members on their behalf; delete with confirmation
  await expect(btn('Add member')).toHaveCount(0); await expect(page.locator('select[id^="add-"]')).toHaveCount(0);
  await btn('Manage').click(); await btn('Delete session').click(); await expect(btn('Confirm delete')).toBeVisible(); await btn('Cancel').click(); await expect(list()).toContainText('06:45');
  await btn('Delete session').click(); await btn('Confirm delete').click(); await expect(list()).toContainText('No sessions yet.');

  // Tank Technical: a type with a limit, which anyone can join whatever else they're in that time slot
  await open(page, '/?mock&examples');
  await btn('Add session').click(); await expect(page.locator('#f-type option')).toHaveText(['Erg', 'Weights', 'Run', 'Tank Technical']);
  await on('2026-11-02'); await page.fill('#f-time', '07:15'); await type('tank'); await expect(page.locator('#f-limit-wrap')).toBeVisible();
  await expect(page.locator('#f-limit-text')).toHaveText('8'); await type('erg'); await expect(page.locator('#f-limit-text')).toHaveText('20');   // the usual limit follows the type
  await type('tank'); await expect(page.locator('#f-limit-text')).toHaveText('8');
  await expect(page.locator('#f-pieces')).toBeHidden(); await btn('Change').click(); await page.fill('#f-limit', '6'); await submit();
  await expect(page.locator('form')).toHaveCount(0);
  const tank = list().locator('.sess', { hasText: 'Tank Technical' });
  await expect(tank).toContainText('07:15'); await expect(tank).toContainText('0 of 6'); await expect(tank.locator('.note')).toHaveCount(0);
  await tank.getByRole('button', { name: 'Join', exact: true }).click(); await expect(tank).toContainText('1 of 6');   // Artur is in the 06:30 erg too
  await expect(tank.getByRole('button', { name: 'Join on bike' })).toHaveCount(0);
  await expect(list().locator('.sess', { hasText: '08:00' })).toContainText('You can only be in one morning session at a time.');   // the erg still counts

  // member view hides admin controls
  await open(page, '/?mock&examples');
  await expect(list()).toContainText('4 of 4, plus 1 of 4 on bike');
  await expect(btn('Remove')).toHaveCount(0);                                          // names are behind Show attending
  await page.locator('.att summary').first().click(); await expect(btn('Remove').first()).toBeVisible(); await swap();
  await expect(btn('Manage')).toHaveCount(0); await expect(btn('Remove')).toHaveCount(0); await expect(btn('Leave')).toBeVisible(); await expect(btn('Join on bike').first()).toBeVisible();
  await expect(list()).toContainText('You can only be in one morning session at a time.');
  await expect(list()).toContainText('6 x 2k, 5min Rest, Rate 26');                    // members see the example's pieces

  // pieces on a session
  await open(page);
  await btn('Add session').click();
  await on('2026-11-05'); await page.fill('#f-time', '06:30'); await type('erg'); await btn('Change').click(); await page.fill('#f-limit', '10');
  await expect(page.locator('.blk')).toHaveCount(0);                                   // none until you add them
  await btn('Add pieces').click(); await btn('Add pieces').click();
  await expect(page.locator('.blk')).toHaveCount(2);
  await fillBlock(page.locator('.blk').nth(0), { n: '8', piece: '500m', rest: '2 mins', rate: '30', notes: '<b>hard</b> finish strong' });
  await fillBlock(page.locator('.blk').nth(1), { n: '4', piece: '1k', rate: 'RP' });
  await submit();
  await expect(page.locator('#list .bl b')).toHaveText(['8 x 500m, 2 mins Rest, Rate 30', '4 x 1k, Rate RP']);
  await expect(page.locator('#list .bl span b')).toHaveCount(0); await expect(page.locator('#list .bl span').first()).toContainText('<b>hard</b> finish strong');   // markup shown as text
  await editFirst(); await expect(page.locator('.blk')).toHaveCount(2);
  await page.fill('#f-time', '07:00'); await page.locator('form').getByRole('button', { name: 'Remove', exact: true }).first().click();
  await expect(page.locator('#f-time')).toHaveValue('07:00');                          // removing a block keeps typed values
  await expect(page.locator('.blk')).toHaveCount(1);
  await submit();
  await expect(page.locator('#list .bl b')).toHaveText(['4 x 1k, Rate RP']);
  await editFirst(); await page.locator('form').getByRole('button', { name: 'Remove', exact: true }).click(); await submit();
  await expect(page.locator('#list .blocks')).toHaveCount(0); await expect(list()).toContainText('07:00');   // a session with just a type and a time

  // pieces are for erg only; the workout of the day shows today's workouts, with no times
  await expect(wod.locator('.wk .lbl')).toHaveText(['Ergo']); await expect(wod).toContainText('8 x 500m');   // today's timetable erg
  await expect(btn('Add workout')).toHaveCount(0); await expect(page.locator('#f-warm, #f-wdate')).toHaveCount(0);   // the separate workout form is gone
  await btn('Add session').click(); await expect(page.locator('#f-pieces')).toBeVisible();   // erg is the default
  for (const t of ['run', 'weights']) { await type(t); await expect(page.locator('#f-pieces')).toBeHidden(); }
  await type('erg'); await expect(page.locator('#f-pieces')).toBeVisible(); await btn('Cancel').click();
  const addErg = async (time, n) => {
    await btn('Add session').click(); await on(TODAY); await page.fill('#f-time', time); await type('erg');
    await btn('Add pieces').click(); await fillBlock(page.locator('.blk'), { n, piece: '2k', rest: '5 mins', rate: '26', notes: 'hold the rate' }); await submit();
  };
  await addErg('18:00', '4'); await addErg('06:30', '6');
  const wt = await wod.textContent();
  expect(wt.includes('6 x 2k, 5 mins Rest, Rate 26') && wt.includes('4 x 2k') && wt.includes('hold the rate')).toBe(true);
  expect(wt.indexOf('6 x 2k')).toBeLessThan(wt.indexOf('4 x 2k'));                    // start-time order
  expect(/dd:dd/.test(wt)).toBe(false);                                          // but no times
  // pieces typed on an erg form are dropped if the type is changed to run before saving
  await btn('Add session').click(); await on(TODAY); await page.fill('#f-time', '17:00'); await btn('Add pieces').click(); await fillBlock(page.locator('.blk'), { n: '9', piece: '9k' });
  await type('run'); await submit();
  await expect(list()).not.toContainText('9 x 9k'); await expect(wod).not.toContainText('9 x 9k');
  // editing an erg session with pieces to weights removes them from the home screen
  await editFirst();                                                                    // first card is today's 06:30 erg
  await expect(page.locator('.blk')).toHaveCount(1);
  await type('weights'); await submit(); await expect(wod).not.toContainText('6 x 2k'); await expect(wod).toContainText('4 x 2k');
  await expect(wod.locator('.wk .lbl')).toHaveText(['Weights', 'Run', 'Erg', 'Ergo']);   // every type shows: the weights, the 17:00 run and the ergs
  // member view shows the workout but no admin controls
  await swap(); await expect(wod).toContainText('4 x 2k'); await expect(btn('Add session')).toHaveCount(0); await expect(btn('Manage')).toHaveCount(0); await swap();

  // weights plans, in Settings
  await settings(); await btn('Add plan').click(); await expect(page.locator('.blk')).toHaveCount(1);     // starts with one blank exercise row
  await submit(); await expect(err).toContainText('name');
  await page.fill('#f-pname', 'Pull day'); await submit(); await expect(err).toContainText('at least one exercise');
  await btn('Add exercise').click(); await expect(page.locator('.blk')).toHaveCount(2);
  await fillEx(page.locator('.blk').nth(0), { name: 'Deadlift', sets: '3', reps: '5' }); await fillEx(page.locator('.blk').nth(1), { name: 'Pull-up', sets: '4' });
  await submit(); await expect(plans).toContainText('Pull day');
  // the plan can be picked on a weights session only
  await home(); await btn('Add session').click(); await expect(page.locator('#f-plan-wrap')).toBeHidden();   // erg by default
  await type('weights'); await expect(page.locator('#f-plan-wrap')).toBeVisible();
  await type('run'); await expect(page.locator('#f-plan-wrap')).toBeHidden(); await btn('Cancel').click();
  await editFirst();                                                                    // first card is today's 06:30, now a weights session
  await expect(page.locator('#f-plan-wrap')).toBeVisible();
  await pickPlan('Pull day'); await submit();
  for (const t of ['Pull day', 'Deadlift', '3 x 5', 'Pull-up', '4 sets']) await expect(list()).toContainText(t);
  await swap(); await expect(list()).toContainText('Deadlift'); await expect(btn('Add plan')).toHaveCount(0); await swap();   // members see the plan, not the controls
  // editing a plan updates the sessions that use it
  await settings(); await btn('Edit').click(); await page.locator('.x-name').first().fill('Trap bar deadlift'); await submit();
  await expect(list()).toContainText('Trap bar deadlift'); await expect(list()).not.toContainText('Deadlift3');
  // deleting a plan: kept on the session, not offered again
  const del = () => plans.getByRole('button', { name: 'Delete', exact: true }).first();
  await del().click(); await expect(btn('Confirm delete')).toBeVisible(); await btn('Cancel').click(); await expect(plans).toContainText('Pull day');
  await del().click(); await btn('Confirm delete').click();
  await expect(plans).not.toContainText('Pull day'); await expect(list()).toContainText('Trap bar deadlift');
  await home(); await btn('Add session').click(); await type('weights'); expect(await planOpts()).toEqual(['No plan']); await btn('Cancel').click();
  await editFirst();
  expect(await planOpts()).toContain('Pull day (deleted)');                            // still selected on the session that has it
  await expect(sel()).toHaveText('Pull day (deleted)');
  await submit(); await expect(list()).toContainText('Trap bar deadlift');            // saving without changing keeps it

  // optional note on every type
  await btn('Add session').click(); await expect(page.locator('#f-note')).toBeVisible();
  await on('2026-12-20'); await page.fill('#f-time', '07:00'); await type('run'); await page.fill('#f-note', 'Meet at the boathouse <b>x</b>'); await submit();
  await expect(list()).toContainText('Meet at the boathouse <b>x</b>');               // shown as plain text

  // timetable in the add form
  await btn('Add session').click();
  await on(''); await expect(tt).toContainText('Enter a date');
  await on('2026-12-01'); await expect(tt).toContainText('nothing for 01/12/2026');
  await on('2026-11-08'); await expect(tt).toContainText('Off in the timetable');
  await on('2026-11-04'); await expect(tt).toContainText('Wednesday 04/11/2026');
  const use = () => tt.getByRole('button');
  await expect(use()).toHaveCount(2);
  await expect(tt).toContainText('3 x 18min, 5min Rest, Rate 22/24/26'); await expect(tt).toContainText('10k Club Run');
  await use().nth(1).click(); await expect(page.locator('#f-type')).toHaveValue('run'); await expect(page.locator('#f-note')).toHaveValue('10k Club Run'); await expect(page.locator('#f-pieces')).toBeHidden();
  await expect(tt).toContainText('Run (picked)');
  await use().nth(0).click(); await expect(page.locator('#f-type')).toHaveValue('erg'); await expect(page.locator('#f-pieces')).toBeVisible();   // picking another swaps it
  await expect(tt).not.toContainText('Run (picked)'); await expect(tt).toContainText('Ergo (picked)');
  await expect(page.locator('.blk')).toHaveCount(1); await expect(page.locator('.b-rate')).toHaveValue('22/24/26');
  await expect(page.locator('#f-note')).toHaveValue('');
  await submit(); await expect(err).toContainText('start time');                       // the admin adds the time
  await page.fill('.b-notes', 'Edited before saving'); await page.fill('#f-time', '6:15'); await submit();
  await expect(list()).toContainText('3 x 18min, 5min Rest, Rate 22/24/26'); await expect(list()).toContainText('Edited before saving');
  await btn('Add session').click(); await on('2026-11-04');
  await expect(tt).toContainText('Added at 06:15'); await expect(use()).toHaveCount(2);   // the erg can be added again, at another time
  await use().first().click(); await page.fill('#f-time', '06:15'); await submit();
  await expect(err).toHaveText('There is already an Erg session at 06:15 that day. Pick another start time.');
  await page.fill('#f-time', '17:00'); await submit(); await expect(page.locator('form')).toHaveCount(0);
  await expect(page.locator('section', { has: page.locator('h3', { hasText: '04/11/2026' }) }).locator('.sess', { hasText: '3 x 18min' })).toHaveCount(2);
  await btn('Add session').click(); await on('2026-11-04'); await expect(tt).toContainText('Added at 06:15, 17:00');
  await on('2026-11-04'); await page.fill('#f-time', '06:15'); await type('run'); await submit(); await expect(list()).toContainText('06:15');   // another type at the same time is fine
  await btn('Add session').click(); await on('2026-11-04');
  await use().first().click(); await on('2026-11-05'); await expect(page.locator('#f-ttkey')).toHaveValue('');   // changing the date forgets the pick
  await btn('Cancel').click();
  // GYM picks a plan with the same name
  await settings(); await btn('Add plan').click(); await page.fill('#f-pname', 'GYM 1'); await fillEx(page.locator('.blk'), { name: 'Squat', sets: '4', reps: '6' }); await submit();
  await home(); await btn('Add session').click(); await on('2026-11-03'); await use().nth(1).click();
  await expect(page.locator('#f-type')).toHaveValue('weights'); await expect(sel()).toHaveText('GYM 1'); await expect(page.locator('#f-note')).toHaveValue('');
  await page.fill('#f-time', '18:00'); await submit(); await expect(list()).toContainText('Squat');
  await btn('Add session').click(); await on('2026-11-05'); await use().nth(1).click(); await expect(page.locator('#f-plan')).toHaveValue(''); await expect(page.locator('#f-note')).toHaveValue('GYM 2'); await btn('Cancel').click();
  // the edit form has no timetable box
  await editFirst(); await expect(tt).toHaveCount(0); await btn('Cancel').click();
  // editing a timetable session keeps it marked as added, at its new time; it can't be moved onto the same session's time
  await card('Edited before saving').getByRole('button', { name: 'Manage' }).click(); await card('Edited before saving').getByRole('button', { name: 'Edit session' }).click(); await page.fill('#f-time', '17:00'); await submit();
  await expect(err).toContainText('already an Erg session at 17:00'); await page.fill('#f-time', '6:20'); await submit();
  await btn('Add session').click(); await on('2026-11-04'); await expect(tt).toContainText('Added at 06:20, 17:00'); await btn('Cancel').click();
  // deleting a timetable session takes it off the list
  await card('Edited before saving').getByRole('button', { name: 'Manage' }).click(); await card('Edited before saving').getByRole('button', { name: 'Delete session' }).click(); await btn('Confirm delete').click();
  await btn('Add session').click(); await on('2026-11-04'); await expect(tt).toContainText('Added at 17:00'); await expect(use()).toHaveCount(2); await btn('Cancel').click();

  // limit: shown with a Change button, no default limit setting; timetable box comes after the note
  await expect(page.locator('#deflimit')).toHaveCount(0); await expect(adm).not.toContainText('Default limit');
  await btn('Add session').click();
  await expect(page.locator('#f-limit')).toBeHidden(); await expect(page.locator('#f-limit-text')).toHaveText('20');
  expect(await page.locator('form').first().locator('#f-type,#f-note,#f-tt,#f-limit-wrap').evaluateAll(els => els.map(e => e.id))).toEqual(['f-type', 'f-limit-wrap', 'f-note', 'f-tt']);
  await btn('Change').click(); await expect(page.locator('#f-limit')).toBeVisible(); await expect(page.locator('#f-limit-show')).toBeHidden();
  await on('2026-12-21'); await page.fill('#f-time', '07:00'); await page.fill('#f-limit', '12'); await submit();
  await expect(list()).toContainText('0 of 12');
  await btn('Add session').click(); await on('2026-12-22'); await page.fill('#f-time', '07:00'); await submit(); await expect(list()).toContainText('0 of 20');   // not changed: 20
  await card('0 of 12').getByRole('button', { name: 'Manage' }).click(); await card('0 of 12').getByRole('button', { name: 'Edit session' }).click(); await expect(page.locator('#f-limit-text')).toHaveText('12'); await expect(tt).toHaveCount(0);
  await btn('Change').click(); await page.fill('#f-limit', '0'); await submit(); await expect(err).toContainText('limit'); await btn('Cancel').click();

  // the form has no morning/evening choice; the time decides
  await btn('Add session').click(); await expect(page.locator('#f-period')).toHaveCount(0); await btn('Cancel').click();
  const addAt = async time => { await btn('Add session').click(); await on('2026-11-20'); await page.fill('#f-time', time); await type('run'); await submit(); };
  const per = time => page.locator('.sess', { has: page.locator('.time', { hasText: new RegExp('^' + time + '$') }) }).locator('.per').first();
  await addAt('12:00'); await addAt('12:01'); await addAt('07:00');
  await expect(per('12:00')).toHaveText('Morning'); await expect(per('12:01')).toHaveText('Evening'); await expect(per('07:00')).toHaveText('Morning');
  await editFirst();
  expect(await page.locator('#f-date').getAttribute('type')).toBe('date'); expect(await page.locator('#f-date').inputValue()).toMatch(/^\d{4}-\d\d-\d\d$/);
  await page.fill('#f-time', '19:00'); await submit();
  await expect(per('19:00')).toHaveText('Evening');

  // the day's plan is recommended on a weights session
  await settings(); await btn('Add plan').click(); await page.fill('#f-pname', 'Tuesday'); await fillEx(page.locator('.blk'), { name: 'Back squat', sets: '3', reps: '5' }); await submit();
  await btn('Add plan').click(); await page.fill('#f-pname', 'Thursday'); await fillEx(page.locator('.blk'), { name: 'Deadlift', sets: '3', reps: '5' }); await submit();
  await home(); await btn('Add session').click(); await on('2026-11-03'); await type('weights');
  await expect(sel()).toHaveText('Tuesday (recommended)');
  await on('2026-11-05'); await expect(sel()).toHaveText('Thursday (recommended)'); expect(await planOpts()).not.toContain('Tuesday (recommended)');
  await on('2026-11-04'); await expect(sel()).toHaveText('No plan');                 // Wednesday has no plan
  await on('2026-11-03'); await pickPlan('GYM 1'); await on('2026-11-10');
  await expect(sel()).toHaveText('GYM 1'); expect(await planOpts()).toContain('Tuesday (recommended)');   // the admin's pick stays
  await page.fill('#f-time', '18:00'); await submit(); await expect(list()).toContainText('Squat');
  // timetable: GYM 2 on Thursday has no GYM 2 plan, so the Thursday plan
  await btn('Add session').click(); await on('2026-11-05'); await use().nth(1).click(); await expect(sel()).toHaveText('Thursday (recommended)'); await expect(page.locator('#f-note')).toHaveValue('');
  await page.fill('#f-time', '18:00'); await submit(); await expect(list()).toContainText('Deadlift');
  // editing keeps the saved plan and only marks the recommended one
  await page.locator('.sess', { hasText: 'Deadlift' }).filter({ hasText: 'Thursday' }).getByRole('button', { name: 'Manage' }).click(); await page.locator('.sess', { hasText: 'Deadlift' }).filter({ hasText: 'Thursday' }).getByRole('button', { name: 'Edit session' }).click(); await on('2026-11-10');
  await expect(sel()).toHaveText('Thursday'); expect(await planOpts()).toContain('Tuesday (recommended)'); await btn('Cancel').click();
  await btn('Add session').click(); await on('2026-12-23'); await page.fill('#f-time', '17.15'); await type('run'); await submit();
  await expect(page.locator('#f-err:not([hidden])')).toHaveCount(0); await expect(page.locator('.time', { hasText: '17:15' })).toHaveCount(1);

  // bike places: the button turns into a disabled "Bikes full" at 4
  await btn('Add session').click(); await on('2026-12-24'); await page.fill('#f-time', '06:00'); await submit();
  await page.evaluate(() => { const s = window.ulrcDev.db.sessions.find(x => x.date === '2026-12-24'); ['sean', 'liam', 'luke', 'glen'].forEach(m => s.signups.push({ member: m, bike: true })); return window.ulrcDev.refresh(); });
  const c24 = page.locator('section', { has: page.locator('h3', { hasText: '24/12/2026' }) }).locator('.sess');
  await expect(c24.getByRole('button', { name: 'Bikes full' })).toBeDisabled();
  await expect(c24).toContainText('0 of 20, plus 4 of 4 on bike'); await expect(c24.locator('.full')).toHaveText('Bikes full');
  expect(errs).toEqual([]);
});

test('a slow, older reload never puts old data back on the page', async ({ page }) => {
  await open(page, '/?mock&examples');
  const s5 = page.locator('.sess', { hasText: '18:30' });
  await expect(s5).toContainText('0 of 20');
  // a reload starts (as when someone else changes something) and is slow to answer; meanwhile Artur joins
  await page.evaluate(() => { const st = window.ulrcDev.store, load = st.load; let slow = true;
    st.load = async () => { const d = await load(); if (slow) { slow = false; await new Promise(ok => setTimeout(ok, 1500)); } return d; };
    window.ulrcDev.refresh(); });
  await s5.getByRole('button', { name: 'Join', exact: true }).click(); await expect(s5).toContainText('1 of 20');
  await page.waitForTimeout(2500);                                                      // the slow reload has answered by now
  await expect(s5).toContainText('1 of 20');                                            // and was ignored
});

test('members join, switch and leave; the count line and own name', async ({ page }) => {
  const errs = await open(page, '/?mock&examples');
  const { btn, list, swap } = helpers(page);
  await swap();                                                                         // the member Sean
  await expect(page.locator('#who')).toHaveText('Sean'); await expect(page.locator('#admin')).toBeHidden();
  await expect(list().getByRole('button', { name: 'Remove' })).toHaveCount(0); await expect(list().getByRole('button', { name: 'Manage' })).toHaveCount(0);
  await expect(list()).toContainText('You are signed up to 1 upcoming session.');
  await expect(page.locator('.names b')).toHaveText(['Sean']);                         // own name in bold
  const s5 = page.locator('.sess', { hasText: '18:30' });
  await s5.getByRole('button', { name: 'Join on bike' }).click();
  await expect(s5).toContainText('0 of 20, plus 1 of 4 on bike'); await expect(s5).toContainText('Sean (bike)');
  await expect(list()).toContainText('You are signed up to 2 upcoming sessions.');
  await s5.getByRole('button', { name: 'Switch to rowing' }).click(); await expect(s5).toContainText('1 of 20');
  await s5.getByRole('button', { name: 'Leave' }).click(); await expect(s5).toContainText('0 of 20');
  const run = page.locator('.sess', { hasText: 'Run' });
  await run.getByRole('button', { name: 'Join' }).click(); await expect(run).toContainText('7 going');   // runs don't count towards morning or evening
  const full = page.locator('.sess', { hasText: '6 x 2k' });
  await expect(full.locator('.full')).toHaveText('Session full');
  await expect(full.getByRole('button', { name: 'Switch to bike' })).toBeEnabled();
  await full.getByRole('button', { name: 'Switch to bike' }).click();                 // frees a rowing place but keeps Sean's place in the order
  await expect(full).toContainText('3 of 4, plus 2 of 4 on bike'); await expect(full.locator('.names')).toContainText('Artur, Daniel Daly, Sean (bike), Liam');
  await btn('History').click(); await expect(list()).toContainText('Liam'); await expect(list().getByRole('button', { name: 'Join' })).toHaveCount(0);   // read-only
  expect(errs).toEqual([]);
});
test('the tracker box: men\'s squad admins add what they did on an erg or run session they\'re signed up to, and change it', async ({ page }) => {
  const errs = await open(page, '/?mock');                                              // 10:00 on Monday 02/11
  const { swap } = helpers(page);
  await page.evaluate(() => { const S = (id, date, time, type, who) => ({ id, date, time, type, period: time <= '12:00' ? 'morning' : 'evening',
    ...(type === 'run' ? {} : { limit: 20 }), blocks: [], signups: who.map(member => ({ member })) });
    window.ulrcDev.db.sessions.push(S('t1', '2026-11-02', '06:30', 'erg', ['artur', 'sean']), S('t2', '2026-10-31', '09:00', 'run', ['artur']),
      S('t3', '2026-11-02', '11:00', 'erg', ['artur']), S('t4', '2026-11-02', '07:00', 'weights', ['artur']), S('t5', '2026-11-01', '18:00', 'erg', ['sean']));
    return window.ulrcDev.refresh(); });
  const card = t => page.locator('.sess', { has: page.locator(`[data-id="${t}"]`) }).first(), add = t => card(t).getByRole('button', { name: 'Add to mileage tracker' });
  await expect(add('t1')).toBeVisible();                                                // this morning
  await expect(add('t3')).toBeVisible();                                                // not started yet: still fine
  await expect(card('t4').getByRole('button', { name: 'Add to mileage tracker' })).toHaveCount(0);   // weights
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(add('t2')).toBeVisible();
  const b = await add('t2').boundingBox(), what = await card('t2').locator('.what').boundingBox();   // on the right of the session's box, with a green border
  expect(b.x + b.width).toBeCloseTo(what.x + what.width, 0); expect(b.x).toBeGreaterThan(what.x + what.width / 3);
  await expect(add('t2')).toHaveCSS('border-top-color', 'rgb(20, 83, 45)'); await expect(add('t2')).toHaveCSS('border-top-width', '2px'); await expect(card('t5').getByRole('button', { name: 'Add to mileage tracker' })).toHaveCount(0);   // a past run; one he wasn't at
  await add('t2').click();
  await expect(page.locator('#k-kind option')).toHaveText(['Run', 'Erg', 'Bike']); await expect(page.locator('#k-kind')).toHaveValue('run');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click(); await expect(page.locator('#k-m')).toHaveCount(0);
  await page.getByRole('button', { name: 'Upcoming', exact: true }).click();

  await add('t1').click();
  await expect(page.locator('#k-kind option')).toHaveText(['Erg', 'Bike']);             // erg sessions: erg or bike
  await expect(page.locator('form.trk')).toContainText('the squad can see');
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.locator('#k-err')).toHaveText('Enter the distance in km, such as 10 or 2.5.');
  await page.fill('#k-m', '6000m'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#k-err')).toHaveText('Enter the distance in km, such as 10 or 2.5.');   // km, not metres
  await page.fill('#k-m', '6'); await page.fill('#k-time', '24:7'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#k-err')).toHaveText('Enter the time like 24:30, or 1:05:30 for over an hour.');
  await page.fill('#k-m', '200'); await page.fill('#k-time', '24:07'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#k-err')).toHaveText('Enter a distance up to 100 km.'); await expect(page.locator('#k-m')).toHaveValue('200');   // kept as typed
  await page.fill('#k-m', '2,5'); await page.getByRole('button', { name: 'Save', exact: true }).click();   // a comma works as the point
  await expect(card('t1').locator('.trk p').first()).toHaveText('In the tracker: 2.5 km erg');            // no brackets
  expect((await page.evaluate(() => window.ulrcDev.db.entries.artur.t1)).metres).toBe(2500);
  await card('t1').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('#k-m')).toHaveValue('2.5'); await expect(page.locator('#k-time')).toHaveValue('24:07');
  await page.fill('#k-m', '6.01'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card('t1').locator('.trk p').first()).toHaveText('In the tracker: 6.1 km erg');            // rounded up to 0.1
  await card('t1').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.selectOption('#k-kind', 'bike'); await page.fill('#k-m', '12'); await page.fill('#k-time', ''); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card('t1').locator('.trk p').first()).toHaveText('In the tracker: 6 km bike');            // bike counts as half
  await card('t1').getByRole('button', { name: 'Edit', exact: true }).click(); await page.getByRole('button', { name: 'Remove from tracker' }).click();
  await expect(add('t1')).toBeVisible();

  await swap();                                                                         // the member Sean: no tracker
  await expect(card('t1').getByRole('button', { name: 'Add to mileage tracker' })).toHaveCount(0);
  await swap(); await page.evaluate(() => { window.ulrcDev.db.members.find(m => m.id === 'artur').resultsTo = 'Artur'; return window.ulrcDev.refresh(); });
  await add('t1').click(); await expect(page.locator('#k-time')).toHaveCount(0);        // time only for someone with their own sheet
  expect(errs).toEqual([]);
});

test('the tracker box: the set distance of a session in one tap, or Custom for the form', async ({ page }) => {
  const errs = await open(page, '/?mock');                                              // 10:00 on Monday 02/11
  await page.evaluate(() => { const S = (id, time, type, extra) => ({ id, date: '2026-11-03', time, type, period: time <= '12:00' ? 'morning' : 'evening',
    ...(type === 'run' ? {} : { limit: 20 }), blocks: [], signups: [{ member: 'artur' }], ...extra });
    window.ulrcDev.db.sessions.push(S('d1', '06:00', 'erg', { blocks: [{ n: '3', piece: '18min', notes: 'Threshold. Distance: 22k' }] }),
      S('d2', '17:00', 'erg', { blocks: [{ piece: '22k UT2', notes: 'Or 44k on the C2 bike' }] }), S('d3', '18:00', 'run', { note: '10k Club Run' }),
      S('d4', '19:00', 'erg', { blocks: [{ n: '6', piece: '2k' }] }));
    return window.ulrcDev.refresh(); });                                                // tomorrow's sessions: no need to wait for them
  const card = id => page.locator('.sess', { has: page.locator(`[data-id="${id}"]`) }).first(), b = (id, name) => card(id).getByRole('button', { name, exact: true });
  const line = id => card(id).locator('.trk p').first();
  await b('d1', 'Add to mileage tracker').click();
  await expect(card('d1').locator('.quick button')).toHaveText(['22k', 'Custom', 'Cancel']); await expect(page.locator('#k-m')).toHaveCount(0);
  await expect(b('d1', '22k')).toBeFocused();
  await b('d1', '22k').click(); await expect(line('d1')).toHaveText('In the tracker: 22 km erg');   // saved in one tap
  expect(await page.evaluate(() => window.ulrcDev.db.entries.artur.d1)).toMatchObject({ kind: 'erg', metres: 22000, seconds: 88 * 60 });   // the sample Artur has his own sheet: 4 min per km
  await b('d2', 'Add to mileage tracker').click();
  await expect(card('d2').locator('.quick button')).toHaveText(['22k', '44k bike', 'Custom', 'Cancel']);   // UT2: the erg or the bike distance
  await b('d2', '44k bike').click(); await expect(line('d2')).toHaveText('In the tracker: 22 km bike');   // bike counts as half
  await b('d3', 'Add to mileage tracker').click(); await expect(card('d3').locator('.quick button')).toHaveText(['10k', 'Custom', 'Cancel']);
  await b('d3', 'Custom').click(); await expect(page.locator('#k-m')).toBeFocused(); await expect(page.locator('#k-kind')).toHaveValue('run');   // the form, as before
  await page.fill('#k-m', '8'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(line('d3')).toHaveText('In the tracker: 8 km run');
  await b('d4', 'Add to mileage tracker').click(); await expect(page.locator('#k-m')).toBeVisible();   // no set distance: straight to the form
  await b('d4', 'Cancel').click(); await expect(b('d4', 'Add to mileage tracker')).toBeVisible();
  await b('d1', 'Edit').click(); await expect(page.locator('#k-m')).toHaveValue('22');  // Edit opens the form with what's saved
  await b('d1', 'Cancel').click();
  await b('d2', 'Edit').click(); await b('d2', 'Remove from tracker').click();
  await b('d2', 'Add to mileage tracker').click(); await b('d2', 'Cancel').click(); await expect(card('d2').locator('.quick')).toHaveCount(0);
  expect(errs).toEqual([]);
});

test('closing an attending list stays closed when a live update redraws the page at that moment', async ({ page }) => {
  await open(page, '/?mock&examples');
  const att = page.locator('.sess', { hasText: '6 x 2k' }).locator('details.att');
  await att.locator('summary').click(); await expect(att).toHaveAttribute('open', '');
  // close it, and redraw straight away, before the browser has said it closed (as when a live update lands then)
  await page.evaluate(() => { document.querySelector('.sess details.att[open] summary').click(); return window.ulrcDev.refresh(); });
  await expect(att).not.toHaveAttribute('open', '');
  await page.evaluate(() => { document.querySelector('.sess details.att summary').click(); return window.ulrcDev.refresh(); });   // and opening it the same way
  await expect(att).toHaveAttribute('open', '');
});

test('a slow answer that lands while a form is open never wipes what is typed; it shows once the form is closed', async ({ page }) => {
  await open(page, '/?mock&examples');
  const { btn } = helpers(page);
  // Artur joins the 18:30 session, and the server is slow to answer the reload that follows
  await page.evaluate(() => { const st = window.ulrcDev.store, load = st.load; let slow = true;
    st.load = async () => { const d = await load(); if (slow) { slow = false; await new Promise(ok => setTimeout(ok, 1500)); } return d; }; });
  const s5 = page.locator('.sess', { hasText: '18:30' });
  await s5.getByRole('button', { name: 'Join', exact: true }).click();
  await btn('Add session').click(); await page.fill('#f-time', '19:45'); await page.fill('#f-note', 'half typed');   // meanwhile
  await page.waitForTimeout(2000);                                                      // the slow answer has landed
  await expect(page.locator('#f-time')).toHaveValue('19:45'); await expect(page.locator('#f-note')).toHaveValue('half typed');
  await btn('Cancel').click();
  await expect(s5).toContainText('1 of 20');                                            // and shows once the form is closed
});

test('the Tracker tabs: erg sessions newest first that open into their ranking, and the weekly and monthly mileage', async ({ page }) => {
  const errs = await open(page);
  const { btn } = helpers(page), tr = page.locator('#tracker');
  await btn('Tracker').click();
  const sessions = tr.locator('[data-erg]');
  await expect(tr.locator('#t-erg-month option')).toHaveText(['November 2026', 'October 2026']);   // Artur is an admin: every session, October's 2k too
  await expect(tr.locator('#t-erg-month option:checked')).toHaveText('November 2026');
  await expect(sessions).toHaveCount(2); await expect(sessions.first()).toContainText('Week 10: 3x18mins'); await expect(sessions.first()).toContainText('Wednesday 11/11/2026');
  await expect(tr.locator('table')).toHaveCount(0);                                   // closed until tapped
  await sessions.first().click(); await expect(sessions.first()).toHaveAttribute('aria-expanded', 'true');
  await expect(tr.locator('th')).toHaveText(['Rank', 'Name', 'Split/500m', 'Rate', 'Note']);
  await expect(tr.locator('tbody tr')).toHaveCount(3);
  await expect(tr.locator('tr.you')).toContainText('Artur');                         // your row stands out
  await expect(tr.locator('tr', { hasText: 'Ian' })).toHaveAttribute('style', /background/);   // the sheet's colour, explained by the key
  await expect(tr.locator('.key')).toContainText('RP3');
  await sessions.nth(1).click(); await expect(tr.locator('table')).toHaveCount(1); await expect(tr.locator('tbody tr')).toHaveCount(1);   // one open at a time
  await sessions.nth(1).click(); await expect(tr.locator('table')).toHaveCount(0);
  await page.evaluate(() => { const d = window.ulrcDev.db; d.members.find(m => m.id === 'liam').squad = 'men'; d.me = 'liam'; return window.ulrcDev.refresh(); });
  await page.click('#homebtn'); await btn('Tracker').click(); await expect(tr.locator('#t-erg-month option')).toHaveText(['November 2026', 'October 2026']);   // Liam, a member: his own, by month, newest first
  await expect(sessions).toHaveText([/Week 10: 3x18mins/]);                             // not the 8x500m, which only Artur did
  await page.selectOption('#t-erg-month', { label: 'October 2026' });
  await expect(sessions).toHaveText([/October 2k/]); await sessions.first().click(); await expect(tr.locator('tbody tr')).toHaveText(['1Liam6:12.3']);
  await page.evaluate(() => { window.ulrcDev.db.me = 'artur'; return window.ulrcDev.refresh(); });
  await page.click('#homebtn'); await btn('Tracker').click();
  const sheet = tr.getByRole('link', { name: 'Spreadsheet' });
  await expect(sheet).toHaveCount(0);                                                   // only on the Mileage tracker tab
  await btn('Mileage tracker').click();
  await expect(sheet).toHaveAttribute('href', 'https://docs.google.com/spreadsheets/d/example/edit#gid=101');   // at the top: straight to your own tab, in a new tab
  await expect(sheet).toHaveAttribute('target', '_blank'); await expect(sheet.locator('svg')).toHaveCount(1);
  expect((await sheet.boundingBox()).y).toBeLessThan((await btn('Erg rankings').boundingBox()).y);
  await expect(tr.locator('#t-week option:checked')).toHaveText('Week 10, from 9/11 (November)');
  await expect(tr).toContainText('Squad average: 86 km');
  await expect(tr.locator('table').first().locator('tbody tr')).toHaveText(['1Eoin112', '2Artur97']);
  await page.selectOption('#t-week', { label: 'Week 9, from 2/11 (November)' });
  await expect(tr).toContainText('Squad average: 66.8 km'); await expect(tr.locator('table').first().locator('tbody tr')).toHaveText(['1Artur133.5']);
  await expect(tr.locator('#t-month option:checked')).toHaveText('November');
  await expect(tr.locator('table').nth(1).locator('tbody tr')).toHaveText(['1Artur230.5', '2Rowan218']);
  await page.evaluate(() => { window.ulrcDev.db.me = 'artur'; return window.ulrcDev.refresh(); });   // a live update keeps what's picked
  await expect(tr.locator('#t-week option:checked')).toHaveText('Week 9, from 2/11 (November)');
  await btn('Refresh').click(); await expect(tr).toContainText('Squad average');
  expect(errs).toEqual([]);
});

test('admins add someone to a session: pick the person (and on bike for erg), with the same rules as joining', async ({ page }) => {
  const errs = await open(page);
  const { swap } = helpers(page);
  await page.evaluate(() => { const S = (id, time, type, who, limit = 20) => ({ id, date: '2026-11-03', time, type, period: time <= '12:00' ? 'morning' : 'evening',
    ...(type === 'run' ? {} : { limit }), blocks: [], signups: who.map(member => ({ member })) });
    window.ulrcDev.db.sessions.push(S('a1', '06:30', 'erg', ['liam'], 1), S('a2', '07:30', 'weights', ['glen']));
    return window.ulrcDev.refresh(); });
  const card = id => page.locator('.sess', { has: page.locator(`[data-id="${id}"]`) }).first(), manage = id => card(id).getByRole('button', { name: 'Manage' }), add = id => card(id).getByRole('button', { name: 'Add someone' });
  const addTo = async id => { await manage(id).click(); await add(id).click(); };
  await addTo('a1'); await expect(add('a1')).toHaveCount(0);
  const opts = await card('a1').locator('#as-m option').allTextContents();
  expect(opts).toContain('Sean'); expect(opts).not.toContain('Liam');                 // already on it: not in the list
  await card('a1').getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.locator('#as-err')).toHaveText('Choose who to add.');
  await page.selectOption('#as-m', { label: 'Sean' }); await card('a1').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#as-err')).toHaveText('Session full');                  // refused: the form stays, with why
  await page.check('#as-bike'); await card('a1').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#as-m')).toHaveCount(0); await expect(card('a1').locator('.count')).toHaveText('1 of 1, plus 1 of 4 on bike');
  await card('a1').getByText('Show attending').click(); await expect(card('a1').locator('.att')).toContainText('Sean');
  await addTo('a2'); await expect(card('a2').locator('#as-bike')).toHaveCount(0);   // no bikes at weights
  await page.selectOption('#as-m', { label: 'Sean' }); await card('a2').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#as-err')).toHaveText('Sean is already in a morning session that day.');
  await card('a2').getByRole('button', { name: 'Cancel' }).click(); await expect(manage('a2')).toBeVisible();
  await swap(); await expect(page.getByRole('button', { name: 'Manage' })).toHaveCount(0);   // members don't get it
  expect(errs).toEqual([]);
});

test('the tracker box: with your own sheet, no time typed means 4 minutes per km', async ({ page }) => {
  const errs = await open(page, '/?mock');
  await page.evaluate(() => { const S = (id, time, type, extra) => ({ id, date: '2026-11-03', time, type, period: time <= '12:00' ? 'morning' : 'evening',
    ...(type === 'run' ? {} : { limit: 20 }), blocks: [], signups: [{ member: 'artur' }], ...extra });
    window.ulrcDev.db.sessions.push(S('p1', '06:00', 'erg', { blocks: [{ notes: 'Distance: 22k' }] }), S('p2', '17:00', 'erg', { blocks: [{ piece: '22k UT2', notes: 'Or 44k on the C2 bike' }] }),
      S('p3', '18:00', 'run', { note: '10k Club Run' }));
    window.ulrcDev.db.members.find(m => m.id === 'artur').resultsTo = 'https://docs.google.com/spreadsheets/d/own/edit';   // his own sheet takes the time
    return window.ulrcDev.refresh(); });
  const card = id => page.locator('.sess', { has: page.locator(`[data-id="${id}"]`) }).first(), b = (id, name) => card(id).getByRole('button', { name, exact: true });
  const entry = id => page.evaluate(id => window.ulrcDev.db.entries.artur[id], id);
  await b('p1', 'Add to mileage tracker').click(); await b('p1', '22k').click(); await expect(b('p1', 'Edit')).toBeVisible();
  expect(await entry('p1')).toMatchObject({ metres: 22000, seconds: 88 * 60 });         // 22 km at 4 min/km
  await b('p2', 'Add to mileage tracker').click(); await b('p2', '44k bike').click(); await expect(b('p2', 'Edit')).toBeVisible();
  expect(await entry('p2')).toMatchObject({ kind: 'bike', metres: 44000, seconds: 88 * 60 });   // on the km the sheet counts: the bike as half
  await b('p3', 'Add to mileage tracker').click(); await b('p3', 'Custom').click();
  await expect(page.locator('form.trk')).toContainText('Left empty, the time is 4 minutes per km.');
  await page.fill('#k-m', '10'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(b('p3', 'Edit')).toBeVisible();
  expect((await entry('p3')).seconds).toBe(40 * 60);
  await b('p3', 'Edit').click(); await expect(page.locator('#k-time')).toHaveValue('40:00');
  await page.fill('#k-time', '45:30'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(b('p3', 'Edit')).toBeVisible();
  expect((await entry('p3')).seconds).toBe(45 * 60 + 30);                               // a typed time wins
  await page.evaluate(() => { window.ulrcDev.db.members.find(m => m.id === 'artur').resultsTo = ''; delete window.ulrcDev.db.entries.artur.p1; return window.ulrcDev.refresh(); });
  await b('p1', 'Add to mileage tracker').click(); await b('p1', '22k').click(); await expect(b('p1', 'Edit')).toBeVisible();
  expect((await entry('p1')).seconds).toBe(null);                                       // the squad's sheet has no time
  expect(errs).toEqual([]);
});

test('the whole men\'s squad has the tracker, members as well as admins; no one else does', async ({ page }) => {
  const errs = await open(page, '/?mock');
  const { swap } = helpers(page);
  await page.evaluate(() => { window.ulrcDev.db.sessions.push({ id: 'm1', date: '2026-11-02', time: '06:30', period: 'morning', type: 'erg', limit: 20, blocks: [],
    signups: [{ member: 'sean' }] }); return window.ulrcDev.refresh(); });
  const add = () => page.locator('.sess', { has: page.locator('[data-id="m1"]') }).first().getByRole('button', { name: 'Add to mileage tracker' });
  await swap();                                                                         // the member Sean, in no squad: nothing
  await expect(page.locator('#trackbtn')).toBeHidden(); await expect(add()).toHaveCount(0);
  await page.evaluate(() => { window.ulrcDev.db.members.find(m => m.id === 'sean').squad = 'men'; return window.ulrcDev.refresh(); });   // put in the men's squad
  await expect(page.locator('#trackbtn')).toBeVisible(); await expect(add()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Manage' })).toHaveCount(0); await expect(page.locator('#admin')).toBeHidden();   // still a member: no admin controls
  await add().click(); await page.fill('#k-m', '6'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.sess', { has: page.locator('[data-id="m1"]') }).first().locator('.trk p').first()).toHaveText('In the tracker: 6 km erg');
  expect(await page.evaluate(() => window.ulrcDev.db.entries.sean.m1.metres)).toBe(6000);
  await page.click('#trackbtn'); await expect(page.locator('#tracker')).toContainText('No erg sessions with your name in the spreadsheet yet.');   // the Tracker page too (Sean did none)
  await page.evaluate(() => { window.ulrcDev.db.members.find(m => m.id === 'sean').squad = 'women'; return window.ulrcDev.refresh(); });   // another squad: gone
  await expect(page.locator('#trackbtn')).toBeHidden(); await expect(page.locator('#main')).toBeVisible();
  expect(errs).toEqual([]);
});

test('the tracker box: if the sheet already has km for that session, it asks before overwriting', async ({ page }) => {
  const errs = await open(page, '/?mock');
  await page.evaluate(() => { const S = (id, time, type, extra) => ({ id, date: '2026-11-03', time, type, period: time <= '12:00' ? 'morning' : 'evening',
    ...(type === 'run' ? {} : { limit: 20 }), blocks: [], signups: [{ member: 'artur' }], ...extra });
    window.ulrcDev.db.sessions.push(S('o1', '06:00', 'erg', { blocks: [{ notes: 'Distance: 22k' }] }), S('o2', '18:00', 'run', { note: '10k Club Run' }), S('o3', '19:00', 'erg', { blocks: [{ notes: 'Distance: 16k' }] }));
    Object.assign(window.ulrcDev.db.sheet, { o1: 21, o2: 5 });                          // already in the sheet for those sessions
    return window.ulrcDev.refresh(); });
  const card = id => page.locator('.sess', { has: page.locator(`[data-id="${id}"]`) }).first(), b = (id, name) => card(id).getByRole('button', { name, exact: true });
  const entry = id => page.evaluate(id => window.ulrcDev.db.entries.artur?.[id], id);
  await b('o1', 'Add to mileage tracker').click(); await b('o1', '22k').click();
  await expect(card('o1').locator('#t-over')).toContainText('This session has 21km in it. Overwrite it?');
  await b('o1', 'Cancel').click(); await expect(b('o1', 'Add to mileage tracker')).toBeVisible(); expect(await entry('o1')).toBeUndefined();   // nothing saved
  await b('o1', 'Add to mileage tracker').click(); await b('o1', '22k').click(); await b('o1', 'Overwrite').click();
  await expect(card('o1').locator('.trk p').first()).toHaveText('In the tracker: 22 km erg'); expect((await entry('o1')).metres).toBe(22000);
  await b('o1', 'Edit').click(); await page.fill('#k-m', '20'); await page.getByRole('button', { name: 'Save', exact: true }).click();   // its own km: no question
  await expect(card('o1').locator('.trk p').first()).toHaveText('In the tracker: 20 km erg');
  await b('o2', 'Add to mileage tracker').click(); await b('o2', 'Custom').click(); await page.fill('#k-m', '8'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card('o2').locator('#t-over')).toContainText('This session has 5km in it. Overwrite it?');   // the form asks too
  await b('o2', 'Overwrite').click(); await expect(card('o2').locator('.trk p').first()).toHaveText('In the tracker: 8 km run');
  expect((await entry('o2')).seconds).toBe(32 * 60);                                    // the time typed (none) still became 4 min per km
  await b('o3', 'Add to mileage tracker').click(); await b('o3', '16k').click();        // nothing there: no question
  await expect(card('o3').locator('.trk p').first()).toHaveText('In the tracker: 16 km erg'); await expect(page.locator('#t-over')).toHaveCount(0);
  expect(errs).toEqual([]);
});

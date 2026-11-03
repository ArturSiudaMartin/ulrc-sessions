// Port of reference/tests/run.js. The example-session buttons are gone from the app, so examples come from ?examples instead.
import { test, expect } from '@playwright/test';
import { open, helpers, TODAY } from './helpers.js';

test('sessions, pieces, plans and the timetable in admin and member view', async ({ page }) => {
  const errs = await open(page);
  const { btn, list, submit, type, on, fillBlock, fillEx, swap, settings, home } = helpers(page);
  const wod = page.locator('#wod'), adm = page.locator('#admin'), plans = page.locator('#menu'), err = page.locator('#f-err'), tt = page.locator('#f-tt');
  const editFirst = () => btn('Edit session').first().click();
  const sel = () => page.locator('#f-plan option:checked');
  const planOpts = () => page.locator('#f-plan option').allTextContents();
  const pickPlan = async name => page.selectOption('#f-plan', { label: name });
  const card = t => page.locator('.sess', { hasText: t });

  await expect(list()).toContainText('No sessions yet.');
  await expect(list()).not.toContainText('Use Admin view');
  await expect(adm).toBeVisible(); await expect(page.locator('#adminbtn')).toHaveCount(0);   // admins always see the admin controls
  await expect(page.locator('#menubtn')).toHaveText('Settings');
  await settings(); await expect(page.locator('#menubtn')).toHaveText('Menu'); await expect(page.locator('#main')).toBeHidden();   // Settings is its own page
  await home(); await expect(page.locator('#menu')).toBeHidden();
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
  await btn('Delete session').click(); await expect(btn('Confirm delete')).toBeVisible(); await btn('Cancel').click(); await expect(list()).toContainText('06:45');
  await btn('Delete session').click(); await btn('Confirm delete').click(); await expect(list()).toContainText('No sessions yet.');

  // member view hides admin controls
  await open(page, '/?mock&examples');
  await expect(list()).toContainText('4 of 4, plus 1 of 4 on bike');
  await expect(btn('Remove')).toHaveCount(0);                                          // names are behind Show attending
  await page.locator('.att summary').first().click(); await expect(btn('Remove').first()).toBeVisible(); await swap();
  await expect(btn('Edit session')).toHaveCount(0); await expect(btn('Remove')).toHaveCount(0); await expect(btn('Leave')).toBeVisible(); await expect(btn('Join on bike').first()).toBeVisible();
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
  await swap(); await expect(wod).toContainText('4 x 2k'); await expect(btn('Add session')).toHaveCount(0); await expect(btn('Edit session')).toHaveCount(0); await swap();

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
  await card('Edited before saving').getByRole('button', { name: 'Edit session' }).click(); await page.fill('#f-time', '17:00'); await submit();
  await expect(err).toContainText('already an Erg session at 17:00'); await page.fill('#f-time', '6:20'); await submit();
  await btn('Add session').click(); await on('2026-11-04'); await expect(tt).toContainText('Added at 06:20, 17:00'); await btn('Cancel').click();
  // deleting a timetable session takes it off the list
  await card('Edited before saving').getByRole('button', { name: 'Delete session' }).click(); await btn('Confirm delete').click();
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
  await card('0 of 12').getByRole('button', { name: 'Edit session' }).click(); await expect(page.locator('#f-limit-text')).toHaveText('12'); await expect(tt).toHaveCount(0);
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
  await page.locator('.sess', { hasText: 'Deadlift' }).filter({ hasText: 'Thursday' }).getByRole('button', { name: 'Edit session' }).click(); await on('2026-11-10');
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

test('members join, switch and leave; the count line and own name', async ({ page }) => {
  const errs = await open(page, '/?mock&examples');
  const { btn, list, swap } = helpers(page);
  await swap();                                                                         // the member Sean
  await expect(page.locator('#who')).toHaveText('Sean'); await expect(page.locator('#admin')).toBeHidden();
  await expect(list().getByRole('button', { name: 'Remove' })).toHaveCount(0); await expect(list().getByRole('button', { name: 'Edit session' })).toHaveCount(0);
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
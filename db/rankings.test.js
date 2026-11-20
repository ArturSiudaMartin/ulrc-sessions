// The Tracker page's tabs: the rankings function reads the TEST COPIES of the erg and men's sheets (the test project's TEST_SHEETS),
// as they were copied on 16/11/2026, and only the men's squad can (members as well as admins). Each rower gets only the erg sessions they took part in.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { server, run, ok, keeper, member, tidy } from './helpers.js';
import { MEN, OWN, REAL_OWN, google, copyTab } from './google.js';

let A, M, W, L;
const ask = async (who, view) => { const { data, error } = await who.c.functions.invoke('rankings', { body: { view } });
  if (error) throw new Error(`rankings ${view}: ${error.context?.status ?? ''} ${await error.context?.text?.().catch(() => '') ?? error.message}`.slice(0, 300));   // the platform's status, if it fails
  return data; };
const read = async view => { const r = await ask(L, view); expect(r.error).toBeUndefined(); return r; };   // a refusal shows its reason
beforeAll(async () => {
  await keeper();
  [A, M, W, L] = await Promise.all([member('rka', true), member('rkm', false), member('rkw', true), member('rkl')]);
  await ok(server.from('profiles').update({ squad: 'men' }).in('id', [A.id, M.id, L.id]));
  await ok(server.from('profiles').update({ results_to: 'Liam' }).eq('id', L.id));   // L: a member down as Liam in the sheets
  await ok(server.from('profiles').update({ squad: 'women' }).eq('id', W.id));
}, 30000);
afterAll(tidy);

test('piece attendance: the Attendance tab of the erg sheet, a row per rower with the last 3 weeks and the season', async () => {
  const { attendance } = await read('attendance');   // the copy's figures move with the date, so only their form is checked
  expect(attendance.length).toBeGreaterThanOrEqual(25);
  expect(attendance.map(r => r.name)).toEqual(expect.arrayContaining(['Artur', 'Liam', 'Glen', 'SQ']));
  for (const r of attendance) { expect(r.pct3).toMatch(/^(\d+%|–)$/); expect(r.pct).toMatch(/^\d+%$/); expect(r.pieces).toMatch(/^[\d.]+\/\d+/); }
  const [a, b] = await Promise.all([read('erg'), read('attendance')]);   // asked together, both come back
  expect(a.erg.length).toBeGreaterThan(0); expect(b.attendance.length).toBe(attendance.length);
}, 60000);

test('erg rankings: every session Liam did, hidden tabs too, newest first, with its table (everyone in it), row colours and key', async () => {
  const { erg } = await read('erg');
  expect(erg.length).toBeGreaterThanOrEqual(27);
  for (const s of erg) expect(s.rows.some(r => r.cells[1] === 'Liam')).toBe(true);
  expect(erg.some(x => x.title === 'Week 4: 3x1250m')).toBe(false);                         // Liam has no result there
  expect(erg.map(s => s.date)).toEqual([...erg.map(s => s.date)].sort().reverse());
  expect(erg[0]).toMatchObject({ title: "Week 10: 8x1' on7'r", date: '2026-11-13', workout: '8x1min 7min rest' });
  const s = erg.find(x => x.title === "Week 10: 8x500m 5'r");
  expect(s.columns.slice(0, 4)).toEqual(['Rank', 'Name', 'Split/500m', 'Rate']);   // Time/Distance is empty for everyone, so it's left out
  expect(s.rows[0].cells.slice(0, 3)).toEqual(['1', 'Liam', '1:30.2']);
  expect(s.rows.find(r => r.cells[1] === 'Ian').colour).not.toBe(null);
  expect(s.rows.some(r => r.cells[1] === 'Stevie')).toBe(false);                     // no result, not shown
  expect(s.key.map(k => k.text)).toContain('RP3');
  expect(erg.find(x => x.title === 'October 2k')).toMatchObject({ date: '2026-10-30', workout: '2k Test' });   // hidden in the sheet, still shown
  expect(erg.find(x => x.title === 'Week 4: 6x500m').date).toBe('2026-09-28');                                // "28/09/2026 (TRIALS WEEK)"
  expect(erg.at(-1).title).toBe('Pre Season 2K');                                                              // the oldest last
  for (const t of ['TEMPLATE', 'Attendance', 'Pre Season Graph', 'Squad List']) expect(erg.some(x => x.title === t)).toBe(false);   // not sessions
}, 30000);

test('mileage: the weeks and months someone has done something in, newest first, without the notes column', async () => {
  const { miles } = await read('miles');
  // the copy still gets this week's km from Artur's own sheet, so newer weeks can appear: the weeks as copied are checked by name
  const wk = miles.weeks.map(w => w.week), w10 = miles.weeks.find(w => w.week === '10');
  expect(wk).toEqual([...wk].sort((a, b) => b - a)); expect(wk.slice(-5)).toEqual(['10', '9', '8', '7', '6']);
  expect(w10).toMatchObject({ month: 'November', date: '9/11' }); expect(w10.avg).toBeGreaterThan(0);
  expect(w10.people[0]).toEqual({ name: 'Eoin', km: 112 });
  expect(JSON.stringify(miles)).not.toMatch(/Note/);
  expect(miles.months.map(m => m.month)).toEqual(['November', 'October']);
  const nov = miles.months[0].people;   // Artur's km come in from his own sheet, so his November total can grow
  expect(nov[0]).toMatchObject({ rank: '1', name: 'Artur' }); expect(nov[0].km).toBeGreaterThanOrEqual(230.5); expect(nov).toContainEqual({ rank: '2', name: 'Rowan', km: 218 });
  expect(miles.months[1].people[0]).toEqual({ rank: '1', name: 'Adam Grace', km: 340 });
}, 30000);

test('the Spreadsheet button: your own tab in the men\'s sheet, or your own sheet', async () => {
  const doc = id => `https://docs.google.com/spreadsheets/d/${id}/edit`;
  expect(await ask(A, 'sheet')).toEqual({ sheet: { url: doc(MEN) } });                      // no tab named after them: the sheet's first page
  await ok(server.from('profiles').update({ results_to: 'Sean' }).eq('id', A.id));           // a nickname: Sean's tab (sheet 127)
  expect(await ask(A, 'sheet')).toEqual({ sheet: { url: doc(MEN) + '#gid=127' } });
  await ok(server.from('profiles').update({ results_to: doc(REAL_OWN) }).eq('id', A.id));   // their own sheet (on the test project, its copy)
  expect(await ask(A, 'sheet')).toEqual({ sheet: { url: doc(OWN) } });
  await ok(server.from('profiles').update({ results_to: null }).eq('id', A.id));
  const drop = await copyTab(`Test ${run} rka`);                                                 // a tab named after them, added just now: found at once
  try {
    const gid = (await google(MEN, 'GET', '?fields=sheets.properties(title,sheetId)')).sheets.find(s => s.properties.title === `Test ${run} rka`).properties.sheetId;
    expect(await ask(A, 'sheet')).toEqual({ sheet: { url: doc(MEN) + '#gid=' + gid } });
  } finally { await drop(); }
}, 60000);

test('only the sessions you took part in: another rower gets theirs; admins get them all', async () => {
  await ok(server.from('profiles').update({ results_to: 'Cian Hynes' }).eq('id', M.id));
  try {
    expect((await ask(M, 'erg')).erg.map(s => s.title).sort()).toEqual(['Week 7: 3x18mins', 'Week 7: 5x5mins', "Week 7: 8x1'on7'r", "Week 9: 8x500m 5'r"]);
  } finally { await ok(server.from('profiles').update({ results_to: null }).eq('id', M.id)); }
  const all = (await ask(A, 'erg')).erg;                                                // A: an admin, whose name isn't in the erg sheet, still gets every session
  expect(all.length).toBeGreaterThanOrEqual(28); expect(all.some(x => x.title === 'Week 4: 3x1250m')).toBe(true);
}, 30000);

test('the whole men\'s squad can see them, members too; other squads can\'t', async () => {
  expect(await ask(M, 'erg')).toEqual({ erg: [] });                                     // (M is in no session)                         // M: a member of the men's squad
  expect((await ask(M, 'attendance')).attendance.length).toBeGreaterThan(0);
  expect(await ask(W, 'erg')).toEqual({ error: 'The tracker is only for the men\'s squad for now.' });   // W: an admin in the women's squad
  expect(await ask(A, 'other')).toEqual({ error: 'Choose erg or miles.' });
}, 30000);

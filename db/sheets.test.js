// The tracker function writing the Google Sheets, on the TEST COPIES of the sheets only (the test project's TEST_SHEETS
// sends every sheet to its copy). Each run works on its own copy of a rower's tab, removed again at the end.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { server, run, ok, keeper, member, tidy } from './helpers.js';
import { google, cell, MEN, OWN, REAL_OWN, REAL_MEN, WHITE, GREEN, ORANGE, copyTab } from './google.js';

const TAB = `Test ${run} sha`;   // A's tab, named after A
let A, B, dropTab;
const session = async (day, start_time, type, who) => {
  const [s] = await ok(server.from('sessions').insert({ day, start_time, type, row_limit: type === 'run' ? null : 20, note: `test ${run} sheets` }).select('id'));
  await ok(server.from('signups').insert({ session_id: s.id, member: who.id })); return s.id;
};
const put = async (who, s, kind, metres, seconds = null) => {
  expect(await who.rpc('save_tracker_entry', { p_session: s, p_kind: kind, p_metres: metres, p_seconds: seconds })).toBe(null);
  const { data, error } = await who.c.functions.invoke('tracker', { body: { session: s } }); if (error) throw error; return data.error;
};
const has = async (who, s) => (await who.c.functions.invoke('tracker', { body: { session: s, check: true } })).data;   // km already in the cell, before saving
const takeOff = async (who, s) => { expect(await who.rpc('remove_tracker_entry', { p_session: s })).toBe(null); return (await who.c.functions.invoke('tracker', { body: { session: s } })).data.error; };

beforeAll(async () => {
  await keeper();
  [A, B] = await Promise.all([member('sha', true), member('shb', true)]);
  dropTab = await copyTab(TAB);   // weeks 6 to 9 of Sean's tab, so week 10 is missing
  await ok(server.from('profiles').update({ squad: 'men' }).eq('id', A.id));
  await ok(server.from('profiles').update({ squad: 'men', results_to: `https://docs.google.com/spreadsheets/d/${REAL_OWN}/edit#gid=0` }).eq('id', B.id));
}, 30000);
afterAll(async () => { if (dropTab) await dropTab(); await tidy(); });

test('writes km into the right cell of the men\'s sheet, over what is there, with its colour, and takes it off again', async () => {
  const tue = await session('2026-11-03', '06:00', 'erg', A), wed = await session('2026-11-04', '18:00', 'erg', A), run_ = await session('2026-11-07', '09:00', 'run', A);
  expect(await has(A, tue)).toEqual({ has: 0 });                                       // nothing there yet
  expect(await put(A, tue, 'erg', 6001)).toBe(null);                                   // Tuesday AM says "Weights": into the PM, rounded up
  expect(await cell(MEN, TAB, 'G7')).toEqual({ value: 'Weights ', colour: WHITE });
  expect(await cell(MEN, TAB, 'H7')).toEqual({ value: 6.1, colour: WHITE });
  expect(await has(A, tue)).toEqual({ has: 0 });                                       // only its own km there: nothing to ask
  expect(await put(A, tue, 'bike', 12000)).toBe(null);                                 // changed to bike: half of 12 km, green
  expect(await cell(MEN, TAB, 'H7')).toEqual({ value: 6, colour: GREEN });
  expect(await has(A, wed)).toEqual({ has: 21 });                                      // Wednesday PM has 21: the app asks first
  expect(await put(A, wed, 'erg', 5000)).toBe(null);                                   // overwritten
  expect(await cell(MEN, TAB, 'J7')).toEqual({ value: 5, colour: WHITE });
  expect(await put(A, run_, 'run', 10000)).toBe(null);                                 // Saturday AM, orange
  expect(await cell(MEN, TAB, 'O7')).toEqual({ value: 10, colour: ORANGE });
  expect(await cell(MEN, TAB, 'S7')).toMatchObject({ value: 20 + 6 + 5 + 10 });        // the week's total, with the 21 gone
  expect((await ok(A.c.from('tracker_entries').select('sheet_km, sheet_half, error').eq('session_id', tue)))[0]).toEqual({ sheet_km: 6, sheet_half: 1, error: null });

  for (const s of [tue, wed, run_]) expect(await takeOff(A, s)).toBe(null);           // removed: the cells empty (the 21 it replaced doesn't come back)
  expect(await cell(MEN, TAB, 'H7')).toEqual({ value: '', colour: WHITE });
  expect(await cell(MEN, TAB, 'J7')).toEqual({ value: '', colour: WHITE });
  expect(await cell(MEN, TAB, 'O7')).toEqual({ value: '', colour: WHITE });
  expect(await ok(A.c.from('tracker_entries').select('id'))).toEqual([]);
}, 120000);   // about 20 sheet reads and writes: Google slows the robot down when it reads a lot in a minute

test('adds the week\'s row when the sheet doesn\'t have it yet', async () => {
  const thu = await session('2026-11-12', '06:30', 'erg', A);                          // week 10 (9/11) isn't in the tab
  expect(await put(A, thu, 'erg', 8000)).toBe(null);
  const { values } = await google(MEN, 'GET', `/values/${encodeURIComponent(`'${TAB}'!A8:S8`)}?valueRenderOption=UNFORMATTED_VALUE`);
  expect(values[0].slice(0, 3)).toEqual(['', 10, 46335]);                              // the next week number and its Monday
  expect(values[0][10]).toBe(8);                                                       // Thursday AM is K
  expect(values[0][18]).toBe(8);                                                       // and its total, from the copied formula
  expect(await takeOff(A, thu)).toBe(null);
}, 60000);

test('someone\'s own sheet: km into By Session (Kms) and their time into By Session (Mins)', async () => {
  const tue = await session('2026-11-03', '07:00', 'erg', B);                          // the test copy: Tuesday AM 21 km and 85 minutes, PM "Weights" and 50
  const at = t => `'By Session (${t})'!G9`, put0 = (t, v) => google(OWN, 'PUT', `/values/${encodeURIComponent(at(t))}?valueInputOption=RAW`, { values: [[v]] });
  await Promise.all([put0('Kms', 21), put0('Mins', 85)]);                             // the copy's cells as copied (each run leaves them so again)
  try {
    expect(await has(B, tue)).toEqual({ has: 21 });
    expect(await put(B, tue, 'erg', 6000, 1830)).toBe(null);
    expect((await cell(OWN, 'By Session (Kms)', 'G9')).value).toBe(6);                // over the 21
    expect((await cell(OWN, 'By Session (Mins)', 'G9')).value).toBeCloseTo(30.3, 2);   // 30:30 written as 30.30 (minutes.seconds), over the 85
    expect(await put(B, tue, 'erg', 6000)).toBe(null);                                 // the time taken out again: that cell empties
    expect((await cell(OWN, 'By Session (Mins)', 'G9')).value).toBe('');
    expect(await takeOff(B, tue)).toBe(null);
    expect((await cell(OWN, 'By Session (Kms)', 'G9')).value).toBe('');
  } finally { await Promise.all([put0('Kms', 21), put0('Mins', 85)]); }
}, 60000);

test('no tab named after them: the entry is kept with the reason, and works once the tab is there', async () => {
  const C = await member('shc', true), name = `Test ${run} shc`;
  await ok(server.from('profiles').update({ squad: 'men', results_to: `https://docs.google.com/spreadsheets/d/${REAL_MEN}/edit` }).eq('id', C.id));   // a link to the squad's sheet is just the squad's sheet
  const s = await session('2026-11-05', '06:00', 'erg', C), why = `There's no tab called ${name} or Test in the squad's spreadsheet. Rename the tab to the name in the app.`;
  expect(await put(C, s, 'erg', 4000)).toBe(why);
  expect((await ok(C.c.from('tracker_entries').select('error, sheet_km').eq('session_id', s)))[0]).toEqual({ error: why, sheet_km: null });
  const drop = await copyTab(name.toLowerCase());                                       // any case
  try {
    expect((await C.c.functions.invoke('tracker', { body: { session: s } })).data.error).toBe(null);   // trying again
    expect(await cell(MEN, name.toLowerCase(), 'K7')).toMatchObject({ value: 4 });
    expect(await takeOff(C, s)).toBe(null);
  } finally { await drop(); }
}, 60000);

test('a nickname saved on the account (Daniel Fleming\'s tab is "Glen"): into that tab', async () => {
  const D = await member('shd', true);
  await ok(server.from('profiles').update({ squad: 'men', results_to: TAB }).eq('id', D.id));   // A's tab stands in for the nickname
  const fri = await session('2026-11-06', '06:00', 'erg', D);
  expect(await put(D, fri, 'erg', 3000)).toBe(null);
  expect(await cell(MEN, TAB, 'M7')).toMatchObject({ value: 3 });
  expect(await takeOff(D, fri)).toBe(null);
  expect(await cell(MEN, TAB, 'M7')).toMatchObject({ value: '' });
}, 60000);

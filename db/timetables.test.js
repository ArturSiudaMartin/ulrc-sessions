// Saving and deleting timetables on the server: admins only, checked again, and a month saved again replaces it.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { server, ok, keeper, member, tidy } from './helpers.js';

const MONTH = '2099-01-01';   // far in the future, so it never clashes with a real month in the test project
let A, M;
beforeAll(async () => { await keeper(); [A, M] = await Promise.all([member('tta', true), member('ttm')]); });
afterAll(async () => { await server.from('timetables').delete().eq('month', MONTH); await tidy(); });
const day = { '2099-01-05': [{ type: 'erg', label: 'Ergo', blocks: [{ n: '8', piece: '500m', rate: 'RP' }] }, { type: 'weights', label: 'GYM 1', plan: 'GYM 1' }], '2099-01-11': [] };

test('only admins save and delete timetables', async () => {
  expect(await M.rpc('save_timetable', { p_month: MONTH, p_source: 'x.pdf', p_days: day })).toBe('Only admins can do that.');
  expect(await M.rpc('delete_timetable', { p_month: MONTH })).toBe('Only admins can do that.');
  expect((await M.c.from('timetables').insert({ month: MONTH, days: {} })).error).toBeTruthy();
});

test('saving checks the days again, and saving a month again replaces it', async () => {
  const save = (days, month = MONTH) => A.rpc('save_timetable', { p_month: month, p_source: 'Jan_99.pdf', p_days: days });
  expect(await save(day, '2099-01-15')).toBe('Pick the month and year.');
  expect(await save({})).toBe('The timetable has no days in it.');
  expect(await save({ 'soon': [] })).toBe('A day in the timetable could not be read.');
  expect(await save({ '2099-01-05': [{ type: 'swim', label: 'Swim' }] })).toBe('Check 05/01/2099: each session needs a type and a name, up to 40 characters.');
  expect(await save({ '2099-01-05': [{ type: 'erg', label: '' }] })).toMatch(/^Check 05\/01\/2099/);
  expect(await save(day)).toBe(null);
  expect((await ok(M.c.from('timetables').select('days').eq('month', MONTH)))[0].days).toEqual(day);   // members can read it
  expect(await save({ '2099-01-06': [{ type: 'run', label: 'Run', note: '10k Club Run' }] })).toBe(null);
  expect((await ok(server.from('timetables').select('days').eq('month', MONTH))).map(t => Object.keys(t.days))).toEqual([['2099-01-06']]);
  expect(await A.rpc('delete_timetable', { p_month: MONTH })).toBe(null);
  expect(await ok(server.from('timetables').select().eq('month', MONTH))).toEqual([]);
});

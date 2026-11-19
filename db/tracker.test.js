// Tracker entries on the server: who can add one, to which sessions, and what is refused. (Writing the sheet: db/sheets.test.js.)
import { test, expect, beforeAll, afterAll } from 'vitest';
import { server, run, ok, keeper, member, tidy, day } from './helpers.js';

let A, W, M, N, erg, run_, weights, later, notIn;
const session = async (v, who) => {
  const [s] = await ok(server.from('sessions').insert({ row_limit: v.type === 'run' ? null : 20, note: `test ${run} tracker`, ...v }).select('id'));
  if (who) await ok(server.from('signups').insert(who.map(m => ({ session_id: s.id, member: m.id }))));
  return s.id;
};
beforeAll(async () => {
  await keeper();
  [A, W, M, N] = await Promise.all([member('tra', true), member('trw', true), member('trm'), member('trn')]);   // N: a member with no squad
  await ok(server.from('profiles').update({ squad: 'men', results_to: 'Test' }).in('id', [A.id, M.id]));   // W: an admin with no squad
  await ok(server.from('profiles').update({ squad: 'women' }).eq('id', W.id));
  [erg, run_, weights, later, notIn] = await Promise.all([
    session({ day: day(-1), start_time: '06:00', type: 'erg' }, [A, W, M, N]), session({ day: day(-2), start_time: '18:00', type: 'run' }, [A]),
    session({ day: day(-1), start_time: '07:00', type: 'weights' }, [A]), session({ day: day(1), start_time: '06:00', type: 'erg' }, [A]),
    session({ day: day(-3), start_time: '06:00', type: 'erg' })]);
});
afterAll(tidy);
const save = (who, s, kind, metres, seconds = null) => who.rpc('save_tracker_entry', { p_session: s, p_kind: kind, p_metres: metres, p_seconds: seconds });
const mine = async who => ok(who.c.from('tracker_entries').select('session_id, kind, metres, seconds, removed'));

test('men\'s squad admins add, change and remove an entry on a session that has started', async () => {
  expect(await save(A, erg, 'erg', 6000)).toBe(null);
  expect(await mine(A)).toEqual([{ session_id: erg, kind: 'erg', metres: 6000, seconds: null, removed: false }]);
  expect(await save(A, erg, 'bike', 12000, 1800)).toBe(null);                          // changed: still one entry
  expect(await mine(A)).toEqual([{ session_id: erg, kind: 'bike', metres: 12000, seconds: 1800, removed: false }]);
  expect(await save(A, run_, 'erg', 5000)).toBe(null); expect(await save(A, run_, 'run', 10000)).toBe(null);   // runs take erg, bike or run
  expect(await A.rpc('remove_tracker_entry', { p_session: run_ })).toBe(null);          // nothing in the sheet yet: gone at once
  expect((await mine(A)).map(e => e.session_id)).toEqual([erg]);
  await ok(server.from('tracker_entries').update({ sheet_km: 6 }).eq('member', A.id));   // as if it were in the sheet
  expect(await A.rpc('remove_tracker_entry', { p_session: erg })).toBe(null);
  expect(await mine(A)).toMatchObject([{ session_id: erg, removed: true }]);           // waits for the sheet to be updated
  expect(await save(A, erg, 'erg', 7000)).toBe(null);                                  // and can be put back
  expect(await mine(A)).toMatchObject([{ removed: false, metres: 7000 }]);
});

test('a member of the men\'s squad (not an admin) can use the tracker too, and sees only their own entries', async () => {
  expect(await save(M, erg, 'erg', 8000)).toBe(null);
  expect(await mine(M)).toEqual([{ session_id: erg, kind: 'erg', metres: 8000, seconds: null, removed: false }]);
  expect((await mine(A)).map(e => e.session_id)).toEqual([erg]);                      // A's own entry only, not M's
  expect(await M.rpc('remove_tracker_entry', { p_session: erg })).toBe(null); expect(await mine(M)).toEqual([]);
});

test('refused: other people, other sessions, wrong kinds and distances; a session still to come is fine', async () => {
  const no = 'The tracker is only for the men\'s squad for now.';
  expect(await save(N, erg, 'erg', 6000)).toBe(no);                                    // a member with no squad
  expect(await save(W, erg, 'erg', 6000)).toBe(no);                                    // an admin in another squad
  expect(await save(A, weights, 'erg', 6000)).toBe('Only erg and run sessions go in the tracker.');
  expect(await save(A, notIn, 'erg', 6000)).toBe('You are not signed up to that session.');
  expect(await save(A, later, 'erg', 6000)).toBe(null); expect(await A.rpc('remove_tracker_entry', { p_session: later })).toBe(null);   // tomorrow's session: allowed
  expect(await save(A, erg, 'run', 6000)).toBe('Choose Erg or Bike.');
  expect(await save(A, run_, 'swim', 6000)).toBe('Choose Run, Erg or Bike.');
  for (const m of [0, -5, 100001, null]) expect(await save(A, erg, 'erg', m)).toBe('Enter the distance in metres, up to 100000.');
  expect(await save(A, erg, 'erg', 6000, 90000)).toBe('Enter a time under 24 hours.');
  expect(await save(A, crypto.randomUUID(), 'erg', 6000)).toBe('That session no longer exists.');
  await M.c.from('tracker_entries').insert({ member: M.id, session_id: erg, day: day(-1), start_time: '06:00', kind: 'erg', metres: 5 });   // no writing the table directly
  expect(await mine(M)).toEqual([]);
  expect((await ok(M.c.from('tracker_entries').select('id'))).length).toBe(0);         // and nobody sees anyone else's
});

// Squads on the server: only admins put members in a squad and say where their erg results go; members see their own.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { server, ok, keeper, member, tidy } from './helpers.js';

let A, M;
beforeAll(async () => { await keeper(); [A, M] = await Promise.all([member('sqa', true), member('sqm')]); });
afterAll(tidy);
const mine = async who => (await who.rpc('my_account'))[0];
const listed = async id => (await A.rpc('admin_users')).find(u => u.id === id);

test('admins set a squad and where results go; members see their own', async () => {
  expect(await mine(M)).toMatchObject({ squad: null, results_to: null });
  expect(await A.rpc('set_squad', { p_user: M.id, p_squad: 'men', p_results_to: '  Sean Hayes ' })).toBe(null);
  expect(await mine(M)).toMatchObject({ squad: 'men', results_to: 'Sean Hayes' });       // spaces trimmed
  expect(await listed(M.id)).toMatchObject({ squad: 'men', results_to: 'Sean Hayes' });
  expect(await A.rpc('set_squad', { p_user: M.id, p_squad: '', p_results_to: '' })).toBe(null);   // cleared again
  expect(await mine(M)).toMatchObject({ squad: null, results_to: null });
});

test('members cannot set squads, and bad values are refused', async () => {
  expect(await M.rpc('set_squad', { p_user: M.id, p_squad: 'men', p_results_to: 'Me' })).toBe('Only admins can do that.');
  expect(await A.rpc('set_squad', { p_user: M.id, p_squad: 'coxes', p_results_to: '' })).toBe('Choose Men, Women or No squad.');
  expect(await A.rpc('set_squad', { p_user: M.id, p_squad: 'men', p_results_to: 'x'.repeat(201) })).toBe('Where results go can be up to 200 characters.');
  await M.c.from('profiles').update({ squad: 'men' }).eq('id', M.id);                  // no writing the table directly
  expect(await mine(M)).toMatchObject({ squad: null });
  await ok(server.from('profiles').update({ removed_at: new Date().toISOString() }).eq('id', M.id));
  expect(await A.rpc('set_squad', { p_user: M.id, p_squad: 'men', p_results_to: '' })).toBe('That account no longer exists.');
});

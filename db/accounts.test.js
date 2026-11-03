// Accounts on the server: sign-up checks, names, private emails, admin password resets, removing accounts, forgotten passwords.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { server, client, run, addr, ok, day, keeper, member, track, tidy, again } from './helpers.js';

let A, M, N;
beforeAll(async () => { await keeper(); [A, M, N] = await Promise.all([member('a', true), member('m', false, { contact_email: 'm@example.com' }), member('n')]); });
afterAll(tidy);
const admin = async (who, body) => (await ok(who.c.functions.invoke('admin', { body }))).error;
const forgot = async username => ok(client().functions.invoke('forgot-password', { body: { username, redirect: 'http://localhost:5174/' } }));
const requests = async id => (await ok(server.from('reset_requests').select('at').eq('id', id))).length;
const profile = async id => (await ok(server.from('profiles').select().eq('id', id)))[0];

test('sign-up messages', async () => {
  const c = client(), check = (u, n) => ok(c.rpc('check_signup', { p_username: u, p_name: n }));
  expect(await check('ab', 'Somebody')).toMatch(/^The username needs 3 to 30/);
  expect(await check('no spaces', 'Somebody')).toMatch(/^The username needs/);
  expect(await check(`t${run}fresh`, ' ')).toBe('Enter your name, up to 60 characters.');
  expect(await check(M.username.toUpperCase(), 'Somebody')).toBe('That username is taken. Pick another one.');   // not case-sensitive
  expect(await check(`t${run}fresh`, `test ${run} M`)).toBe('Someone in the club already uses that name. Add your surname\'s initial, for example Sean O.');
  expect(await check(`t${run}fresh`, `Test ${run} M O`)).toBe(null);
});

test('the email is kept apart and only its owner sees it', async () => {
  const meta = (await ok(server.auth.admin.getUserById(M.id))).user.user_metadata;
  expect(JSON.stringify(meta)).not.toContain('m@example.com');                          // not in the login's details
  expect((await M.rpc('my_account'))[0].email).toBe('m@example.com');
  expect((await N.rpc('my_account'))[0].email).toBe(null);
  expect((await N.c.from('private_emails').select()).error).toBeTruthy();                // nobody reads the table
  expect((await A.c.from('private_emails').select()).error).toBeTruthy();                // not even admins
  expect(JSON.stringify(await A.rpc('admin_users'))).not.toContain('m@example.com');
  expect(await N.rpc('set_my_email', { p_email: 'not an email' })).toBe('That doesn\'t look like an email address.');
  expect(await N.rpc('set_my_email', { p_email: ' n@example.com ' })).toBe(null);
  expect((await N.rpc('my_account'))[0].email).toBe('n@example.com');
  expect(await N.rpc('set_my_email', { p_email: '' })).toBe(null);
  expect((await N.rpc('my_account'))[0].email).toBe(null);
});

test('names are unique, ignoring case, and can be changed', async () => {
  expect(await N.rpc('change_name', { p_name: `TEST ${run} m` })).toMatch(/^Someone in the club already uses that name/);
  expect(await N.rpc('change_name', { p_name: '  ' })).toBe('Enter your name, up to 60 characters.');
  expect(await N.rpc('change_name', { p_name: ` Test ${run} N F ` })).toBe(null);
  expect((await profile(N.id)).name).toBe(`Test ${run} N F`);
  expect(await N.rpc('change_name', { p_name: `test ${run} n f` })).toBe(null);          // your own name in other capitals is fine
});

test('admin password reset: a temporary password, then the member must choose their own', async () => {
  const p = await member('reset');
  expect(await admin(M, { action: 'reset', user: p.id, password: 'temporary1' })).toBe('Only admins can do that.');
  expect(await admin(A, { action: 'reset', user: p.id, password: 'short' })).toBe('The temporary password needs at least 8 characters.');
  expect(await admin(A, { action: 'reset', user: crypto.randomUUID(), password: 'temporary1' })).toBe('That account no longer exists.');
  expect(await admin(A, { action: 'reset', user: p.id, password: 'temporary1' })).toBe(null);
  const c = client();
  expect((await again(() => c.auth.signInWithPassword({ email: addr(p.username), password: p.password }))).error.status).toBe(400);   // the old one stops working
  await ok(again(() => c.auth.signInWithPassword({ email: addr(p.username), password: 'temporary1' })));
  expect((await ok(c.rpc('my_account')))[0].must_change_password).toBe(true);
  await ok(c.auth.updateUser({ password: 'my-own-password' }));
  await ok(c.rpc('password_changed'));
  expect((await ok(c.rpc('my_account')))[0].must_change_password).toBe(false);
  expect((await client().functions.invoke('admin', { body: { action: 'reset', user: p.id, password: 'temporary1' } })).data.error).toBe('Please sign in again.');
});

test('removing an account: off upcoming sessions, kept on past ones, login deleted, username free again', async () => {
  const p = await member('gone', false, { contact_email: 'gone@example.com' });
  const mk = async date => { const note = `test ${run} ${crypto.randomUUID()}`; await A.rpc('save_session', { p_id: null, p: { date, time: '07:00', type: 'run', note } }); return (await ok(server.from('sessions').select('id').eq('note', note)))[0].id; };
  const [past, next] = [await mk(day(-3)), await mk(day(30))];
  await ok(server.from('signups').insert([{ session_id: past, member: p.id }]));
  expect(await p.rpc('join_session', { p_session: next })).toBe(null);
  expect(await admin(M, { action: 'remove', user: p.id })).toBe('Only admins can do that.');
  expect(await admin(A, { action: 'remove', user: p.id })).toBe(null);
  const signedUp = async id => (await ok(server.from('signups').select('member').eq('session_id', id))).map(x => x.member);
  expect(await signedUp(next)).toEqual([]);
  expect(await signedUp(past)).toEqual([p.id]);
  expect((await ok(M.c.from('profiles').select('name').eq('id', p.id)))[0].name).toBe(`Test ${run} gone`);   // History keeps the name
  expect((await server.auth.admin.getUserById(p.id)).error).toBeTruthy();                // the login is gone
  expect(await ok(server.from('private_emails').select().eq('id', p.id))).toEqual([]);
  expect(await p.rpc('join_session', { p_session: next })).toBe('Please sign in again.'); // a still-open login can do nothing
  expect(await ok(client().rpc('check_signup', { p_username: p.username, p_name: `Test ${run} gone` }))).toBe(null);   // username and name are free again
  expect(await admin(A, { action: 'remove', user: p.id })).toBe('That account no longer exists.');
});

test('the last admin cannot be removed', async () => {
  const others = (await ok(server.from('profiles').select('id').eq('role', 'admin').is('removed_at', null))).map(p => p.id).filter(id => id !== A.id);
  await ok(server.from('profiles').update({ role: 'member' }).in('id', others));
  try {
    const B = await member('b', true);
    expect(await admin(A, { action: 'remove', user: B.id })).toBe(null);
    const self = await ok(server.rpc('remove_account', { p_user: A.id }));              // even straight on the server
    expect(self).toBe('The club must always have at least one admin.');
    expect((await profile(A.id)).removed_at).toBe(null);
  } finally {   // the real admins get their role back even if the test fails
    await ok(server.from('profiles').update({ role: 'admin' }).in('id', others));
  }
});

test('forgot password: same reply for everyone, at most 3 links an hour', async () => {
  expect(await forgot('nobody-' + run)).toEqual({ ok: true });
  expect(await forgot(N.username)).toEqual({ ok: true });                               // no email on the account
  expect(await requests(N.id)).toBe(0);
  for (let i = 0; i < 4; i++) expect(await forgot(M.username.toUpperCase())).toEqual({ ok: true });
  expect(await requests(M.id)).toBe(3);
});

test('a reset link signs the member in to choose a new password', async () => {
  const { properties } = await ok(server.auth.admin.generateLink({ type: 'recovery', email: addr(M.username) }));
  const c = client();
  await ok(again(() => c.auth.verifyOtp({ token_hash: properties.hashed_token, type: 'recovery' })));
  await ok(c.auth.updateUser({ password: 'chosen-after-reset' }));
  await ok(again(() => client().auth.signInWithPassword({ email: addr(M.username), password: 'chosen-after-reset' })));
});

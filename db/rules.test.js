// Server-side rules, checked against the Supabase TEST project in .env, as real signed-in members and admins.
// Every account and session made here is removed again at the end.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: pub, SUPABASE_SECRET_KEY: secret } = process.env;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(url, secret, opts);   // the secret key, for setting up and tidying only
const run = Date.now().toString(36);              // marks everything this run makes
const KEEPER = '00000000-0000-4000-8000-00000000000a';   // a standing test admin, so test admins can be tidied away
const made = [];
const ok = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
const addr = u => `${u}@users.ulrc.invalid`;

async function member(tag, admin = false) {
  const username = `t${run}${tag}`, password = crypto.randomUUID();
  const { user } = await ok(server.auth.admin.createUser({ email: addr(username), password, email_confirm: true, user_metadata: { name: 'Test ' + tag } }));
  made.push(user.id);
  if (admin) await ok(server.from('profiles').update({ role: 'admin' }).eq('id', user.id));
  const c = createClient(url, pub, opts);
  await ok(c.auth.signInWithPassword({ email: addr(username), password }));
  return { id: user.id, c, rpc: async (f, a) => ok(c.rpc(f, a)) };
}
const day = n => { const d = new Date(Date.now() + n * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin' }).format(d); };
let A, B, M, N, O;   // admins A and B; members M, N and O
async function session(f) {   // creates a session as admin A and returns it
  const note = `test ${run} ${crypto.randomUUID()}`;
  expect(await A.rpc('save_session', { p_id: null, p: { date: day(1), time: '07:00', type: 'erg', ...f, note } })).toBe(null);
  return (await ok(server.from('sessions').select().eq('note', note)))[0];
}
const signups = async id => ok(server.from('signups').select('member, bike, seq').eq('session_id', id).order('seq'));

beforeAll(async () => {
  await ok(server.from('profiles').upsert({ id: KEEPER, name: 'Test keeper', username: 'testkeeper', role: 'admin' }));
  [A, B, M, N, O] = await Promise.all([member('a', true), member('b', true), member('m'), member('n'), member('o')]);
});
afterAll(async () => {
  await ok(server.from('sessions').delete().like('note', `test ${run}%`));
  await ok(server.from('plans').delete().like('name', `%${run}%`));
  await ok(server.from('profiles').update({ role: 'admin' }).eq('id', KEEPER));
  await ok(server.from('signups').delete().in('member', made));
  await ok(server.from('profiles').delete().in('id', made));
  for (const id of made) await ok(server.auth.admin.deleteUser(id));
});

test('people who are not signed in see nothing and can do nothing', async () => {
  const anon = createClient(url, pub, opts);
  const s = await session({});
  expect((await anon.from('sessions').select()).data ?? []).toEqual([]);
  expect((await anon.from('profiles').select('name')).data ?? []).toEqual([]);
  expect((await anon.rpc('join_session', { p_session: s.id })).error).toBeTruthy();
});

test('members read sessions and names, but never usernames', async () => {
  const s = await session({});
  expect((await ok(M.c.from('sessions').select('id').eq('id', s.id))).length).toBe(1);
  expect((await ok(M.c.from('profiles').select('name').eq('id', A.id)))[0].name).toBe('Test a');
  expect((await M.c.from('profiles').select('username')).error).toBeTruthy();
  expect((await M.c.from('profiles').select('*')).error).toBeTruthy();
});

test('members cannot change anything directly, or make themselves admin', async () => {
  const s = await session({});
  expect((await M.c.from('sessions').insert({ day: day(1), start_time: '07:00', type: 'run' })).error).toBeTruthy();
  expect((await M.c.from('signups').insert({ session_id: s.id, member: M.id })).error).toBeTruthy();
  expect((await M.c.from('profiles').update({ role: 'admin' }).eq('id', M.id)).error).toBeTruthy();
  expect((await M.c.from('sessions').delete().eq('id', s.id)).error).toBeTruthy();
  for (const [f, a] of [['save_session', { p_id: null, p: { date: day(1), time: '07:00', type: 'run' } }], ['delete_session', { p_id: s.id }],
    ['save_plans', { p: [{ name: 'x', exercises: [{ name: 'Squat' }] }] }], ['delete_plan', { p_id: s.id }], ['admin_remove_signup', { p_session: s.id, p_member: A.id }],
    ['set_role', { p_user: M.id, p_role: 'admin' }], ['decide_admin_request', { p_user: M.id, p_approve: true }]])
    expect(await M.rpc(f, a)).toBe('Only admins can do that.');
  expect(await M.rpc('admin_users')).toEqual([]);
  expect((await ok(server.from('profiles').select('role').eq('id', M.id)))[0].role).toBe('member');
  expect((await M.c.rpc('is_admin')).error).toBeTruthy();                          // helpers can't be called at all
  expect((await M.c.rpc('lock_session', { p_session: s.id })).error).toBeTruthy();
});

test('saving a session checks every field again on the server', async () => {
  const bad = async p => A.rpc('save_session', { p_id: null, p: { date: day(1), time: '07:00', type: 'erg', ...p } });
  expect(await bad({ date: '2026-02-31' })).toBe('Pick a date.');
  expect(await bad({ date: 'soon' })).toBe('Pick a date.');
  expect(await bad({ time: '7.00' })).toBe('Enter the start time as HH:MM or HH.MM, 24-hour, for example 17:00 or 17.00.');
  expect(await bad({ time: '24:00' })).toMatch(/^Enter the start time/);
  expect(await bad({ type: 'swim' })).toBe('Choose a type.');
  for (const limit of [0, '0', 2.5, '-1', 'x']) expect(await bad({ limit })).toBe('The limit must be a whole number, 1 or more.');
  expect(await bad({ note: 'x'.repeat(301) })).toBe('The note can be up to 300 characters.');
  expect(await bad({ blocks: [{ piece: 'y'.repeat(41) }] })).toMatch(/^The pieces could not be saved/);
  expect(await bad({ blocks: [{ weight: '80kg' }] })).toMatch(/^The pieces could not be saved/);
  expect(await bad({ type: 'weights', planId: crypto.randomUUID() })).toBe('That plan can no longer be picked.');
  const e = await session({ blocks: [{ n: '6', piece: '2k', rest: '5min', rate: '26' }] });
  expect([e.period, e.row_limit, e.blocks]).toEqual(['morning', 20, [{ n: '6', piece: '2k', rest: '5min', rate: '26' }]]);   // the limit defaults to 20
  const r = await session({ type: 'run', limit: 9, blocks: [{ n: '1' }] });
  expect([r.row_limit, r.blocks]).toEqual([null, []]);                                 // runs have no limit and no pieces
  expect((await session({ time: '12:01' })).period).toBe('evening');
});

test('editing keeps sign-ups and the timetable link; changing type clears what no longer applies', async () => {
  const s = await session({ limit: 3, tt: '2026-11-03#0' });
  await M.rpc('join_session', { p_session: s.id, p_bike: true }); await N.rpc('join_session', { p_session: s.id });
  expect(await A.rpc('save_session', { p_id: s.id, p: { date: day(1), time: '07:15', type: 'erg', limit: 1, note: s.note } })).toBe(null);
  expect((await signups(s.id)).length).toBe(2);                                         // lowering the limit removes no one
  expect((await ok(server.from('sessions').select('tt').eq('id', s.id)))[0].tt).toBe('2026-11-03#0');
  expect(await A.rpc('save_session', { p_id: s.id, p: { date: day(1), time: '07:15', type: 'weights', note: s.note } })).toBe(null);
  expect((await signups(s.id)).some(x => x.bike)).toBe(false);                          // no bikes once it isn't erg
  expect(await A.rpc('save_session', { p_id: crypto.randomUUID(), p: { date: day(1), time: '07:00', type: 'run' } })).toBe('That session no longer exists.');
});

test('join, leave, full sessions and bikes', async () => {
  const s = await session({ limit: 1, date: day(20) });
  expect(await M.rpc('join_session', { p_session: s.id })).toBe(null);
  expect(await M.rpc('join_session', { p_session: s.id })).toBe('Already signed up.');
  expect(await N.rpc('join_session', { p_session: s.id })).toBe('Session full');
  expect(await N.rpc('join_session', { p_session: s.id, p_bike: true })).toBe(null);   // on bike stays open when full
  expect(await N.rpc('toggle_bike', { p_session: s.id })).toBe('Session full');        // no switching to rowing while full
  expect(await M.rpc('toggle_bike', { p_session: s.id })).toBe(null);                  // rowing to bike frees the place
  expect(await N.rpc('toggle_bike', { p_session: s.id })).toBe(null);
  expect((await signups(s.id)).map(x => [x.member, x.bike])).toEqual([[M.id, true], [N.id, false]]);   // join order kept
  expect(await M.rpc('leave_session', { p_session: s.id })).toBe(null);
  const b = await session({ limit: 20, date: day(21) });
  for (const x of [A, B, M, N]) expect(await x.rpc('join_session', { p_session: b.id, p_bike: true })).toBe(null);
  expect(await O.rpc('join_session', { p_session: b.id, p_bike: true })).toBe('Bikes full');
  expect(await O.rpc('join_session', { p_session: b.id })).toBe(null);
  expect(await O.rpc('toggle_bike', { p_session: b.id })).toBe('Bikes full');
  const w = await session({ type: 'weights', time: '18:00', date: day(21) });
  expect(await O.rpc('join_session', { p_session: w.id, p_bike: true })).toBe('Only erg sessions have on bike.');
  expect(await O.rpc('toggle_bike', { p_session: w.id })).toBe('Not available.');
  expect(await O.rpc('join_session', { p_session: crypto.randomUUID() })).toBe('That session no longer exists.');
});

test('one morning and one evening per day; runs don\'t count', async () => {
  const [m1, m2, ev, run1] = [await session({ date: day(2), time: '06:30' }), await session({ date: day(2), time: '12:00', type: 'weights' }),
    await session({ date: day(2), time: '12:01', type: 'weights' }), await session({ date: day(2), time: '07:00', type: 'run' })];
  expect(await M.rpc('join_session', { p_session: m1.id })).toBe(null);
  expect(await M.rpc('join_session', { p_session: m2.id })).toBe('You can only be in one morning session at a time.');
  expect(await M.rpc('join_session', { p_session: ev.id })).toBe(null);
  expect(await M.rpc('join_session', { p_session: run1.id })).toBe(null);
  const other = await session({ date: day(3), time: '06:30' });
  expect(await M.rpc('join_session', { p_session: other.id })).toBe(null);             // another day is fine
});

test('past sessions are read-only for members; admins can still remove names', async () => {
  const p = await session({ date: day(-1) });
  expect(await M.rpc('join_session', { p_session: p.id })).toBe('That session has finished.');
  const t = await session({ date: day(0) });
  expect(await M.rpc('join_session', { p_session: t.id })).toBe(null);                 // today is still upcoming
  expect(await A.rpc('admin_remove_signup', { p_session: t.id, p_member: M.id })).toBe(null);
  expect(await signups(t.id)).toEqual([]);
});

test('two people taking the last place at the same moment: only one gets it', async () => {
  for (let i = 0; i < 5; i++) {
    const s = await session({ limit: 1, date: day(4 + i) });
    const r = await Promise.all([M, N, O].map(x => x.rpc('join_session', { p_session: s.id })));
    expect(r.filter(x => x === null).length).toBe(1);
    expect(r.filter(x => x === 'Session full').length).toBe(2);
    expect((await signups(s.id)).length).toBe(1);
  }
  const b = await session({ date: day(9) });
  await A.rpc('join_session', { p_session: b.id, p_bike: true }); await B.rpc('join_session', { p_session: b.id, p_bike: true });
  await M.rpc('join_session', { p_session: b.id, p_bike: true });
  const r = await Promise.all([N, O].map(x => x.rpc('join_session', { p_session: b.id, p_bike: true })));
  expect(r.sort()).toEqual(['Bikes full', null].sort());                                // the last bike, too
});

test('one member joining two morning sessions at the same moment gets only one', async () => {
  for (let i = 0; i < 3; i++) {
    const [x, y] = [await session({ date: day(10 + i), time: '06:00' }), await session({ date: day(10 + i), time: '08:00' })];
    const r = await Promise.all([x, y].map(s => O.rpc('join_session', { p_session: s.id })));
    expect(r.filter(v => v === null).length).toBe(1);
  }
});

test('weights plans: checked, edited in place, deleted but kept on sessions', async () => {
  const save = p => A.rpc('save_plans', { p });
  expect(await save([{ name: ' ', exercises: [{ name: 'Squat' }] }])).toBe('Give the plan a name.');
  expect(await save([{ name: 'Plan ' + run, exercises: [] }])).toBe('Add at least one exercise.');
  expect(await save([{ name: 'Plan ' + run, exercises: [{ name: '', sets: '3' }] }])).toBe('Each exercise needs a name.');
  expect(await save([{ name: 'Good ' + run, exercises: [{ name: 'Squat' }] }, { name: '', exercises: [{ name: 'Row' }] }])).toBe('Give the plan a name.');
  expect(await ok(server.from('plans').select().like('name', `Good ${run}`))).toEqual([]);   // all or nothing
  expect(await save([{ name: 'Tuesday ' + run, exercises: [{ name: 'Squat', sets: '3', reps: '5', notes: 'Brace' }] }, { name: 'Thursday ' + run, exercises: [{ name: 'Deadlift', sets: '3', reps: '5' }] }])).toBe(null);
  const [tue] = await ok(server.from('plans').select().eq('name', 'Tuesday ' + run));
  const w = await session({ type: 'weights', planId: tue.id, time: '18:00' });
  expect(w.plan_id).toBe(tue.id);
  expect(await save([{ id: tue.id, name: 'Tuesday ' + run, exercises: [{ name: 'Front squat', sets: '3', reps: '5' }] }])).toBe(null);
  expect((await ok(M.c.from('plans').select('exercises').eq('id', tue.id)))[0].exercises[0].name).toBe('Front squat');
  expect(await A.rpc('delete_plan', { p_id: tue.id })).toBe(null);
  expect(await A.rpc('save_session', { p_id: w.id, p: { date: w.day, time: '18:30', type: 'weights', planId: tue.id, note: w.note } })).toBe(null);   // kept on its session
  expect(await A.rpc('save_session', { p_id: null, p: { date: day(1), time: '18:00', type: 'weights', planId: tue.id } })).toBe('That plan can no longer be picked.');
  expect(await save([{ id: tue.id, name: 'Back ' + run, exercises: [{ name: 'Squat' }] }])).toBe('That plan no longer exists.');
});

test('signing up makes a member; ticking the admin box only makes a request', async () => {
  const c = createClient(url, pub, opts), username = `t${run}new`;
  const { data, error } = await c.auth.signUp({ email: addr(username), password: crypto.randomUUID(), options: { data: { name: 'Test new', admin_request: true } } });
  expect(error).toBe(null); made.push(data.user.id);
  expect(data.session).toBeTruthy();                                                    // no email confirmation needed
  const me = (await ok(server.from('profiles').select().eq('id', data.user.id)))[0];
  expect([me.name, me.username, me.role, me.admin_requested]).toEqual(['Test new', username, 'member', true]);
  expect(await ok(c.rpc('set_role', { p_user: data.user.id, p_role: 'admin' }))).toBe('Only admins can do that.');
  expect((await c.auth.signUp({ email: `x${run}@gmail.com`, password: crypto.randomUUID(), options: { data: { name: 'X' } } })).error).toBeTruthy();   // no real emails
  expect((await c.auth.signUp({ email: addr(`t${run}noname`), password: crypto.randomUUID() })).error).toBeTruthy();   // a name is required
  const list = await A.rpc('admin_users');
  expect(list.find(u => u.id === data.user.id)).toMatchObject({ username, admin_requested: true, role: 'member' });
  expect(await A.rpc('decide_admin_request', { p_user: data.user.id, p_approve: false })).toBe(null);
  expect((await ok(server.from('profiles').select('role, admin_requested').eq('id', data.user.id)))[0]).toEqual({ role: 'member', admin_requested: false });
  expect(await A.rpc('decide_admin_request', { p_user: data.user.id, p_approve: true })).toBe('There is no request to decide.');
});

test('approving a request and changing roles', async () => {
  await ok(server.from('profiles').update({ admin_requested: true }).eq('id', N.id));
  expect(await A.rpc('decide_admin_request', { p_user: N.id, p_approve: true })).toBe(null);
  expect(await N.rpc('admin_users')).not.toEqual([]);                                   // N is an admin now
  expect(await N.rpc('set_role', { p_user: N.id, p_role: 'member' })).toBe(null);
  expect(await N.rpc('admin_users')).toEqual([]);
  expect(await A.rpc('set_role', { p_user: M.id, p_role: 'boss' })).toBe('Choose member or admin.');
});

test('the last admin can never be demoted, even by two admins at once', async () => {
  await ok(server.from('profiles').update({ role: 'member' }).eq('id', KEEPER));
  const others = (await ok(server.from('profiles').select('id').eq('role', 'admin').is('removed_at', null))).filter(p => p.id !== A.id && p.id !== B.id);
  expect(others).toEqual([]);                                                           // only A and B are admins now
  const r = await Promise.all([A.rpc('set_role', { p_user: B.id, p_role: 'member' }), B.rpc('set_role', { p_user: A.id, p_role: 'member' })]);
  const admins = await ok(server.from('profiles').select('id').in('id', [A.id, B.id]).eq('role', 'admin'));
  expect(admins.length).toBe(1);                                                        // one change went through, the other was refused
  expect(r.filter(x => x === null).length).toBe(1);
  const last = admins[0].id === A.id ? A : B;
  expect(await last.rpc('set_role', { p_user: last.id, p_role: 'member' })).toBe('The club must always have at least one admin.');
  expect((await server.from('profiles').update({ role: 'member' }).eq('id', last.id)).error.message).toMatch(/at least one admin/);   // not even with the secret key
  expect((await server.from('profiles').delete().eq('id', last.id)).error.message).toMatch(/at least one admin/);
  await ok(server.from('profiles').update({ role: 'admin' }).in('id', [KEEPER, A.id, B.id]));
});

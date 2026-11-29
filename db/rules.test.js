// Server-side rules, checked against the Supabase TEST project in .env, as real signed-in members and admins.
// Every account and session made here is removed again at the end.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { server, client, run, KEEPER, addr, ok, day, keeper, member, track, tidy, again } from './helpers.js';
let A, B, M, N, O;   // admins A and B; members M, N and O
let at = 0;   // each session gets its own start time unless the test picks one: the same session can't run twice at the same time
async function session(f) {   // creates a session as admin A and returns it. Dates are far ahead, so real sessions on the test site never get in the way
  const note = `test ${run} ${crypto.randomUUID()}`;
  expect(await A.rpc('save_session', { p_id: null, p: { date: day(901), time: '05:' + String(at++).padStart(2, '0'), type: 'erg', ...f, note } })).toBe(null);
  return (await ok(server.from('sessions').select().eq('note', note)))[0];
}
const signups = async id => ok(server.from('signups').select('member, bike, seq').eq('session_id', id).order('seq'));

beforeAll(async () => {
  await keeper();
  [A, B, M, N, O] = await Promise.all([member('a', true), member('b', true), member('m'), member('n'), member('o')]);
});
afterAll(tidy);

test('people who are not signed in see nothing and can do nothing', async () => {
  const anon = client();
  const s = await session({});
  expect((await anon.from('sessions').select()).data ?? []).toEqual([]);
  expect((await anon.from('profiles').select('name')).data ?? []).toEqual([]);
  expect((await anon.rpc('join_session', { p_session: s.id })).error).toBeTruthy();
});

test('members read sessions and names, but never usernames', async () => {
  const s = await session({});
  expect((await ok(M.c.from('sessions').select('id').eq('id', s.id))).length).toBe(1);
  expect((await ok(M.c.from('profiles').select('name').eq('id', A.id)))[0].name).toBe(`Test ${run} a`);
  expect((await ok(M.c.from('profiles').select('first_name, last_name').eq('id', A.id)))[0]).toEqual({ first_name: 'Test', last_name: `${run} a` });
  expect((await M.c.from('profiles').select('username')).error).toBeTruthy();
  expect((await M.c.from('profiles').select('*')).error).toBeTruthy();
});

test('members cannot change anything directly, or make themselves admin', async () => {
  const s = await session({});
  expect((await M.c.from('sessions').insert({ day: day(901), start_time: '07:00', type: 'run' })).error).toBeTruthy();
  expect((await M.c.from('signups').insert({ session_id: s.id, member: M.id })).error).toBeTruthy();
  expect((await M.c.from('profiles').update({ role: 'admin' }).eq('id', M.id)).error).toBeTruthy();
  expect((await M.c.from('sessions').delete().eq('id', s.id)).error).toBeTruthy();
  for (const [f, a] of [['save_session', { p_id: null, p: { date: day(901), time: '07:00', type: 'run' } }], ['delete_session', { p_id: s.id }],
    ['save_plans', { p: [{ name: 'x', exercises: [{ name: 'Squat' }] }] }], ['delete_plan', { p_id: s.id }], ['admin_remove_signup', { p_session: s.id, p_member: A.id }],
    ['set_role', { p_user: M.id, p_role: 'admin' }], ['decide_admin_request', { p_user: M.id, p_approve: true }]])
    expect(await M.rpc(f, a)).toBe('Only admins can do that.');
  expect(await M.rpc('admin_users')).toEqual([]);
  expect((await ok(server.from('profiles').select('role').eq('id', M.id)))[0].role).toBe('member');
  expect((await M.c.rpc('is_admin')).error).toBeTruthy();                          // helpers can't be called at all
  expect((await M.c.rpc('lock_session', { p_session: s.id })).error).toBeTruthy();
});

test('saving a session checks every field again on the server', async () => {
  const bad = async p => A.rpc('save_session', { p_id: null, p: { date: day(901), time: '07:00', type: 'erg', ...p } });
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

test('the same session can run more than once a day, but not twice at the same time', async () => {
  const s = await session({ date: day(905), time: '06:00', tt: '2026-11-03#0' });
  const add = (time, type = 'erg', id = null) => A.rpc('save_session', { p_id: id, p: { date: day(905), time, type, tt: '2026-11-03#0', note: `test ${run} same time` } });
  expect(await add('06:00')).toBe('There is already an Erg session at 06:00 that day. Pick another start time.');
  expect(await add('06:00', 'weights')).toBe(null);                                    // another type at the same time is fine
  expect(await add('06:00', 'weights')).toBe('There is already a Weights session at 06:00 that day. Pick another start time.');
  expect(await add('17:00')).toBe(null);                                               // the same session later that day
  expect(await add('17:00', 'erg', s.id)).toMatch(/^There is already an Erg session at 17:00/);   // nor moved onto it
  expect(await add('06:00', 'erg', s.id)).toBe(null);                                  // saving it unchanged is fine
  expect((await ok(server.from('sessions').select('id').eq('day', day(905)).eq('tt', '2026-11-03#0'))).length).toBe(3);
});

test('editing keeps sign-ups and the timetable link; changing type clears what no longer applies', async () => {
  const s = await session({ limit: 3, tt: '2026-11-03#0' });
  await M.rpc('join_session', { p_session: s.id, p_bike: true }); await N.rpc('join_session', { p_session: s.id });
  expect(await A.rpc('save_session', { p_id: s.id, p: { date: day(901), time: '07:15', type: 'erg', limit: 1, note: s.note } })).toBe(null);
  expect((await signups(s.id)).length).toBe(2);                                         // lowering the limit removes no one
  expect((await ok(server.from('sessions').select('tt').eq('id', s.id)))[0].tt).toBe('2026-11-03#0');
  expect(await A.rpc('save_session', { p_id: s.id, p: { date: day(901), time: '07:15', type: 'weights', note: s.note } })).toBe(null);
  expect((await signups(s.id)).some(x => x.bike)).toBe(false);                          // no bikes once it isn't erg
  expect(await A.rpc('save_session', { p_id: crypto.randomUUID(), p: { date: day(901), time: '07:00', type: 'run' } })).toBe('That session no longer exists.');
});

test('join, leave, full sessions and bikes', async () => {
  const s = await session({ limit: 1, date: day(920) });
  expect(await M.rpc('join_session', { p_session: s.id })).toBe(null);
  expect(await M.rpc('join_session', { p_session: s.id })).toBe('Already signed up.');
  expect(await N.rpc('join_session', { p_session: s.id })).toBe('Session full');
  expect(await N.rpc('join_session', { p_session: s.id, p_bike: true })).toBe(null);   // on bike stays open when full
  expect(await N.rpc('toggle_bike', { p_session: s.id })).toBe('Session full');        // no switching to rowing while full
  expect(await M.rpc('toggle_bike', { p_session: s.id })).toBe(null);                  // rowing to bike frees the place
  expect(await N.rpc('toggle_bike', { p_session: s.id })).toBe(null);
  expect((await signups(s.id)).map(x => [x.member, x.bike])).toEqual([[M.id, true], [N.id, false]]);   // join order kept
  expect(await M.rpc('leave_session', { p_session: s.id })).toBe(null);
  const b = await session({ limit: 20, date: day(921) });
  for (const x of [A, B, M, N]) expect(await x.rpc('join_session', { p_session: b.id, p_bike: true })).toBe(null);
  expect(await O.rpc('join_session', { p_session: b.id, p_bike: true })).toBe('Bikes full');
  expect(await O.rpc('join_session', { p_session: b.id })).toBe(null);
  expect(await O.rpc('toggle_bike', { p_session: b.id })).toBe('Bikes full');
  const w = await session({ type: 'weights', time: '18:00', date: day(921) });
  expect(await O.rpc('join_session', { p_session: w.id, p_bike: true })).toBe('Only erg sessions have on bike.');
  expect(await O.rpc('toggle_bike', { p_session: w.id })).toBe('Not available.');
  expect(await O.rpc('join_session', { p_session: crypto.randomUUID() })).toBe('That session no longer exists.');
});

test('one morning and one evening per day; runs don\'t count', async () => {
  const [m1, m2, ev, run1] = [await session({ date: day(902), time: '06:30' }), await session({ date: day(902), time: '12:00', type: 'weights' }),
    await session({ date: day(902), time: '12:01', type: 'weights' }), await session({ date: day(902), time: '07:00', type: 'run' })];
  expect(await M.rpc('join_session', { p_session: m1.id })).toBe(null);
  expect(await M.rpc('join_session', { p_session: m2.id })).toBe('You can only be in one morning session at a time.');
  expect(await M.rpc('join_session', { p_session: ev.id })).toBe(null);
  expect(await M.rpc('join_session', { p_session: run1.id })).toBe(null);
  const other = await session({ date: day(903), time: '06:30' });
  expect(await M.rpc('join_session', { p_session: other.id })).toBe(null);             // another day is fine
});

test('Tank Technical: anyone can join whatever else they are in that time slot, and still join another; its limit counts', async () => {
  const [erg, wt, tank] = [await session({ date: day(906), time: '06:30' }), await session({ date: day(906), time: '08:00', type: 'weights' }),
    await session({ date: day(906), time: '07:00', type: 'tank', limit: 2 })];
  expect(tank).toMatchObject({ type: 'tank', row_limit: 2 });
  expect(await M.rpc('join_session', { p_session: erg.id })).toBe(null);
  expect(await M.rpc('join_session', { p_session: tank.id })).toBe(null);             // already in a morning erg: fine
  expect(await N.rpc('join_session', { p_session: tank.id })).toBe(null);             // N joins the tank first...
  expect(await N.rpc('join_session', { p_session: wt.id })).toBe(null);               // ...and can still take a morning weights
  expect(await M.rpc('join_session', { p_session: wt.id })).toBe('You can only be in one morning session at a time.');   // erg and weights still clash
  expect(await O.rpc('join_session', { p_session: tank.id })).toBe('Session full');
  expect(await O.rpc('join_session', { p_session: tank.id, p_bike: true })).toBe('Only erg sessions have on bike.');
  expect(await A.rpc('admin_add_signup', { p_session: tank.id, p_member: B.id })).toBe('Session full');
  expect(await M.rpc('leave_session', { p_session: tank.id })).toBe(null);
  expect(await A.rpc('admin_add_signup', { p_session: tank.id, p_member: O.id })).toBe(null);   // an admin adding someone: the same
  expect((await session({ date: day(906), time: '07:30', type: 'tank' })).row_limit).toBe(8);    // no limit given: Tank Technical's usual 8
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
  const b = await session({ date: day(909) });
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
  expect(await A.rpc('save_session', { p_id: null, p: { date: day(901), time: '18:00', type: 'weights', planId: tue.id } })).toBe('That plan can no longer be picked.');
  expect(await save([{ id: tue.id, name: 'Back ' + run, exercises: [{ name: 'Squat' }] }])).toBe('That plan no longer exists.');
});

test('signing up makes a member; ticking the admin box only makes a request', async () => {
  const c = client(), username = `t${run}new`;
  const { data, error } = await again(() => c.auth.signUp({ email: addr(username), password: crypto.randomUUID(), options: { data: { first_name: 'Test', last_name: `${run} new`, admin_request: true } } }));
  expect(error).toBe(null); track(data.user.id);
  expect(data.session).toBeTruthy();                                                    // no email confirmation needed
  const me = (await ok(server.from('profiles').select().eq('id', data.user.id)))[0];
  expect([me.name, me.first_name, me.last_name, me.username, me.role, me.admin_requested]).toEqual([`Test ${run} new`, 'Test', `${run} new`, username, 'member', true]);
  expect(await ok(c.rpc('set_role', { p_user: data.user.id, p_role: 'admin' }))).toBe('Only admins can do that.');
  expect((await again(() => c.auth.signUp({ email: `x${run}@gmail.com`, password: crypto.randomUUID(), options: { data: { first_name: 'X', last_name: run } } }))).error).toBeTruthy();   // no real emails
  expect((await again(() => c.auth.signUp({ email: addr(`t${run}noname`), password: crypto.randomUUID() }))).error).toBeTruthy();   // a name is required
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
  const others = (await ok(server.from('profiles').select('id').eq('role', 'admin').is('removed_at', null))).map(p => p.id).filter(id => id !== A.id && id !== B.id);
  await ok(server.from('profiles').update({ role: 'member' }).in('id', others));        // for this test only A and B are admins
  try {
    const r = await Promise.all([A.rpc('set_role', { p_user: B.id, p_role: 'member' }), B.rpc('set_role', { p_user: A.id, p_role: 'member' })]);
    const admins = await ok(server.from('profiles').select('id').in('id', [A.id, B.id]).eq('role', 'admin'));
    expect(admins.length).toBe(1);                                                      // one change went through, the other was refused
    expect(r.filter(x => x === null).length).toBe(1);
    const last = admins[0].id === A.id ? A : B;
    expect(await last.rpc('set_role', { p_user: last.id, p_role: 'member' })).toBe('The club must always have at least one admin.');
    expect((await server.from('profiles').update({ role: 'member' }).eq('id', last.id)).error.message).toMatch(/at least one admin/);   // not even with the secret key
    expect((await server.from('profiles').delete().eq('id', last.id)).error.message).toMatch(/at least one admin/);
  } finally {   // the real admins get their role back even if the test fails
    await ok(server.from('profiles').update({ role: 'admin' }).in('id', [...others, A.id, B.id]));
  }
});

test('admins add someone to a session, with the same rules as joining; members can\'t', async () => {
  const s = await session({ limit: 1, date: day(930) }), name = x => `Test ${run} ${x}`;
  expect(await M.rpc('admin_add_signup', { p_session: s.id, p_member: N.id })).toBe('Only admins can do that.');
  expect(await A.rpc('admin_add_signup', { p_session: s.id, p_member: M.id })).toBe(null);
  expect(await A.rpc('admin_add_signup', { p_session: s.id, p_member: M.id })).toBe(`${name('m')} is already signed up.`);
  expect(await A.rpc('admin_add_signup', { p_session: s.id, p_member: N.id })).toBe('Session full');
  expect(await A.rpc('admin_add_signup', { p_session: s.id, p_member: N.id, p_bike: true })).toBe(null);   // on bike stays open when full
  expect((await signups(s.id)).map(x => [x.member, x.bike])).toEqual([[M.id, false], [N.id, true]]);
  const other = await session({ date: day(930), time: '06:45', type: 'weights' });
  expect(await A.rpc('admin_add_signup', { p_session: other.id, p_member: M.id })).toBe(`${name('m')} is already in a morning session that day.`);
  const runS = await session({ date: day(930), time: '07:15', type: 'run' });
  expect(await A.rpc('admin_add_signup', { p_session: runS.id, p_member: M.id, p_bike: true })).toBe('Only erg sessions have on bike.');
  expect(await A.rpc('admin_add_signup', { p_session: runS.id, p_member: M.id })).toBe(null);   // runs don't count
  expect(await A.rpc('admin_add_signup', { p_session: (await session({ date: day(-1) })).id, p_member: O.id })).toBe('That session has finished.');
  expect(await A.rpc('admin_add_signup', { p_session: crypto.randomUUID(), p_member: O.id })).toBe('That session no longer exists.');
  expect(await A.rpc('admin_add_signup', { p_session: runS.id, p_member: crypto.randomUUID() })).toBe('That person no longer has an account.');
});

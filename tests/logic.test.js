// Port of reference/tests/check.js. Tests run in order and share state, as the original did.
import { test, assert, vi, beforeAll } from 'vitest';
import { setDistances, trackable, trackError, stats, group, today, clash, join, leave, toggleBike, parseDate, parseTime, periodOf, cleanBlocks, blockLine, validate, wodItems,
  cleanExercises, setsReps, validatePlan, savePlan, deletePlan, planOptions, ttFor, ttHas, ttFill, ttSummary, recommendPlan,
  parseLine, parseRows, parsePlans, pdfLines, saveSession, removeSession, sameTime, shortName, dayOf, splitSR, addDays, dayName, fmt } from '../src/logic.js';
import { MEMBERS, TIMETABLE_NOV_26 as TIMETABLE, SAMPLE_SESSIONS, SAMPLE_PLANS } from '../src/fixtures.js';

const eq = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-02T10:00:00Z')); });

let S, N, c, c2, PL, p1, p2, mon, wed;
test('example sessions: counts, order, sign-up rules', () => {
  S = SAMPLE_SESSIONS();
  eq(stats(S[1]), { n: 4, bike: 1, full: true, bikeFull: false, text: '4 of 4, plus 1 of 4 on bike' });
  eq(group(S, today()).upcoming.map(x => x.items.map(i => i.id)), [['s2', 's6', 's3'], ['s4'], ['s5']]);
  eq(join(S, 's6', 'artur', false), 'You can only be in one morning session at a time.');
  eq(join(S, 's2', 'ian', false), 'Session full');
  eq(join(S, 's2', 'ian', true), null);
  eq(MEMBERS.length, 13);                                                             // two of them are called Daniel
});
test('Tank Technical: has a limit, and joining it ignores the one-session-per-time-slot rule, both ways', () => {
  const T = SAMPLE_SESSIONS();
  T.push({ id: 'tk', date: T[1].date, time: '07:30', period: 'morning', type: 'tank', limit: 2, signups: [] });
  eq(join(T, 'tk', 'artur', false), null);                                          // Artur is in the 06:30 erg: still fine
  eq(join(T, 'tk', 'eoin', false), null);                                           // and Eoin, in the 08:00 weights
  eq(join(T, 'tk', 'ian', false), 'Session full');                                  // its limit still counts
  eq(join(T, 'tk', 'sean', true), 'Only erg sessions have on bike.');
  eq(join(T, 's6', 'artur', false), 'You can only be in one morning session at a time.');   // the erg still clashes with weights
  T[1].signups = T[1].signups.filter(x => x.member !== 'artur');
  eq(join(T, 's6', 'artur', false), null);                                          // being in the tank doesn't block another session
  eq(validate({ date: '09/11/2026', time: '07:30', type: 'tank', limit: '' }).value.limit, 8);           // its usual limit is 8
  eq(validate({ date: '09/11/2026', time: '07:30', type: 'erg', limit: '' }).value.limit, 20);
  eq(validate({ date: '09/11/2026', time: '07:30', type: 'tank', limit: '12' }).value.limit, 12);
  eq(!!validate({ date: '09/11/2026', time: '07:30', type: 'tank', limit: '0' }, 20).error, true);   // a limit is needed
});
test('date and time parsing', () => {
  eq([parseDate('02/11/2026'), parseDate('2/1/2026'), parseDate('29/02/2028'), parseDate(' 05/12/2026 ')], ['2026-11-02', '2026-01-02', '2028-02-29', '2026-12-05']);
  eq([parseDate('2026-11-02'), parseDate('2028-02-29'), parseDate(' 2026-12-05 ')], ['2026-11-02', '2028-02-29', '2026-12-05']);
  eq([parseDate('2026-02-31'), parseDate('2026-13-01'), parseDate('2026-1-2')], [null, null, null]);
  eq([parseDate('31/02/2026'), parseDate('29/02/2027'), parseDate(''), parseDate('1/13/2026')], [null, null, null, null]);
  eq([parseTime('6:30'), parseTime('06:30'), parseTime('23:59'), parseTime('00:00')], ['06:30', '06:30', '23:59', '00:00']);
  eq([parseTime('24:00'), parseTime('07:5'), parseTime('07:60'), parseTime('0730'), parseTime('')], [null, null, null, null, null]);
});
test('Dublin dates', () => {
  eq([fmt('2026-11-02'), dayName('2026-11-02'), dayName('2026-11-08'), addDays(1, '2026-11-30'), addDays(-1, '2026-03-29')], ['02/11/2026', 'Monday', 'Sunday', '2026-12-01', '2026-03-28']);
  vi.setSystemTime(new Date('2026-11-02T23:30:00Z')); eq(today(), '2026-11-02');   // 23:30 in Dublin in winter
  vi.setSystemTime(new Date('2026-07-01T23:30:00Z')); eq(today(), '2026-07-02');   // 00:30 the next day in Irish summer time
  vi.setSystemTime(new Date('2026-11-02T10:00:00Z'));
});
test('validation', () => {
  eq(validate({ date: '03/11/2026', time: '6:30', period: 'morning', type: 'run', limit: '7' }, 20), { value: { date: '2026-11-03', time: '06:30', period: 'morning', type: 'run' } });
  eq(validate({ date: '03/11/2026', time: '18:00', period: 'evening', type: 'erg', limit: '' }, 20).value.limit, 20);   // blank takes the default
  eq(validate({ date: '03/11/2026', time: '18:00', period: 'evening', type: 'weights', limit: '12' }, 20).value.limit, 12);
  eq(validate({ date: '03/11/2026', time: '18:00', period: 'evening', type: 'erg', limit: '0' }, 20).error, 'The limit must be a whole number, 1 or more.');
  eq(validate({ date: '03/11/2026', time: '18:00', period: 'evening', type: 'erg', limit: '2.5' }, 20).error, 'The limit must be a whole number, 1 or more.');
  eq(validate({ date: 'bad', time: '18:00', period: 'evening', type: 'erg', limit: '5' }, 20).error, 'Pick a date.');
  eq(validate({ date: '03/11/2026', time: 'x', period: 'evening', type: 'erg', limit: '5' }, 20).error, 'Enter the start time as HH:MM or HH.MM, 24-hour, for example 17:00 or 17.00.');
  eq(validate({ date: '03/11/2026', time: '18:00', period: 'evening', type: 'swim', limit: '5' }, 20).error, 'Choose a type.');
});
test('create, edit, change type, remove, delete', () => {
  N = [];
  c = saveSession(N, validate({ date: '03/11/2026', time: '07:00', period: 'morning', type: 'erg', limit: '3' }, 20).value, null);
  eq([N.length, c.signups, c.limit, c.id === 'n1'], [1, [], 3, true]);
  c2 = saveSession(N, validate({ date: '03/11/2026', time: '07:00', period: 'morning', type: 'weights', limit: '' }, 20).value, null);
  eq([N.length, c2.id !== c.id], [2, true]);                                       // overlapping times are allowed
  const put = (s, m, bike) => s.signups.push(bike ? { member: m, bike: true } : { member: m });
  ['sean', 'liam', 'luke', 'glen'].forEach(m => put(c, m));
  eq(stats(c).text, '4 of 3'); eq(stats(c).full, true);                          // beyond the limit
  put(c2, 'sean');
  eq(clash(N, c2, 'sean'), true);                                                // the member rule still sees the clash
  put(c, 'ian', true);
  // edit keeps sign-ups, lowering the limit removes no one
  const before = c.signups.map(x => x.member);
  saveSession(N, validate({ date: '04/11/2026', time: '07:15', period: 'morning', type: 'erg', limit: '1' }, 20).value, c.id);
  eq([N.length, c.date, c.time, c.limit, c.signups.map(x => x.member)], [2, '2026-11-04', '07:15', 1, before]);
  eq(stats(c).full, true);
  // changing type: erg to weights clears bike flags, to run drops the limit
  saveSession(N, { date: c.date, time: c.time, period: 'morning', type: 'weights', limit: 10 }, c.id);
  eq([c.signups.some(x => x.bike), c.limit], [false, 10]);
  saveSession(N, { date: c.date, time: c.time, period: 'morning', type: 'run' }, c.id);
  eq(Object.prototype.hasOwnProperty.call(c, 'limit'), false);
  eq(stats(c).text, '5 going');
  // leaving a full session via admin remove frees a place for members
  leave(N, c.id, 'sean'); eq(c.signups.some(x => x.member === 'sean'), false);
  removeSession(N, c.id); eq(N.map(s => s.id), [c2.id]);
  removeSession(N, 'missing'); eq(N.length, 1);
});
test('editing keeps the timetable link', () => {
  const s = saveSession([], validate({ date: '02/11/2026', time: '18:00', type: 'erg', tt: '2026-11-02#0' }).value, null);
  saveSession([s], validate({ date: '02/11/2026', time: '18:30', type: 'erg', tt: '' }).value, s.id); eq(s.tt, '2026-11-02#0');
});
test('morning or evening comes from the start time', () => {
  eq(['00:00', '06:30', '11:59', '12:00'].map(periodOf), ['morning', 'morning', 'morning', 'morning']);
  eq(['12:01', '12:30', '18:00', '23:59'].map(periodOf), ['evening', 'evening', 'evening', 'evening']);
  const pv = (time, period) => validate({ date: '03/11/2026', time, period, type: 'run' }, 20).value.period;
  eq([pv('6:30'), pv('12:00'), pv('12:01'), pv('9:00', 'evening'), pv('18:00', 'morning')], ['morning', 'morning', 'evening', 'morning', 'evening']);   // a stale period value is ignored
  const pp = saveSession([], validate({ date: '03/11/2026', time: '07:00', type: 'erg', limit: '5' }, 20).value, null);
  eq(pp.period, 'morning');
  saveSession([pp], validate({ date: '03/11/2026', time: '18:30', type: 'erg', limit: '5' }, 20).value, pp.id); eq(pp.period, 'evening');   // editing the time changes it
  const cl = [{ id: 'a', date: '2026-11-03', time: '12:00', period: periodOf('12:00'), type: 'erg', limit: 5, signups: [{ member: 'x' }] },
    { id: 'b', date: '2026-11-03', time: '12:01', period: periodOf('12:01'), type: 'weights', limit: 5, signups: [] },
    { id: 'c', date: '2026-11-03', time: '11:00', period: periodOf('11:00'), type: 'weights', limit: 5, signups: [] }];
  eq([clash(cl, cl[1], 'x'), clash(cl, cl[2], 'x')], [false, true]);   // 12:00 counts as morning, 12:01 as evening
});
test('pieces', () => {
  eq(blockLine({ n: '6', piece: '2k', rest: '5min', rate: '26' }), '6 x 2k, 5min Rest, Rate 26');
  eq(blockLine({ piece: '10 mins', rate: 'RP' }), '10 mins, Rate RP');
  eq(blockLine({ n: '3' }), '3 pieces'); eq(blockLine({ rest: '2 mins' }), '2 mins Rest'); eq(blockLine({ notes: 'easy' }), '');
  eq(cleanBlocks([{ n: ' 6 ', piece: '2k', rest: '', rate: ' 26 ', notes: '  ' }, { n: '', piece: '', rest: '', rate: '', notes: '' }, { notes: 'x'.repeat(400) }, { piece: 'y'.repeat(100) }]).map(b => JSON.stringify(b)),
    ['{"n":"6","piece":"2k","rate":"26"}', '{"notes":"' + 'x'.repeat(300) + '"}', '{"piece":"' + 'y'.repeat(40) + '"}']);
  eq(cleanBlocks(undefined), []); eq(cleanBlocks([{}, { n: '' }]), []);
  // a session needs only a type and a time
  eq(validate({ date: '03/11/2026', time: '07:00', type: 'erg', limit: '', blocks: [] }, 20), { value: { date: '2026-11-03', time: '07:00', period: 'morning', type: 'erg', limit: 20 } });
  eq(validate({ date: '03/11/2026', time: '07:00', type: 'run' }, 20), { value: { date: '2026-11-03', time: '07:00', period: 'morning', type: 'run' } });
  const wb = validate({ date: '03/11/2026', time: '07:00', type: 'erg', limit: '5', blocks: [{ n: '8', piece: '500m', rest: '2 mins', rate: '30', notes: 'hard' }, { n: '', piece: '', rest: '', rate: '', notes: '' }] }, 20).value;
  eq(wb.blocks, [{ n: '8', piece: '500m', rest: '2 mins', rate: '30', notes: 'hard' }]);
  const sb = saveSession([], wb, null); eq(sb.blocks.length, 1);
  saveSession([sb], validate({ date: '03/11/2026', time: '07:00', type: 'erg', limit: '5', blocks: [] }, 20).value, sb.id); eq('blocks' in sb, false);   // clearing removes them
  eq(SAMPLE_SESSIONS()[1].blocks, [{ n: '6', piece: '2k', rest: '5min', rate: '26' }]);
  // pieces are for erg only
  eq('blocks' in validate({ date: '03/11/2026', time: '07:00', type: 'run', blocks: [{ n: '6' }] }, 20).value, false);
  eq('blocks' in validate({ date: '03/11/2026', time: '07:00', type: 'weights', limit: '5', blocks: [{ n: '6' }] }, 20).value, false);
  eq(validate({ date: '03/11/2026', time: '07:00', type: 'erg', limit: '5', blocks: [{ n: '6' }] }, 20).value.blocks, [{ n: '6' }]);
  const eg = saveSession([], validate({ date: '03/11/2026', time: '07:00', type: 'erg', limit: '5', blocks: [{ n: '6' }] }, 20).value, null);
  saveSession([eg], validate({ date: '03/11/2026', time: '07:00', type: 'weights', limit: '5', blocks: [{ n: '6' }] }, 20).value, eg.id);
  eq('blocks' in eg, false);                                                      // erg to weights drops the pieces
});
test('weights plans', () => {
  eq([setsReps({ sets: '4', reps: '8' }), setsReps({ sets: '4', reps: '' }), setsReps({ sets: '', reps: 'AMRAP' }), setsReps({ sets: '', reps: '' })], ['4 x 8', '4 sets', 'AMRAP reps', '']);
  eq(cleanExercises([{ name: ' Squat ', sets: ' 4 ', reps: '8' }, { name: '', sets: '', reps: '' }, {}, { name: '', sets: '3', reps: '' }]), [{ name: 'Squat', sets: '4', reps: '8' }, { name: '', sets: '3', reps: '' }]);
  eq(validatePlan({ name: '', exercises: [{ name: 'a' }] }).error, 'Give the plan a name.');
  eq(validatePlan({ name: 'Pull', exercises: [{}, { name: '', sets: '', reps: '' }] }).error, 'Add at least one exercise.');
  eq(validatePlan({ name: 'Pull', exercises: [{ name: '', sets: '3', reps: '5' }] }).error, 'Each exercise needs a name.');
  eq(validatePlan({ name: ' Pull day ', exercises: [{ name: 'Deadlift', sets: '3', reps: '5' }, {}] }).value, { name: 'Pull day', exercises: [{ name: 'Deadlift', sets: '3', reps: '5' }] });
  PL = []; p1 = savePlan(PL, validatePlan({ name: 'Pull day', exercises: [{ name: 'Deadlift', sets: '3', reps: '5' }] }).value, null);
  p2 = savePlan(PL, validatePlan({ name: 'Push day', exercises: [{ name: 'Bench', sets: '4', reps: '8' }] }).value, null);
  eq([PL.length, p1.id !== p2.id], [2, true]);
  savePlan(PL, validatePlan({ name: 'Pull day v2', exercises: [{ name: 'Row', sets: '3', reps: '10' }] }).value, p1.id); eq([PL.length, p1.name, p1.exercises[0].name], [2, 'Pull day v2', 'Row']);   // edited in place
  // a plan is for weights sessions only, one per session
  eq(validate({ date: '03/11/2026', time: '18:00', type: 'weights', limit: '', plan: p1.id }, 20).value.planId, p1.id);
  eq('planId' in validate({ date: '03/11/2026', time: '18:00', type: 'erg', limit: '', plan: p1.id }, 20).value, false);
  eq('planId' in validate({ date: '03/11/2026', time: '18:00', type: 'run', plan: p1.id }, 20).value, false);
  eq('planId' in validate({ date: '03/11/2026', time: '18:00', type: 'weights', limit: '', plan: '' }, 20).value, false);
  const ws = saveSession([], validate({ date: '03/11/2026', time: '18:00', type: 'weights', limit: '', plan: p1.id }, 20).value, null); eq(ws.planId, p1.id);
  saveSession([ws], validate({ date: '03/11/2026', time: '18:00', type: 'weights', limit: '', plan: p2.id }, 20).value, ws.id); eq(ws.planId, p2.id);   // changed
  saveSession([ws], validate({ date: '03/11/2026', time: '18:00', type: 'weights', limit: '', plan: '' }, 20).value, ws.id); eq('planId' in ws, false);    // cleared
  saveSession([ws], validate({ date: '03/11/2026', time: '18:00', type: 'weights', limit: '', plan: p1.id }, 20).value, ws.id);
  saveSession([ws], validate({ date: '03/11/2026', time: '18:00', type: 'erg', limit: '5', plan: p1.id }, 20).value, ws.id); eq('planId' in ws, false);    // weights to erg drops it
  // deleting keeps the plan on sessions that use it, but it can't be picked again
  deletePlan(PL, p2.id); deletePlan(PL, 'missing');
  eq(PL.find(x => x.id === p2.id).deleted, true);
  eq(planOptions(PL, undefined).map(x => x.id), [p1.id]);                              // not offered for new sessions
  eq(planOptions(PL, p2.id).map(x => x.id), [p1.id, p2.id]);                            // still shown on a session that has it
  eq([SAMPLE_PLANS()[0].id, SAMPLE_SESSIONS()[2].planId, SAMPLE_PLANS()[0].exercises.length], ['p-ex', 'p-ex', 3]);
});
test('optional note on every type', () => {
  ['erg', 'weights', 'run'].forEach(t => eq(validate({ date: '03/11/2026', time: '07:00', type: t, limit: '', note: '  Bring water  ' }, 20).value.note, 'Bring water'));
  eq('note' in validate({ date: '03/11/2026', time: '07:00', type: 'run', note: '   ' }, 20).value, false);
  eq(validate({ date: '03/11/2026', time: '07:00', type: 'run', note: 'x'.repeat(400) }, 20).value.note.length, 300);
  const ns = saveSession([], validate({ date: '03/11/2026', time: '07:00', type: 'run', note: 'a' }, 20).value, null);
  saveSession([ns], validate({ date: '03/11/2026', time: '07:00', type: 'run', note: '' }, 20).value, ns.id); eq('note' in ns, false);
});
test('timetable from Nov_26.pdf', () => {
  eq(Object.keys(TIMETABLE.days).length, 28); eq([Object.keys(TIMETABLE.days)[0], Object.keys(TIMETABLE.days).at(-1)], ['2026-11-02', '2026-11-29']);
  eq(Object.keys(TIMETABLE.days).filter(d => !TIMETABLE.days[d].length), ['2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29']);   // Sundays off
  eq([ttHas(TIMETABLE, '2026-11-08'), ttHas(TIMETABLE, '2026-12-01'), ttHas(TIMETABLE, '2026-11-01')], [true, false, false]);
  mon = ttFor(TIMETABLE, '2026-11-02'); eq([mon.length, mon[0].key, ttSummary(mon[0])], [1, '2026-11-02#0', '8 x 500m, 5min Rest, Rate RP']);
  wed = ttFor(TIMETABLE, '2026-11-04'); eq(wed.map(e => e.type), ['erg', 'run']); eq(wed.map(e => e.key), ['2026-11-04#0', '2026-11-04#1']);
  eq(ttSummary(wed[1]), '10k Club Run'); eq(ttSummary(ttFor(TIMETABLE, '2026-11-16')[0]), '2 x 4 x 500m, 5min Rest, Rate RP');
  eq(ttSummary(ttFor(TIMETABLE, '2026-11-21')[0]), '2K Trial'); eq(ttSummary(ttFor(TIMETABLE, '2026-11-17')[0]), '18k UT2');
});
test('"Use this" fills type, pieces, note and plan; the time is left to the admin', () => {
  eq(ttFill(mon[0], []), { type: 'erg', blocks: [{ n: '8', piece: '500m', rest: '5min', rate: 'RP', notes: 'Distance: 16k' }], planId: '', note: '', tt: '2026-11-02#0' });
  eq(ttFill(wed[1], []), { type: 'run', blocks: [], planId: '', note: '10k Club Run', tt: '2026-11-04#1' });
  const gym = ttFor(TIMETABLE, '2026-11-03')[1];
  eq(ttFill(gym, []).note, 'GYM 1'); eq(ttFill(gym, []).planId, '');                     // no matching plan: the name goes in the note
  eq(ttFill(gym, [{ id: 'g1', name: ' gym 1 ' }]).planId, 'g1'); eq(ttFill(gym, [{ id: 'g1', name: 'GYM 1' }]).note, '');   // matching plan is picked
  eq(ttFill(gym, [{ id: 'g1', name: 'GYM 1', deleted: true }]).planId, '');                  // a deleted plan isn't picked
  eq(ttFill(ttFor(TIMETABLE, '2026-11-07')[0], []).note, 'Row');
  const ttv = validate({ date: '02/11/2026', time: '18:00', type: 'erg', limit: '', tt: '2026-11-02#0', blocks: ttFill(mon[0], []).blocks }, 20).value;
  eq([ttv.tt, ttv.period, ttv.blocks[0].rate], ['2026-11-02#0', 'evening', 'RP']);
});
test('reading a plan from a file keeps only name, sets and reps', () => {
  eq(parseLine('Squat 4 x 8'), { name: 'Squat', sets: '4', reps: '8', notes: '' });
  eq(parseLine('Bench press: 3 sets of 10'), { name: 'Bench press', sets: '3', reps: '10', notes: '' });
  eq(parseLine('Row 3 10-12'), { name: 'Row', sets: '3', reps: '10-12', notes: '' });
  eq(parseLine('Plank 3x30s'), { name: 'Plank', sets: '3', reps: '30s', notes: '' });
  eq(parseLine('Pull-ups 3 x AMRAP'), { name: 'Pull-ups', sets: '3', reps: 'AMRAP', notes: '' });
  eq([parseLine('Warm up well'), parseLine('4 x 8'), parseLine('')], [null, null, null]);
  eq(parseRows([['A1 Squat 4 x 8 @ 80kg'], ['- Lunge 3x12'], ['Stretch']]), [{ name: 'Squat', sets: '4', reps: '8' }, { name: 'Lunge', sets: '3', reps: '12' }]);
  eq(parseRows([['Exercise', 'Weight', 'Reps', 'Sets'], ['Squat', '100', '5', '5'], ['Block B', '', '', ''], ['Dip', '', '10', '3']]), [{ name: 'Squat', sets: '5', reps: '5' }, { name: 'Dip', sets: '3', reps: '10' }]);   // columns in any order
  eq(parseRows([['Squat', '4', '8', '80kg']]), [{ name: 'Squat', sets: '4', reps: '8' }]);
  eq(parseRows([]), []); eq(parseRows(Array.from({ length: 80 }, (_, i) => ['Lift ' + i, '3', '5'])).length, 50);
  const it = (s, x, y, w) => ({ str: s, transform: [1, 0, 0, 1, x, y], width: w });
  eq(pdfLines([it('Squat', 72, 700, 30), it('4', 200, 700, 5), it('8', 260, 700.5, 5), it('Bench', 72, 680, 30), it('press', 104, 680, 28), it('3', 200, 680, 5), it(' ', 0, 0, 0)]), [['Squat', '4', '8'], ['Bench press', '3']]);
});
test('notes on exercises, and splitting plans by day', () => {
  eq([parseLine('Squat 4 x 8 @ 80kg - keep chest up').notes, parseLine('Lunge 3 x 10 each leg').notes, parseLine('Deadlift 5 x 5 @ 75%').notes, parseLine('Dip 3 x 10 BW').notes, parseLine('Curl 3 x 12 reps, slow').notes],
    ['keep chest up', 'each leg', '', '', 'slow']);
  eq(cleanExercises([{ name: 'Squat', sets: '4', reps: '8', notes: '  keep   chest up ' }]), [{ name: 'Squat', sets: '4', reps: '8', notes: 'keep chest up' }]);
  eq(validatePlan({ name: 'Tuesday', exercises: [{ name: 'Squat', sets: '4', reps: '8', notes: 'Brace' }] }).value.exercises[0].notes, 'Brace');
  const P = (rows, name = '') => parsePlans([{ name, rows }]).map(p => p.name + ': ' + p.exercises.map(x => [x.name, x.sets, x.reps, x.notes || ''].join('/')).join(', '));
  eq(P([['Warm up 1 x 10'], ['Tuesday - GYM 1'], ['Squat 4 x 8 - chest up'], ['Extra block'], ['GYM 2'], ['Row 3 x 10'], ['Thursday'], ['Bench 4 x 6'], ['Coaches notes: rest well']]),
    ['Tuesday: Squat/4/8/chest up, Row/3/10/', 'Thursday: Bench/4/6/']);   // before Tuesday ignored, GYM 2 inside Tuesday does not split
  eq(P([['Day', 'Exercise', 'Sets', 'Reps', 'Weight', 'Coach notes'], ['Tuesday', 'Squat', '4', '8', '80', 'Slow'], ['Tue', 'Lunge', '3', '10', '', ''], ['Thursday', 'Bench', '4', '6', '', '']]),
    ['Tuesday: Squat/4/8/Slow, Lunge/3/10/', 'Thursday: Bench/4/6/']);
  eq(P([['Exercise', 'Sets', 'Reps'], ['Front squat', '4', '6']], 'Tuesday'), ['Tuesday: Front squat/4/6/']);
  eq(P([['GYM 1'], ['Squat 4 x 8'], ['GYM 2'], ['Row 3 x 10']]), ['GYM 1: Squat/4/8/', 'GYM 2: Row/3/10/']);   // no days: the old split still works
  eq(P([['Squat', '4', '8', '80kg', 'tempo 3-1-1']]), [': Squat/4/8/tempo 3-1-1']);
  eq(P([['Saturday'], ['nothing here'], ['Tuesday'], ['Squat 4 x 8']]), ['Tuesday: Squat/4/8/']);   // a day with no exercises is dropped
  eq([dayOf('Tues'), dayOf('THURSDAY 5th'), dayOf('Day 1'), dayOf('Satisfying'), dayOf('Su')], ['Tuesday', 'Thursday', null, null, null]);
  // the club's layout: day in the heading row, "Working sets" holding 3 × 5, coaching cues, guidance text under the table
  eq(P([['Rowing strength programme'], ['Tuesday', 'Exercise', 'Working sets', 'Rest / format', 'Coaching cue'], ['', 'Warm-up', '2–3 ramp-up sets', 'Not working sets', 'Build load'],
    ['', 'Back squat', '3 × 5', '2–3 min', 'Brace trunk.'], ['', 'One-arm row', '3 × 5 per side', '', ''], ['', 'Record results', '—', '—', 'Log loads.'],
    ['Thursday', 'Exercise', 'Working sets', 'Rest / format', 'Coaching cue'], ['', 'Deadlift', '3 x 5', '', 'Bar close.'], ['Weeks 3–6', 'If all 3 × 5 are clean, add weight.']]),
    ['Tuesday: Back squat/3/5/Brace trunk., One-arm row/3/5/Per side', 'Thursday: Deadlift/3/5/Bar close.']);
  eq(P([['Week', 'Day', 'Exercise', 'Set 1 kg', 'Reps 1'], ['1', 'Tuesday', 'Back squat', '80', '5']]), []);   // a logging sheet is not a plan
  eq([splitSR('3 × 5'), splitSR('4'), splitSR('2–3 ramp-up sets'), splitSR('—')], [{ sets: '3', reps: '5', extra: '' }, { sets: '4', reps: '', extra: '' }, null, null]);
});
test('the plan named after the weekday is recommended', () => {
  const RP = [{ id: 'a', name: 'Tuesday' }, { id: 'b', name: 'Thursday - GYM 2' }, { id: 'c', name: 'GYM 1' }, { id: 'd', name: 'tuesday', deleted: true }];
  eq([recommendPlan(RP, '2026-11-03').id, recommendPlan(RP, '2026-11-05').id, recommendPlan(RP, '2026-11-04'), recommendPlan(RP, '')], ['a', 'b', null, null]);
  eq(recommendPlan([...RP, { id: 'e', name: 'Tuesday v2' }], '2026-11-10').id, 'e');                       // the newest one wins
  const g1 = ttFor(TIMETABLE, '2026-11-03')[1], g2 = ttFor(TIMETABLE, '2026-11-05')[1];
  eq([ttFill(g1, RP).planId, ttFill(g2, RP).planId, ttFill(g2, RP).note], ['c', 'b', '']);                // exact GYM name first, then the day's plan
  eq([ttFill(g1, [{ id: 'a', name: 'Tuesday' }]).planId, ttFill(g1, []).note], ['a', 'GYM 1']);
});
test('the workout of the day: every workout today, of every type, without times', () => {
  const show = w => [w.label, w.blocks && w.blocks.map(blockLine).join('; '), w.planId && 'plan ' + w.planId, w.note].filter(Boolean).join(': ');
  const wi = (ss, d, pl = []) => wodItems(ss, TIMETABLE, pl, d).map(show);
  const s = (id, time, type, o = {}) => ({ id, date: '2026-11-04', time, type, signups: [], ...o });
  eq(wi([], '2026-11-02'), ['Ergo: 8 x 500m, 5min Rest, Rate RP']);                   // from the timetable
  eq(wi([], '2026-11-04'), ['Ergo: 3 x 18min, 5min Rest, Rate 22/24/26', 'Run: 10k Club Run']);   // the erg and the run
  eq(wi([], '2026-11-03', [{ id: 'g1', name: 'GYM 1', exercises: [] }]), ['Bike/Ergo: 22k UT2', 'GYM 1: plan g1']);   // the erg and the weights
  eq(wi([], '2026-11-03'), ['Bike/Ergo: 22k UT2', 'GYM 1']);                           // no GYM 1 plan saved yet: just its name
  eq(wi([], '2026-11-08'), []); eq(wi([], '2026-12-25'), []);
  const piece = [{ n: '3', piece: '18min' }];
  eq(wi([s('a', '17:00', 'erg', { tt: '2026-11-04#0', blocks: piece }), s('b', '06:15', 'erg', { tt: '2026-11-04#0', blocks: piece })], '2026-11-04'),
    ['Ergo: 3 x 18min', 'Run: 10k Club Run']);                                        // added at two times: shown once, with no times
  eq(wi([s('c', '18:00', 'erg', { blocks: [{ n: '4', piece: '2k' }] }), s('d', '06:30', 'erg', { blocks: [{ n: '6', piece: '2k' }] })], '2026-11-04'),
    ['Erg: 6 x 2k', 'Erg: 4 x 2k', 'Ergo: 3 x 18min, 5min Rest, Rate 22/24/26', 'Run: 10k Club Run']);   // two different ergs both show, in time order
  eq(wi([s('e', '07:00', 'weights', { planId: 'p', date: '2026-11-08', note: 'Meet at the gym' }), s('f', '08:00', 'erg', { date: '2026-11-08', note: 'Bring water' })], '2026-11-08'),
    ['Weights: plan p', 'Erg']);                                                        // notes that aren't the workout stay off
});
test('time with a dot', () => {
  eq([parseTime('17.00'), parseTime('7.05'), parseTime(' 06.30 '), parseTime('12.00')], ['17:00', '07:05', '06:30', '12:00']);
  eq([parseTime('24.00'), parseTime('17.60'), parseTime('17.0'), parseTime('17,00'), parseTime('17.00.00')], [null, null, null, null, null]);
  eq(validate({ date: '03/11/2026', time: '17.30', type: 'run' }, 20).value, { date: '2026-11-03', time: '17:30', period: 'evening', type: 'run' });
});
test('4 bike places per erg session, separate from the rowing limit', () => {
  const B = [{ id: 'b', date: '2026-11-03', time: '06:30', period: 'morning', type: 'erg', limit: 2, signups: [{ member: 'r1' }, { member: 'r2' }] }];
  ['k1', 'k2', 'k3', 'k4'].forEach(m => eq(join(B, 'b', m, true), null));
  eq([stats(B[0]).text, stats(B[0]).full, stats(B[0]).bikeFull], ['2 of 2, plus 4 of 4 on bike', true, true]);
  eq(join(B, 'b', 'k5', true), 'Bikes full'); eq(join(B, 'b', 'k5', false), 'Session full');
  eq(toggleBike(B, 'b', 'r1'), 'Bikes full');                                       // rowing to bike blocked while bikes are full
  leave(B, 'b', 'k4'); eq(stats(B[0]).bikeFull, false); eq(toggleBike(B, 'b', 'r1'), null);   // a place frees up
  eq(stats(B[0]).text, '1 of 2, plus 4 of 4 on bike'); eq(toggleBike(B, 'b', 'k1'), null); eq(stats(B[0]).text, '2 of 2, plus 3 of 4 on bike');
  eq(stats({ type: 'weights', limit: 20, signups: [] }).bikeFull, false); eq(stats({ type: 'run', signups: [] }).bikeFull, false);
  eq(join(B, 'gone', 'k5', false), 'That session no longer exists.');
});

test('the same session can run more than once a day, but not twice at the same time', () => {
  const l = [{ id: 'a', date: '2026-11-04', time: '06:15', type: 'erg', signups: [] }], v = t => ({ date: '2026-11-04', time: '06:15', type: 'erg', ...t });
  assert.equal(sameTime(l, v()), 'There is already an Erg session at 06:15 that day. Pick another start time.');
  assert.equal(sameTime(l, v({ time: '17:00' })), null);
  assert.equal(sameTime(l, v({ date: '2026-11-05' })), null);
  assert.equal(sameTime(l, v({ type: 'weights' })), null);
  assert.equal(sameTime(l, v(), 'a'), null);                                         // editing a session doesn't clash with itself
  l.push({ id: 'b', date: '2026-11-04', time: '06:15', type: 'run', signups: [] });
  assert.equal(sameTime(l, v({ type: 'run' }), 'x'), 'There is already a Run session at 06:15 that day. Pick another start time.');
});

test('session lists show the first name, and the surname too when someone else has the same first name', () => {
  const m = [{ id: 'a', name: 'Sean Byrne', first: 'Sean', last: 'Byrne' }, { id: 'b', name: 'Sean Murphy', first: 'sean', last: 'Murphy' },
    { id: 'c', name: 'Liam Walsh', first: 'Liam', last: 'Walsh' }, { id: 'd', name: 'Liam Old', first: 'Liam', last: 'Old', removed_at: '2026-01-01' }, { id: 'e', name: 'Artur' }];
  assert.equal(shortName(m, 'a'), 'Sean Byrne'); assert.equal(shortName(m, 'b'), 'Sean Murphy');   // capitals don't matter
  assert.equal(shortName(m, 'c'), 'Liam');                                                         // a removed Liam doesn't count
  assert.equal(shortName(m, 'd'), 'Liam Old');                                                     // but on past sessions he still needs his surname
  assert.equal(shortName(m, 'e'), 'Artur');                                                        // an older account with no surname yet
  assert.equal(shortName(m, 'zz'), '');
});

test('the tracker: the distances a session sets, for the one-tap buttons', () => {
  const erg = (blocks, note) => ({ type: 'erg', blocks, note }), d = s => setDistances(s);
  assert.deepEqual(d(erg(TIMETABLE.days['2026-11-02'][0].blocks)), [{ kind: 'erg', km: 16 }]);                   // "Distance: 16k" in the notes
  assert.deepEqual(d(erg(TIMETABLE.days['2026-11-03'][0].blocks)), [{ kind: 'erg', km: 22 }, { kind: 'bike', km: 44 }]);   // "22k UT2", "Or 44k on the C2 bike"
  assert.deepEqual(d(erg([{ n: '6', piece: '2k', rest: '8min', notes: 'Distance: 22.5K' }])), [{ kind: 'erg', km: 22.5 }]);
  assert.deepEqual(d({ type: 'run', note: '10k Club Run' }), [{ kind: 'run', km: 10 }]);
  assert.deepEqual(d(erg([{ n: '6', piece: '2k', rest: '5min' }])), []);              // pieces alone don't say the whole distance
  assert.deepEqual(d(erg([{ piece: '2K Trial' }])), []); assert.deepEqual(d(erg([], 'Bring water')), []); assert.deepEqual(d({ type: 'run' }), []);
  assert.deepEqual(d(erg([{ notes: 'Distance: 500k' }])), []);                         // over 100 km: not a real distance
});

test('the tracker: any erg or run session you are signed up to, past or still to come', () => {
  const s = (date, type = 'erg', who = ['artur']) => ({ id: 'x', date, time: '06:00', type, signups: who.map(member => ({ member })) });
  for (const date of ['2020-01-01', today(), '2099-12-31']) { assert.equal(trackable(s(date), 'artur'), true); assert.equal(trackError(s(date), 'artur', 'erg', 6000, null), null); }
  assert.equal(trackable(s(today(), 'weights'), 'artur'), false); assert.equal(trackable(s(today(), 'erg', ['sean']), 'artur'), false);
});

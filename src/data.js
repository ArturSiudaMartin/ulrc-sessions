/* The data layer. The screens only talk to a store; this one keeps everything in memory and resets on reload.
   Every action resolves to null on success, or the reason it was refused, so a server-backed store can drop in. */
import * as L from './logic.js';
import { tookPart } from '../supabase/functions/_shared/views.js';

export function memoryStore({ me, members = [], sessions = [], plans = [], timetables = [], views = {} }) {   // timetables: [{ month: 'YYYY-MM', source, days }]; views: what the Tracker tabs show, { erg, miles }
  const db = { me, members, sessions, plans, timetables, entries: {}, sheet: {} };   // sheet: km already in a session's cell, { session: km }, for tests   // db.me can change, so tests can look as a member. entries: the tracker, { member: { session: entry } } (no spreadsheet here)
  const ok = f => async (...a) => f(...a) ?? null;
  return {
    db,   // raw data, for tests that set up a state directly
    async load() { return structuredClone({ me: db.members.find(m => m.id === db.me), members: db.members, sessions: db.sessions, plans: db.plans,
      timetables: db.timetables, timetable: { days: Object.assign({}, ...db.timetables.map(t => t.days)) }, entries: db.entries[db.me] || {} }); },
    join: ok((id, bike) => L.join(db.sessions, id, db.me, bike)),
    leave: ok(id => L.leave(db.sessions, id, db.me)),
    toggleBike: ok(id => L.toggleBike(db.sessions, id, db.me)),
    removeSignup: ok((id, member) => L.leave(db.sessions, id, member)),   // admin only
    addSignup: ok((id, member, bike) => L.addSomeone(db.sessions, id, member, bike, db.members.find(m => m.id === member)?.name)),   // admin only
    saveSession: ok((v, id) => L.sameTime(db.sessions, v, id) || void L.saveSession(db.sessions, v, id)),
    deleteSession: ok(id => L.removeSession(db.sessions, id)),
    savePlans: ok(list => { list.forEach(({ value, id }) => L.savePlan(db.plans, value, id)); }),
    deletePlan: ok(id => L.deletePlan(db.plans, id)),
    saveTimetable: ok((month, source, days) => { db.timetables = db.timetables.filter(t => t.month !== month).concat({ month, source, days }); }),   // saving a month again replaces it
    deleteTimetable: ok(month => { db.timetables = db.timetables.filter(t => t.month !== month); }),
    saveEntry: ok((id, kind, metres, seconds) => L.trackError(db.sessions.find(s => s.id === id), db.me, kind, metres, seconds)
      || void ((db.entries[db.me] ??= {})[id] = { kind, metres, seconds, error: null }, delete db.sheet[id])),   // written over what was there
    checkEntry: async id => db.sheet[id] ?? 0,
    removeEntry: ok(id => { delete db.entries[db.me]?.[id]; }),
    retryEntry: ok(() => {}),
    view: async which => { const v = structuredClone(views[which]) ?? 'The spreadsheet could not be read.', m = db.members.find(x => x.id === db.me);   // the Tracker tabs: the data, or why not
      return which === 'erg' && Array.isArray(v) && !m.admin ? tookPart(v, m.name, m.first, m.resultsTo) : v; }   // your own sessions only (an admin: all), as the server sends
  };
}

/* The data layer. The screens only talk to a store; this one keeps everything in memory and resets on reload.
   Every action resolves to null on success, or the reason it was refused, so a server-backed store can drop in. */
import * as L from './logic.js';

export function memoryStore({ me, members = [], sessions = [], plans = [], timetable = { days: {} } }) {
  const db = { me, members, sessions, plans, timetable };   // db.me can change, so tests can look as a member
  const ok = f => async (...a) => f(...a) ?? null;
  return {
    db,   // raw data, for tests that set up a state directly
    async load() { return structuredClone({ me: db.members.find(m => m.id === db.me), members: db.members, sessions: db.sessions, plans: db.plans, timetable: db.timetable }); },
    join: ok((id, bike) => L.join(db.sessions, id, db.me, bike)),
    leave: ok(id => L.leave(db.sessions, id, db.me)),
    toggleBike: ok(id => L.toggleBike(db.sessions, id, db.me)),
    removeSignup: ok((id, member) => L.leave(db.sessions, id, member)),   // admin only
    saveSession: ok((v, id) => { L.saveSession(db.sessions, v, id); }),
    deleteSession: ok(id => L.removeSession(db.sessions, id)),
    savePlans: ok(list => { list.forEach(({ value, id }) => L.savePlan(db.plans, value, id)); }),
    deletePlan: ok(id => L.deletePlan(db.plans, id))
  };
}

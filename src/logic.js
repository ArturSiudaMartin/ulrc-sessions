/* The club's rules and wording, shared by the screens and the data layer. No DOM in here. */
import { KINDS } from '../supabase/functions/_shared/tracker.js';
export const CONFIG = { defaultLimit: 20, tankLimit: 8, bikeLimit: 4 };   // tankLimit: Tank Technical's usual limit. bikeLimit: on-bike places per erg session, on top of the rowing limit
export const limitOf = type => type === 'tank' ? CONFIG.tankLimit : CONFIG.defaultLimit;   // a new session's limit until changed
export const TYPES = { erg: 'Erg', weights: 'Weights', run: 'Run', tank: 'Tank Technical' };
const FREE = ['run', 'tank'];   // these don't count towards one session per time slot: anyone can join, whatever else they're in

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// "Today" is today in Dublin, whatever the phone's own time zone.
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin' }).format(new Date());
export function addDays(n, from = today()) { const d = new Date(from + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export const fmt = s => s.split('-').reverse().join('/');
export const dayName = s => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(s + 'T12:00:00Z').getUTCDay()];

export function stats(s) {   // bike riders are not counted in the limit
  const bike = s.signups.filter(x => x.bike).length, n = s.signups.length - bike;
  const full = s.type !== 'run' && n >= s.limit;
  let text = s.type === 'run' ? `${n} going` : `${n} of ${s.limit}`;
  const bikeFull = s.type === 'erg' && bike >= CONFIG.bikeLimit;
  if (s.type === 'erg' && bike) text += `, plus ${bike} of ${CONFIG.bikeLimit} on bike`;
  return { n, bike, full, bikeFull, text };
}
export function group(sessions, day) {   // a session stays upcoming for the whole of its day
  const by = (list, dir) => {
    const m = {};
    [...list].sort((a, b) => dir * ((a.date + a.time) < (b.date + b.time) ? -1 : 1)).forEach(s => (m[s.date] = m[s.date] || []).push(s));
    return Object.keys(m).sort().map(date => ({ date, items: m[date] }));
  };
  return {
    upcoming: by(sessions.filter(s => s.date >= day), 1),
    history: by(sessions.filter(s => s.date < day), 1).reverse().map(g => ({ date: g.date, items: [...g.items].reverse() }))
  };
}

/* Member sign-up rules. Each action returns null on success, or the reason it was refused. */
const find = (sessions, id) => sessions.find(x => x.id === id);
/* On session lists a member shows by first name, with the surname too when another current member has the same first name. */
const firstOf = m => (m.first || m.name.split(' ')[0]).toLowerCase();
export function shortName(members, id) {
  const m = members.find(x => x.id === id); if (!m) return '';
  return members.some(x => x.id !== id && !x.removed_at && firstOf(x) === firstOf(m)) ? m.name : m.first || m.name.split(' ')[0];
}
export const clash = (sessions, s, m) => !FREE.includes(s.type) && sessions.some(o => o.id !== s.id && !FREE.includes(o.type) &&
  o.date === s.date && o.period === s.period && o.signups.some(x => x.member === m));   // runs and Tank Technical are exempt
export function join(sessions, id, m, bike) {
  const s = find(sessions, id);
  if (!s) return 'That session no longer exists.';
  if (s.signups.some(x => x.member === m)) return 'Already signed up.';
  if (clash(sessions, s, m)) return `You can only be in one ${s.period} session at a time.`;
  if (bike) { if (s.type !== 'erg') return 'Only erg sessions have on bike.'; if (stats(s).bikeFull) return 'Bikes full'; }
  else if (stats(s).full) return 'Session full';   // on bike stays open when full
  s.signups.push(bike ? { member: m, bike: true } : { member: m });
  return null;
}
// An admin adding someone: the same rules as joining, said with their name
export function addSomeone(sessions, id, m, bike, name) {
  const s = find(sessions, id);
  if (s && s.signups.some(x => x.member === m)) return `${name} is already signed up.`;
  if (s && clash(sessions, s, m)) return `${name} is already in a ${s.period} session that day.`;
  return join(sessions, id, m, bike);
}
export function leave(sessions, id, m) { const s = find(sessions, id); if (s) s.signups = s.signups.filter(x => x.member !== m); return null; }
export function toggleBike(sessions, id, m) {   // keeps the person's place in the join order
  const s = find(sessions, id), x = s && s.signups.find(y => y.member === m);
  if (!x || s.type !== 'erg') return 'Not available.';
  if (x.bike && stats(s).full) return 'Session full';
  if (!x.bike && stats(s).bikeFull) return 'Bikes full';
  x.bike = !x.bike;
  return null;
}

/* Admin rules. */
export function parseDate(t) {   // DD/MM/YYYY, or YYYY-MM-DD from the calendar picker, to YYYY-MM-DD, or null
  t = String(t).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t), m = iso ? [, iso[3], iso[2], iso[1]] : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); if (!m) return null;
  const d = +m[1], mo = +m[2], y = +m[3], dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
}
export function parseTime(t) {   // 17:00 or 17.00 (also 7:00 or 7.00), 24-hour, or null
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(t).trim());
  return m && +m[1] <= 23 && +m[2] <= 59 ? `${pad(+m[1])}:${m[2]}` : null;
}
export const periodOf = t => (t <= '12:00' ? 'morning' : 'evening');   // 12:00 or earlier is morning, later is evening
export const FIELDS = ['n', 'piece', 'rest', 'rate', 'notes'], MAXLEN = { n: 20, piece: 40, rest: 40, rate: 40, notes: 300 };
export function cleanBlocks(list) {   // trims, cuts to length, drops empty fields and empty blocks
  return (list || []).map(b => { const o = {}; FIELDS.forEach(k => { const t = String(b[k] || '').trim().slice(0, MAXLEN[k]); if (t) o[k] = t; }); return o; })
    .filter(o => Object.keys(o).length);
}
export function blockLine(b) {   // for example "6 x 2k, 5min Rest, Rate 26"
  const p = b.n && b.piece ? `${b.n} x ${b.piece}` : b.n ? `${b.n} pieces` : b.piece || '';
  return [p, b.rest && `${b.rest} Rest`, b.rate && `Rate ${b.rate}`].filter(Boolean).join(', ');
}
export function validate(f, defLimit = limitOf(f.type)) {   // a session needs only a date, a start time and a type
  const date = parseDate(f.date); if (!date) return { error: 'Pick a date.' };
  const time = parseTime(f.time); if (!time) return { error: 'Enter the start time as HH:MM or HH.MM, 24-hour, for example 17:00 or 17.00.' };
  if (!TYPES[f.type]) return { error: 'Choose a type.' };
  const v = { date, time, period: periodOf(time), type: f.type };
  const blocks = f.type === 'erg' ? cleanBlocks(f.blocks) : []; if (blocks.length) v.blocks = blocks;   // pieces are for erg only
  if (f.type === 'weights' && f.plan) v.planId = f.plan;   // a plan is for weights only
  const note = String(f.note || '').trim().slice(0, 300); if (note) v.note = note;   // optional on every type
  if (f.tt) v.tt = f.tt;
  if (f.type !== 'run') {
    const l = f.limit === '' || f.limit == null ? defLimit : Number(f.limit);
    if (!Number.isInteger(l) || l < 1) return { error: 'The limit must be a whole number, 1 or more.' };
    v.limit = l;
  }
  return { value: v };
}
let seq = 0;
export function saveSession(sessions, v, id) {   // creates, or edits in place and keeps the sign-ups. Lowering the limit never removes anyone.
  let s = id && find(sessions, id);
  if (!s) { s = { id: 'n' + (++seq), signups: [] }; sessions.push(s); }
  Object.assign(s, v); if (!v.blocks) delete s.blocks; if (!v.planId) delete s.planId; if (!v.note) delete s.note;
  if (v.type === 'run') delete s.limit;
  if (v.type !== 'erg') s.signups.forEach(x => { delete x.bike; });
  return s;
}
// The same session can run more than once a day, but not twice at the same time: same date, start time and type.
export function sameTime(sessions, v, id) {
  return sessions.some(s => s.id !== id && s.date === v.date && s.time === v.time && s.type === v.type)
    ? `There is already ${v.type === 'erg' ? 'an' : 'a'} ${TYPES[v.type]} session at ${v.time} that day. Pick another start time.` : null;
}
export function removeSession(sessions, id) { const i = sessions.findIndex(x => x.id === id); if (i >= 0) sessions.splice(i, 1); }

/* Weights plans: a name and one flat list of exercises, each with sets and reps. */
export function cleanExercises(list) {   // blank rows are ignored
  return (list || []).map(x => { const o = { name: String(x.name || '').trim().slice(0, 60), sets: String(x.sets || '').trim().slice(0, 10), reps: String(x.reps || '').trim().slice(0, 20) };
    const n = String(x.notes || '').replace(/\s+/g, ' ').trim().slice(0, 150); if (n) o.notes = n; return o; })
    .filter(x => x.name || x.sets || x.reps || x.notes);
}
export const setsReps = x => x.sets && x.reps ? `${x.sets} x ${x.reps}` : x.sets ? `${x.sets} sets` : x.reps ? `${x.reps} reps` : '';
export function validatePlan(f) {
  const name = String(f.name || '').trim().slice(0, 60); if (!name) return { error: 'Give the plan a name.' };
  const exercises = cleanExercises(f.exercises);
  if (exercises.some(x => !x.name)) return { error: 'Each exercise needs a name.' };
  return exercises.length ? { value: { name, exercises } } : { error: 'Add at least one exercise.' };
}
let pseq = 0;
export function savePlan(plans, v, id) {   // creates, or edits in place; sessions using the plan see the change
  let p = id && plans.find(x => x.id === id);
  if (!p) { p = { id: 'p' + (++pseq) }; plans.push(p); }
  Object.assign(p, v); return p;
}
export function deletePlan(plans, id) { const p = plans.find(x => x.id === id); if (p) p.deleted = true; }   // stays on sessions that use it
export const planOptions = (plans, current) => plans.filter(p => !p.deleted || p.id === current);   // a deleted plan can't be picked again

/* Reading a plan from a file: the exercise name, sets, reps and any coach's notes are kept. Weights are left out. Rows are arrays of cell text. */
const cleanName = t => String(t).replace(/^\s*(?:[A-Za-z]?\d+[.)]?|[-•*])\s+/, '').replace(/[\s:,\-–]+$/, '').trim();
const noteOf = t => String(t || '').replace(/\s+/g, ' ').trim().replace(/^reps?\b/i, '').replace(/^[\s,;:\-–]+/, '')   // drops a weight at the start, such as "@ 80kg" or "75%"
  .replace(/^@?\s*\d+(\.\d+)?\s*(kg|kgs|lbs?|%)(\s*(of\s*)?(1rm|max))?/i, '').replace(/^(bw|bodyweight)\b/i, '').replace(/^[\s,;:\-–()]+|[\s,;()]+$/g, '').trim();
export function parseLine(t) {   // "Squat 4 x 8", "Bench press: 3 sets of 10", "Row 3 10", "Plank 3x30s", "Lunge 3 x 10 each leg"
  t = String(t).replace(/\s+/g, ' ').trim();
  const m = /^(.*?[A-Za-z].*?)[\s:,\-–]+(\d+)\s*(?:sets?\s*(?:of|x)?|[x×*X])\s*(\d+\s*(?:[-–\/]\s*\d+)?\s*(?:s|sec|secs)?\b|amrap|max)/i.exec(t)
    || /^(.*?[A-Za-z].*?)\s+(\d+)\s+(\d+(?:\s*[-–]\s*\d+)?)$/.exec(t);
  return m ? { name: m[1], sets: m[2], reps: m[3].replace(/\s/g, ''), notes: noteOf(t.slice(m[0].length)) } : null;
}
// Table headings. A sets column can also hold both, such as "Working sets" or "Sets x Reps" with "3 × 5" in it.
const HEAD = { name: /^(exercises?|names?|movements?|lifts?)$/i, sets: /^(working\s+)?sets?(\s*(x|×|\/|&|and)\s*reps?)?$/i };
const HEAD_MORE = { reps: /^reps?$/i, notes: /^(notes?|coach(es|'s|s)?'?\s*notes?|comments?|cues?|coaching\s*(cues?|points?|notes?))$/i, day: /^days?$/i };
export function splitSR(t) {   // "3 × 5 per side" gives sets 3, reps 5, extra "per side"; "4" gives sets 4; anything else, such as "2–3 ramp-up sets", gives null
  t = String(t || '').replace(/\s+/g, ' ').trim();
  const m = /^(\d+)\s*(?:sets?\s*(?:of|x)?|[x×*X])\s*(\d+\s*(?:[-–\/]\s*\d+)?\s*(?:s|sec|secs)?\b|amrap|max)(.*)$/i.exec(t);
  return m ? { sets: m[1], reps: m[2].replace(/\s/g, ''), extra: noteOf(m[3]) } : /^\d+$/.test(t) ? { sets: t, reps: '', extra: '' } : null;
}
const joinNotes = (...a) => { const t = a.map(x => String(x || '').trim()).filter(x => x && !/^[—–-]+$/.test(x)).join('. '); return t.charAt(0).toUpperCase() + t.slice(1); };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const dayOf = t => { const w = (/^[a-z]+/i.exec(String(t || '').trim()) || [''])[0].toLowerCase(); return w.length >= 3 ? DAYS.find(d => d.toLowerCase().startsWith(w)) || null : null; };
// Gym plans are split by day: everything under "Tuesday" is one plan called Tuesday, and so on. A sheet named after a day counts too.
// With no day headings anywhere, a line like "GYM 1" or "Day 1" starts a plan instead, and each sheet is its own plan.
const PLAN_HEADING = /^(gym|day|plan|session|workout|programm?e|program|lifting|strength|upper|lower|push|pull|legs|full[ -]?body|weights)\b/i;
export function parsePlans(sections) {   // sections: [{ name (sheet name or ''), rows }], gives [{ name, exercises }]
  const plans = [];
  sections.forEach(sec => {
    let cur = null, cols = null;
    const start = (name, day) => { cur = { name, day, exercises: [] }; plans.push(cur); };
    const sheet = sec.name && !/^sheet\s*\d*$/i.test(sec.name) ? sec.name : '';
    if (dayOf(sheet) && sheet.length <= 40) start(dayOf(sheet), true);
    sec.rows.map(r => r.map(c => String(c ?? '').trim())).filter(r => r.some(Boolean)).forEach(r => {
      if (Object.values(HEAD).every(re => r.some(c => re.test(c)))) {   // a heading row; a day name in it, such as "Tuesday | Exercise | Sets", starts that day
        cols = Object.fromEntries(Object.entries({ ...HEAD, ...HEAD_MORE }).map(([k, re]) => [k, r.findIndex(c => re.test(c))]));
        const d = r.map(dayOf).find(Boolean); if (d && cols.day < 0) start(d, true);
        return;
      }
      const c = r.filter(Boolean); let x = null;
      if (cols) {   // inside a table only table rows count, so guidance text under it is ignored; other columns, such as weight or rest, are left out
        const sr = cols.reps >= 0 ? (/^\d+$/.test(r[cols.sets] || '') || !r[cols.sets] ? { sets: r[cols.sets] || '', reps: r[cols.reps] || '', extra: '' } : splitSR(r[cols.sets])) : splitSR(r[cols.sets]);
        if (sr && /[a-z]/i.test(r[cols.name] || '') && (sr.sets || /\d|amrap|max/i.test(sr.reps))) {   // warm-up rows like "2–3 ramp-up sets" and "—" rows are skipped
          x = { name: r[cols.name], sets: sr.sets, reps: sr.reps, notes: joinNotes(sr.extra, cols.notes >= 0 ? r[cols.notes] : '') };
          const d = cols.day >= 0 && dayOf(r[cols.day]); if (d && !(cur && cur.day && cur.name === d)) start(d, true);   // a Day column
        }
      }
      else if (c.length >= 3 && /[a-z]/i.test(c[0]) && /^\d+$/.test(c[1]) && /\d|amrap|max/i.test(c[2])) x = { name: c[0], sets: c[1], reps: c[2], notes: noteOf(c.slice(3).join(', ')) };
      else if (c.length <= 3) x = parseLine(c.join(' '));   // free text is a line or two; wider rows, such as a filled-in tracker, are not exercises
      if (x) { if (!cur) start(sheet, false); cur.exercises.push(x); return; }
      const t = c.join(' ').replace(/\s+/g, ' ');
      if (c.length > 3 || t.length > 40) return;
      if (dayOf(t)) start(dayOf(t), true);
      else if (!(cur && cur.day) && c.length <= 2 && PLAN_HEADING.test(t)) start(t, false);   // inside a day, other headings don't split it
    });
  });
  const byDay = plans.some(p => p.day && p.exercises.length);   // with day headings, anything not under a day is ignored
  return plans.filter(p => !byDay || p.day)
    .map(p => ({ name: p.name.slice(0, 60), exercises: cleanExercises(p.exercises.map(x => ({ ...x, name: cleanName(x.name) }))).filter(x => x.name).slice(0, 50) }))
    .filter(p => p.exercises.length).slice(0, 10);
}
export const parseRows = rows => parsePlans([{ name: '', rows }]).flatMap(p => p.exercises).slice(0, 50);
export function pdfLines(items) {   // PDF text pieces to rows: same height means the same line, close pieces join into one cell
  const it = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width || 0 }))
    .sort((a, b) => b.y - a.y || a.x - b.x), lines = [];
  it.forEach(i => { const l = lines[lines.length - 1]; if (l && Math.abs(l.y - i.y) <= 2) l.items.push(i); else lines.push({ y: i.y, items: [i] }); });
  return lines.map(l => l.items.sort((a, b) => a.x - b.x).reduce((cells, i, k, a) => {
    if (k && i.x - (a[k - 1].x + a[k - 1].w) < 4) cells[cells.length - 1] += ' ' + i.s; else cells.push(i.s); return cells; }, []));
}

/* Timetable: what the PDF lists for a date, and what "Use this" puts into the add form. tt is { days: { 'YYYY-MM-DD': [entry] } }. */
export const ttFor = (tt, date) => (tt.days[date] || []).map((e, i) => ({ ...e, key: date + '#' + i }));
export const ttHas = (tt, date) => Object.prototype.hasOwnProperty.call(tt.days, date);
// The recommended plan for a date is the newest plan named after that weekday, such as "Tuesday" or "Tuesday - GYM 1".
export const recommendPlan = (plans, iso) => iso ? [...plans].reverse().find(p => !p.deleted && dayOf(p.name) === dayName(iso)) || null : null;
export function ttFill(e, plans) {   // the admin still adds the start time
  const p = e.plan && (plans.find(x => !x.deleted && x.name.trim().toLowerCase() === e.plan.toLowerCase()) || recommendPlan(plans, e.key.split('#')[0]));
  return { type: e.type, blocks: e.blocks || [], planId: p ? p.id : '', note: e.note || (e.plan && !p ? e.plan : ''), tt: e.key };
}
export const ttSummary = e => e.blocks ? e.blocks.map(blockLine).join('; ') : e.note || (e.plan ? 'Weights plan ' + e.plan : '');

// The home box: each of today's workouts, of every type, without times. Today's sessions in start-time order, then today's
// timetable sessions not added yet. The same workout on twice (say at 06:15 and 17:00) shows once.
// A workout is { type, label, blocks?, planId?, note? }: erg pieces, a weights plan, or a run's note.
const workout = (type, label, blocks, planId, note) => {
  const w = { type, label };
  if (type === 'erg' && blocks && blocks.length) w.blocks = blocks;
  if (type === 'weights' && planId) w.planId = planId;
  if (note && note !== label && (type === 'run' || (type === 'weights' && !planId))) w.note = note;   // an erg's notes are in its pieces
  return w;
};
export function wodItems(sessions, tt, plans, day) {
  const entries = ttFor(tt, day), out = [], seen = new Set();
  const add = w => { const k = JSON.stringify(w); if (!seen.has(k)) { seen.add(k); out.push(w); } };
  sessions.filter(s => s.date === day).sort((a, b) => a.time < b.time ? -1 : 1).forEach(s => {
    const e = entries.find(x => x.key === s.tt);   // a session from the timetable keeps the timetable's name, such as GYM 1
    add(workout(s.type, e ? e.label : TYPES[s.type], s.blocks, s.planId, s.note));
  });
  entries.filter(e => !sessions.some(s => s.tt === e.key)).forEach(e => { const v = ttFill(e, plans); add(workout(e.type, e.label, v.blocks, v.planId, v.note)); });
  return out;
}

// The mileage tracker (the men's squad, for now): people signed up to an erg or run session, past or still to come,
// can add what they did. The server checks the same things; the spreadsheet rules are in the tracker module.
export const trackable = (s, member) => !!s && (s.type === 'erg' || s.type === 'run') && s.signups.some(x => x.member === member);
// The distances a session sets, for one-tap buttons: the timetable writes them as "Distance: 22k", "22k UT2" and "Or 44k on the C2 bike",
// and a run's note says something like "10k Club Run". [{ kind, km }], the session's own kind first; [] when it sets none.
export function setDistances(s) {
  const text = [s.note || '', ...(s.blocks || []).flatMap(b => [b.piece || '', b.notes || ''])].join('\n'), out = [];
  const find = re => Number((re.exec(text) || [])[1] || 0), add = (kind, km) => { if (km > 0 && km <= 100) out.push({ kind, km }); };
  if (s.type === 'run') add('run', find(/(\d+(?:\.\d+)?)\s*k\b/i));
  else { add('erg', find(/distance:?\s*(\d+(?:\.\d+)?)\s*k\b/i) || find(/(\d+(?:\.\d+)?)\s*k\s+ut2/i)); add('bike', find(/or\s+(\d+(?:\.\d+)?)\s*k\s+on the c2 bike/i)); }
  return out;
}
export function trackError(s, member, kind, metres, seconds) {
  if (!s) return 'That session no longer exists.';
  if (s.type !== 'erg' && s.type !== 'run') return 'Only erg and run sessions go in the tracker.';
  if (!s.signups.some(x => x.member === member)) return 'You are not signed up to that session.';
  if (!KINDS[s.type].includes(kind)) return s.type === 'erg' ? 'Choose Erg or Bike.' : 'Choose Run, Erg or Bike.';
  if (!Number.isInteger(metres) || metres < 1 || metres > 100000) return 'Enter a distance up to 100 km.';
  if (seconds != null && !(seconds >= 1 && seconds <= 86400)) return 'Enter a time under 24 hours.';
  return null;
}

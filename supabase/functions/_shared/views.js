// The Tracker page's two tabs, made from the squad's Google Sheets (plain JS, so the server function and the tests share it).
import { tabFor } from './tracker.js';

// Erg rankings: one tab per session. A1 the date (d/m/yyyy), B1 the workout, row 2 the headings (Rank, Name, Split/500m...),
// then a row per rower; a row's colour (on its name) means something, explained by the KEY in column K.
// tabs: [{ title, rows: [[{ text, colour }]] }], colour null when none. Newest first; tabs without a date (TEMPLATE, Attendance)
// or a result are left out. A date can have a note after it, like "28/09/2026 (TRIALS WEEK)".
const iso = t => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(t).trim()); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
export function ergView(tabs) {
  const out = [];
  tabs.forEach((t, order) => {
    const rows = t.rows, text = (r, c) => String(rows[r]?.[c]?.text ?? '').trim();
    const date = iso(text(0, 0));
    if (!date || text(1, 0) !== 'Rank') return;
    let n = 0; while (text(1, n)) n++;   // the headings, up to the first empty one
    const people = [];
    for (let r = 2; r < rows.length; r++) {
      if (!text(r, 1) || ![...Array(n).keys()].some(c => c > 1 && text(r, c))) continue;   // a name with no result yet
      people.push({ cells: [...Array(n).keys()].map(c => text(r, c)), colour: rows[r][1]?.colour ?? null });
    }
    if (!people.length) return;
    const keep = [...Array(n).keys()].filter(c => c < 2 || people.some(p => p.cells[c]));   // columns nobody filled in are left out
    const key = [];
    for (let r = 2; r < rows.length; r++) if (text(r, 10)) key.push({ text: text(r, 10), colour: rows[r][10]?.colour ?? null });
    out.push({ title: t.title, date, workout: text(0, 1), order, columns: keep.map(c => text(1, c).replace('Distace', 'Distance')),
      rows: people.map(p => ({ cells: keep.map(c => p.cells[c]), colour: p.colour })), key });
  });
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order).map(({ order, ...s }) => s);
}

// Only the sessions a rower took part in (their nickname, full name or first name has a result there), so no one gets the others' pieces
export const tookPart = (erg, name, first, resultsTo) => erg.filter(s => tabFor(s.rows.map(r => r.cells[1]), name, first, resultsTo));

// A sheet colour as #rrggbb, or null for white or none
export function hex(c) {
  if (!c) return null;
  const v = ['red', 'green', 'blue'].map(k => Math.round((c[k] ?? 0) * 255));
  return v.every(x => x === 255) ? null : '#' + v.map(x => x.toString(16).padStart(2, '0')).join('');
}

// Mileage: "Squad Mileage (Kms)" (row 1: Month, Week, Date Starting, Squad Avg, then a column per rower up to Note; a month's
// name in A starts it, then a row per week) and "Monthly Rankings" (a block of 4 columns per month: Rank, Name, Total).
// Newest first, and only weeks and months someone has done something in.
const num = v => parseFloat(String(v ?? '').replace(/km/i, '')) || 0;
export function milesView(squad, monthly) {
  const head = squad[0] ?? [], names = [];
  for (let c = 4; c < head.length && head[c] && head[c] !== 'Note'; c++) names.push(head[c]);
  const weeks = []; let month = '';
  for (const r of squad.slice(1)) {
    if (r[0]) month = r[0];
    if (!r[1]) continue;
    const people = names.map((name, i) => ({ name, km: num(r[4 + i]) })).filter(p => p.km > 0).sort((a, b) => b.km - a.km);
    if (people.length) weeks.push({ month, week: String(r[1]), date: String(r[2] ?? ''), avg: num(r[3]), people });
  }
  const months = [];
  for (let c = 0; c < (monthly[0] ?? []).length; c += 4) {
    if (!monthly[0][c]) continue;
    const people = monthly.slice(2).filter(r => r[c + 1] && num(r[c + 2]) > 0).map(r => ({ rank: String(r[c] ?? ''), name: r[c + 1], km: num(r[c + 2]) }));
    if (people.length) months.push({ month: monthly[0][c], people });
  }
  return { weeks: weeks.reverse(), months: months.reverse() };
}

// Piece attendance: the ERG sheet's "Attendance" tab works it out (row 2 the headings, then a row per rower). Columns are found
// by their heading, so moving them in the sheet is fine. A rower with no pieces in the last 3 weeks has "–" there.
// rows: [[{ text }]] as for ergView. [{ name, pct, pieces, rank3, pct3, pieces3 }], in the sheet's order; [] without the tab.
export function attendanceView(rows = []) {
  const text = (r, c) => c < 0 ? '' : String(rows[r]?.[c]?.text ?? '').trim(), head = (rows[1] ?? []).map((_, c) => text(1, c));
  const col = h => head.indexOf(h), name = col('Name');
  if (name < 0) return [];
  const out = [];
  for (let r = 2; r < rows.length; r++) if (text(r, name)) out.push({ name: text(r, name), pct: text(r, col('% Done')), pieces: text(r, col('Pieces Done')),
    rank3: text(r, col('3 Wk Rank')), pct3: text(r, col('Last 3 Weeks %')), pieces3: text(r, col('Last 3 Weeks Pieces')) });
  return out;
}

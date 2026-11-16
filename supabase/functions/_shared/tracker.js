// The mileage tracker's rules, shared by the app and the server function that writes the Google Sheets (plain JS, so both can use it).
// A rower's tab: row 1 headers, then month rows ("November" in A) and week rows (week number in B, its Monday as a date in C).
// Columns E to R are Monday to Sunday, two cells a day (AM, PM), in km (or minutes on a Mins tab). The cell colour says what it was.

export const KINDS = { erg: ['erg', 'bike'], run: ['run', 'erg', 'bike'] };   // what can be entered on each kind of session
// Someone's tab in the squad's sheet: the nickname saved on their account ("results to", when it isn't a link to their own
// sheet: "Glen" for Daniel Fleming), or else their full name, or else their first name (any case).
export const nickname = resultsTo => resultsTo && !/docs\.google\.com\/spreadsheets\//.test(resultsTo) ? resultsTo : '';
export const tabFor = (titles, name, first, resultsTo) => { const find = n => n ? titles.find(t => t.trim().toLowerCase() === String(n).trim().toLowerCase()) : undefined;
  return find(nickname(resultsTo)) ?? find(name) ?? find(first) ?? null; };
export const NAMES = { erg: 'Erg', bike: 'Bike', run: 'Run' };
export const COLOURS = { erg: { red: 1, green: 1, blue: 1 }, bike: { red: 0.851, green: 0.918, blue: 0.827 }, run: { red: 1, green: 0.851, blue: 0.4 } };
const WHITE = COLOURS.erg;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// What goes in the sheet: km rounded up to 0.1, bike counted as half
export const km = (metres, kind) => Math.ceil(metres / (kind === 'bike' ? 2 : 1) / 100 - 1e-9) / 10;
export const minutes = seconds => Math.floor(seconds / 60) + seconds % 60 / 100;   // minutes.seconds, as the rowers write it: 45:30 is 45.30
const secs = v => { const m = Math.floor(v + 1e-9); return m * 60 + Math.round((v - m) * 100); };   // and back: 45.30 is 2730 seconds
export const half = time => time < '12:00' ? 0 : 1;   // before noon is AM

// "45", "45:30" or "1:05:30" → seconds; null when empty, NaN when it doesn't make sense
export function parseTime(t) {
  t = String(t ?? '').trim(); if (!t) return null;
  if (!/^\d+(:[0-5]\d){0,2}$/.test(t)) return NaN;
  const p = t.split(':').map(Number);
  return p.length === 1 ? p[0] * 60 : p.length === 2 ? p[0] * 60 + p[1] : p[0] * 3600 + p[1] * 60 + p[2];
}
export const showTime = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

// Dates: ISO "YYYY-MM-DD" ↔ the sheet's day numbers (days since 30/12/1899)
const DAY = 864e5, EPOCH = Date.UTC(1899, 11, 30);
export const serial = iso => Math.round((Date.parse(iso + 'T00:00:00Z') - EPOCH) / DAY);
const weekday = iso => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7;   // Monday 0
export const monday = iso => serial(iso) - weekday(iso);
export const column = (iso, h) => 4 + weekday(iso) * 2 + h;   // 0-based: E is 4

// A cell's number: numbers, "", "0" and "9km" all count; anything else ("Weights") is someone's note
export function amount(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(?:kms?)?\s*$/i.exec(v);
  return m ? Number(m[1]) : null;
}
const round = x => Math.round(x * 100) / 100;
const same = (a, b) => ['red', 'green', 'blue'].every(k => Math.abs((a?.[k] ?? 0) - (b?.[k] ?? 0)) < 0.01);

// rows: column A to C of the tab (A1 down). The week's row index (0-based), or the rows to add so it exists.
// Returns { row } or { row, add: [{ month } | { week, date }] } (added after the last row), or { error }.
export function findWeek(rows, iso) {
  const want = monday(iso);
  let last = -1;
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i]?.[2];
    if (typeof c === 'number') { if (c === want) return { row: i }; last = i; }
  }
  if (last < 0) return { error: 'That tab has no weeks in it.' };
  const lastDate = rows[last][2], lastWeek = Number(rows[last][1]) || 0;
  if (want < lastDate) return { error: 'That week isn\'t in the spreadsheet.' };
  if ((want - lastDate) / 7 > 10) return { error: 'That week is too far past the last week in the spreadsheet.' };
  const add = []; let end = rows.length - 1;
  while (end > last && rows[end].every(v => v === '' || v == null)) end--;   // added after the last thing written
  let month = new Date(EPOCH + lastDate * DAY).getUTCMonth();
  for (let d = lastDate + 7, w = lastWeek + 1; d <= want; d += 7, w++) {
    const m = new Date(EPOCH + d * DAY).getUTCMonth();
    if (m !== month) { add.push({ month: MONTHS[m] }); month = m; }
    add.push({ week: w, date: d });
  }
  return { row: end + add.length, add, after: end, copy: last };
}

// The cell to write: the session's half of the day unless someone has written a note there, then the other half.
// cells: [AM, PM] values. Returns the half, or null when both have notes.
export function pickHalf(cells, h) {
  if (amount(cells[h]) !== null) return h;
  if (amount(cells[1 - h]) !== null) return 1 - h;
  return null;
}

// The cell after taking off what this entry wrote before (was) and adding what it is now (now), of this kind.
// Colour: the kind's colour when only this entry is in the cell; otherwise left alone if it already matches, else white (not sure).
// mins: the cell is minutes.seconds, so it adds up in seconds (20.45 + 45.30 is 66.15).
export function updateCell({ value, colour }, was, now, kind, mins = false) {
  const to = mins ? secs : x => x, back = mins ? s => round(minutes(s)) : x => x;
  const rest = round(to(amount(value)) - to(was)), total = round(rest + to(now));
  if (total <= 0) return { value: '', colour: WHITE };
  if (rest <= 0) return { value: back(total), colour: COLOURS[kind] };
  return { value: back(total), colour: now > 0 && !same(colour, COLOURS[kind]) ? WHITE : colour };
}

/* Reading the club's monthly training timetable PDF (the layout of reference/Nov_26.pdf).
   Weekly blocks have a row of dates such as "2-Nov". Under each date are Session, Distance and Time columns,
   and each day has three rows, each starting with a label such as Ergo, GYM, Run or Off. "Off" rows are left out.
   The PDF has no times; the admin adds those when making a session. If a future PDF's layout breaks this, fix it here. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LABEL = /^(off|ergo|bike\/ergo|row|gym|run|provinces indoor)$/i;
const DATE = /^(\d{1,2})-([A-Z][a-z]{2})$/;
const pad = n => String(n).padStart(2, '0');
const km = t => t.toLowerCase().replace(/^(\d+)$/, '$1k');   // "16" and "22K" become "16k" and "22k"

// One erg row's detail lines, such as "8 x 500m @RP '5min" or "3 x 18min", "6min@22:6min@24;6min@26", "5min Rest", "Threshold".
function ergBlock(lines, distance) {
  const b = {}, notes = [];
  for (let t of lines) {
    t = t.replace(/inbetween/gi, 'in between');   // a typo in the club's sheet
    let m;
    if (!b.piece && (m = /^(\d+(?:\s*x\s*\d+)*)\s*x\s*(.+?)(?:\s+on\s+(\S+)\s+off)?(?:\s*@\s*(\w+))?(?:\s*'\s*(\w+))?(?:\s+rest)?$/i.exec(t))) {
      b.n = m[1].replace(/\s*x\s*/gi, ' x '); b.piece = m[2];
      if (m[3] || m[5]) b.rest = m[3] || m[5];
      if (m[4]) b.rate = m[4];
    } else if ((m = /^(\S+)\s+rest$/i.exec(t))) b.rest = m[1];
    else if (/@/.test(t)) {   // split rates: "6min@22:6min@24;6min@26" gives Rate 22/24/26, with the detail in the notes
      const parts = t.split(/[:;]/).map(p => p.trim().replace(/\s*@\s*/, ' @'));
      b.rate = parts.map(p => p.split('@')[1]).join('/'); notes.push(parts.join(', '));
    } else if (/[a-z]/.test(t)) notes.push(t);   // lines in capitals only repeat the line above for emphasis
  }
  if (!b.piece && notes.length) b.piece = notes.shift();   // "2K Trial"
  if (distance) notes.push('Distance: ' + distance);
  if (notes.length) b.notes = notes.join('. ');
  return b;
}

function entry(label, lines, distances) {
  const l = label.toLowerCase();
  if (l === 'gym') return { type: 'weights', label: lines[0] || 'GYM', plan: lines[0] || 'GYM' };
  if (l === 'run') return { type: 'run', label: 'Run', note: lines.join(' ') || 'Run' };
  if (lines.some(t => /^ut2$/i.test(t))) {   // "22k UT2, or 44k on the C2 bike"
    const [erg, bike] = distances;
    return { type: 'erg', label, blocks: [{ piece: `${erg || ''} UT2`.trim(), ...(bike ? { notes: `Or ${bike} on the C2 bike` } : {}) }] };
  }
  const e = { type: 'erg', label, blocks: [ergBlock(lines, distances[0])] };
  if (l === 'row' || l === 'provinces indoor') e.note = label;   // there is no rowing type, so the note says so
  return e;
}

// pages: the text items of each page from pdf.js. Gives { month: 'YYYY-MM' (the month most dates fall in), days: { 'YYYY-MM-DD': [entry] } }.
export function readTimetable(pages, year) {
  const days = {}, count = {};
  for (const items of pages) {
    const it = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5] }));
    const dates = it.filter(i => DATE.test(i.s)).sort((a, b) => b.y - a.y || a.x - b.x);
    const weeks = [...new Set(dates.map(d => Math.round(d.y)))];
    for (const d of dates) {
      const [, dd, mon] = DATE.exec(d.s), mi = MONTHS.indexOf(mon); if (mi < 0) continue;
      const w = weeks.indexOf(Math.round(d.y)), bottom = w + 1 < weeks.length ? weeks[w + 1] + 3 : -Infinity;
      const row = dates.filter(o => Math.round(o.y) === Math.round(d.y)), next = row.find(o => o.x > d.x + 20);
      const left = d.x - 80, right = next ? next.x - 80 : Infinity, split = d.x - 34;   // the Session column ends where Distance begins
      const mine = it.filter(i => i.x >= left && i.x < right && i.y < d.y - 7 && i.y > bottom);   // below the Session / Distance / Time headings
      const words = mine.filter(i => i.x < split).sort((a, b) => b.y - a.y);
      const dist = mine.filter(i => i.x >= split && /^\d+k?$/i.test(i.s) && i.s !== '0');
      const iso = `${year + (count.first != null && mi < count.first - 6 ? 1 : 0)}-${pad(mi + 1)}-${pad(+dd)}`;
      count.first ??= mi; count[mi] = (count[mi] || 0) + 1;
      const rows = []; words.forEach(i => LABEL.test(i.s) ? rows.push({ label: i.s, y: i.y, lines: [] }) : rows.length && rows[rows.length - 1].lines.push(i.s));
      days[iso] = rows.filter(r => !/^off$/i.test(r.label)).map((r, k, all) => {
        const below = rows[rows.indexOf(r) + 1];
        const ds = dist.filter(i => i.y <= r.y + 2 && (!below || i.y > below.y + 2)).sort((a, b) => b.y - a.y).map(i => km(i.s));
        return entry(r.label, r.lines, [...new Set(ds)]);
      });
    }
  }
  const top = Object.keys(count).filter(k => k !== 'first').sort((a, b) => count[b] - count[a])[0];
  return { month: top == null ? null : `${year}-${pad(+top + 1)}`, days };
}

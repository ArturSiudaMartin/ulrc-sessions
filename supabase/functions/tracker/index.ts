// { session }: puts the signed-in member's tracker entry for that session into their Google Sheet, or takes it out again.
// It adds this entry's km to that day's AM or PM cell (the other half if there's a note like "Weights" there), takes off
// what the entry put there before, colours the cell, and adds the week's row if the sheet doesn't have it yet.
// It goes into the member's tab in the men's sheet: the one named after them, or their nickname saved as "results to". Someone whose "results to" is a link to their own
// sheet (set in the database, for Artur) goes there instead: its "By Session (Kms)" tab, and the time into "By Session (Mins)".
// Replies { error: null } when the sheet is up to date, or { error: reason } (the entry keeps the reason until it works).
import { server, reply, preflight } from '../_shared/server.ts';
import { sheets } from '../_shared/google.ts';
import { km, minutes, half, column, findWeek, pickHalf, updateCell, amount, tabFor, nickname } from '../_shared/tracker.js';

const MEN = Deno.env.get('MEN_SHEET') ?? '';
const TEST = JSON.parse(Deno.env.get('TEST_SHEETS') ?? '{}');   // on the test project: each real sheet's id → its test copy, so tests never touch the real ones
const sheetOf = (id: string) => Object.keys(TEST).length ? TEST[id] ?? '' : id;   // and nothing else there
const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
type Entry = Record<string, any>;

// Adds now − was to the day's cell on one tab. h: the half it wrote to before (or null), want: the session's half.
async function write(id: string, tab: string, day: string, h: number | null, want: number, was: number, now: number, kind: string) {
  // one read: the tab's id, and its values and colours (A to R of the first 300 rows)
  const g = await sheets(id, 'GET', `?ranges=${encodeURIComponent(quote(tab) + '!A1:R300')}&fields=sheets(properties(sheetId,title),data.rowData.values(effectiveValue,effectiveFormat.backgroundColor))`);
  const t = g.sheets?.[0], sheetId = t.properties.sheetId;
  const grid0 = (t.data?.[0]?.rowData ?? []).map((r: any) => r.values ?? []);
  const val = (c: any) => { const e = c?.effectiveValue; return e ? e.numberValue ?? e.stringValue ?? e.boolValue ?? '' : ''; };
  const rows = grid0.map((r: any[]) => r.map(val));
  const wk = findWeek(rows, day);
  if (wk.error) throw new Error(wk.error);
  const requests: unknown[] = [];
  if (wk.add) {   // the missing weeks (and month names), copied from the last week's row so its total formula and look come too
    if (was) throw new Error('That week is no longer in the spreadsheet.');
    wk.add.forEach((r: any, i: number) => {
      const at = wk.after + 1 + i;
      if (r.month) { requests.push(cells(sheetId, at, 0, [{ userEnteredValue: { stringValue: r.month } }])); return; }
      requests.push({ copyPaste: { source: grid(sheetId, wk.copy, 0, 20), destination: grid(sheetId, at, 0, 20), pasteType: 'PASTE_NORMAL' } });
      requests.push(cells(sheetId, at, 0, [{ userEnteredValue: {} }, { userEnteredValue: { numberValue: r.week } }, { userEnteredValue: { numberValue: r.date } }]));
      requests.push(cells(sheetId, at, 4, Array(14).fill({ userEnteredValue: {}, userEnteredFormat: { backgroundColor: { red: 1, green: 1, blue: 1 } } }), 'userEnteredValue,userEnteredFormat.backgroundColor'));
    });
  }
  const row = rows[wk.row] ?? [], c0 = column(day, 0);
  const hh = was && h !== null ? h : pickHalf([row[c0], row[c0 + 1]], want);
  if (hh === null) throw new Error('Both halves of that day have notes in the sheet, so there\'s nowhere to add it.');
  const col = c0 + hh;
  if (amount(row[col]) === null) throw new Error('Someone wrote a note in that cell, so it can\'t be changed. Fix it in the sheet.');
  const colour = (!wk.add && grid0[wk.row]?.[col]?.effectiveFormat?.backgroundColor) || { red: 1, green: 1, blue: 1 };
  const mins = /Mins/.test(tab), next = updateCell({ value: row[col], colour }, was, now, kind, mins);
  const format = mins ? { backgroundColor: next.colour, numberFormat: { type: 'NUMBER', pattern: '0.00' } } : { backgroundColor: next.colour };   // 45.30 shows as 45.30, not 45.3
  requests.push(cells(sheetId, wk.row, col, [{ userEnteredValue: next.value === '' ? {} : { numberValue: next.value }, userEnteredFormat: format }],
    'userEnteredValue,userEnteredFormat.backgroundColor' + (mins ? ',userEnteredFormat.numberFormat' : '')));
  await sheets(id, 'POST', ':batchUpdate', { requests });
  return hh;
}
const grid = (sheetId: number, row: number, col: number, end: number) => ({ sheetId, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: col, endColumnIndex: end });
const cells = (sheetId: number, row: number, col: number, values: unknown[], fields = 'userEnteredValue') =>
  ({ updateCells: { range: grid(sheetId, row, col, col + values.length), rows: [{ values }], fields } });

Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const { data: { user } } = await server.auth.getUser(token);
  if (!user) return reply({ error: 'Please sign in again.' });
  const { data: me } = await server.from('profiles').select('name, first_name, role, squad, results_to, removed_at').eq('id', user.id).maybeSingle();
  if (!me || me.role !== 'admin' || me.squad !== 'men' || me.removed_at) return reply({ error: 'The tracker is only for the men\'s squad admins for now.' });
  const { session } = await req.json().catch(() => ({}));

  const stale = new Date(Date.now() - 60e3).toISOString();   // one write at a time per entry; a write that died a minute ago doesn't block
  const { data: [e] = [] } = await server.from('tracker_entries').update({ busy_at: new Date().toISOString() })
    .eq('member', user.id).eq('session_id', String(session ?? '')).or(`busy_at.is.null,busy_at.lt.${stale}`).select();
  if (!e) {
    const { data: there } = await server.from('tracker_entries').select('id').eq('member', user.id).eq('session_id', String(session ?? '')).maybeSingle();
    return reply({ error: there ? 'Still saving the last change. Try again in a moment.' : null });
  }
  const save = (v: Entry) => server.from('tracker_entries').update({ busy_at: null, ...v }).eq('id', e.id);
  try {
    const link = /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(me.results_to ?? '')?.[1];
    const own = link && link !== MEN ? link : undefined;   // a link to the squad's sheet is just the squad's sheet
    const id = sheetOf(own ?? MEN);
    if (!id) throw new Error(Object.keys(TEST).length ? 'The test site only writes to the test copies of the sheets.' : 'The men\'s spreadsheet is not set up yet.');
    let tab = 'By Session (Kms)';
    if (!own) {
      const g = await sheets(id, 'GET', '?fields=sheets.properties.title');
      tab = tabFor(g.sheets.map((s: any) => s.properties.title), me.name, me.first_name, me.results_to)
        ?? (() => { throw new Error(`There's no tab called ${[nickname(me.results_to), me.name, me.first_name].filter(Boolean).join(' or ')} in the squad's spreadsheet. Rename the tab to the name in the app.`); })();
    }
    const want = half(e.start_time), state: Entry = {};
    const kmNow = e.removed ? 0 : km(e.metres, e.kind);
    state.sheet_half = await write(id, tab, e.day, e.sheet_half, want, Number(e.sheet_km ?? 0), kmNow, e.kind);
    state.sheet_km = kmNow || null;
    if (own) {
      await save({ ...state, busy_at: new Date().toISOString() });   // the km are in: remember that before the time goes in
      const minsNow = e.removed || !e.seconds ? 0 : minutes(e.seconds), was = Number(e.sheet_mins ?? 0);
      if (minsNow || was) { state.mins_half = await write(id, 'By Session (Mins)', e.day, e.mins_half, want, was, minsNow, e.kind); state.sheet_mins = minsNow || null; }
    }
    if (e.removed) await server.from('tracker_entries').delete().eq('id', e.id);
    else await save({ ...state, error: null });
    return reply({ error: null });
  } catch (err) {
    const error = (err as Error).message || 'The spreadsheet could not be updated.';
    await server.from('tracker_entries').update({ error, busy_at: null }).eq('id', e.id);
    return reply({ error });
  }
});

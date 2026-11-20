// { view: 'erg' | 'attendance' | 'miles' | 'sheet' }: the Tracker page's tabs, read from the squad's Google Sheets (only read, never changed).
// sheet: { url }, the link to the member's own tab in the men's sheet (or to their own sheet, when that is where their mileage goes).
// erg: the ranking of each session in the ERG sheet the member has a result in (an admin: every session; all its tabs, hidden ones too), newest first. attendance: its Attendance tab, read with them. miles: the weekly squad mileage and the monthly rankings.
// Replies { erg } / { attendance } / { miles } / { sheet }, or { error }. Each answer is kept for a minute, as Google lets the robot read only about 60 times a minute.
import { server, reply, preflight } from '../_shared/server.ts';
import { sheets } from '../_shared/google.ts';
import { ergView, attendanceView, milesView, hex, tookPart } from '../_shared/views.js';
import { tabFor } from '../_shared/tracker.js';

const TEST = JSON.parse(Deno.env.get('TEST_SHEETS') ?? '{}');   // on the test project: each real sheet's id → its test copy
const sheetOf = (id: string) => Object.keys(TEST).length ? TEST[id] ?? '' : id;
const ERG = sheetOf(Deno.env.get('ERG_SHEET') ?? ''), MEN = sheetOf(Deno.env.get('MEN_SHEET') ?? '');
const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
// Kept as the read in progress, so the Erg rankings tab's two asks (erg and attendance, at the same moment) share one read of the sheet
const kept: Record<string, { at: number, body: Promise<any> }> = {};

const read = {
  async erg() {
    if (!ERG) throw new Error('The erg spreadsheet is not set up yet.');
    const meta = await sheets(ERG, 'GET', '?fields=sheets.properties.title');
    const titles = meta.sheets.map((s: any) => s.properties.title);
    const g = await sheets(ERG, 'GET', '?' + titles.map((t: string) => 'ranges=' + encodeURIComponent(quote(t) + '!A1:K80')).join('&')
      + '&fields=sheets(properties.title,data.rowData.values(formattedValue,effectiveFormat.backgroundColor))');
    const tabs = g.sheets.map((s: any) => ({ title: s.properties.title,
      rows: (s.data?.[0]?.rowData ?? []).map((r: any) => (r.values ?? []).map((v: any) => ({ text: v.formattedValue ?? '', colour: hex(v.effectiveFormat?.backgroundColor) }))) }));
    return { erg: ergView(tabs), attendance: attendanceView(tabs.find((t: any) => t.title === 'Attendance')?.rows) };
  },
  async tabs() {   // the men's sheet's tabs: [{ title, sheetId }]
    if (!MEN) throw new Error("The men's spreadsheet is not set up yet.");
    return (await sheets(MEN, 'GET', '?fields=sheets.properties(title,sheetId)')).sheets.map((s: any) => s.properties);
  },
  async miles() {
    if (!MEN) throw new Error('The men\'s spreadsheet is not set up yet.');
    const g = await sheets(MEN, 'GET', `/values:batchGet?ranges=${encodeURIComponent("'Squad Mileage (Kms)'!A1:BZ300")}&ranges=${encodeURIComponent("'Monthly Rankings'!A1:AN100")}`);
    return milesView(g.valueRanges[0].values ?? [], g.valueRanges[1].values ?? []);
  }
};

Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const { data: { user } } = await server.auth.getUser(token);
  if (!user) return reply({ error: 'Please sign in again.' });
  const { data: me } = await server.from('profiles').select('name, first_name, results_to, role, squad, removed_at').eq('id', user.id).maybeSingle();
  if (!me || me.squad !== 'men' || me.removed_at) return reply({ error: 'The tracker is only for the men\'s squad for now.' });
  const { view } = await req.json().catch(() => ({}));
  if (!['erg', 'attendance', 'miles', 'sheet'].includes(view)) return reply({ error: 'Choose erg or miles.' });
  const doc = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
  try {
    const own = /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(me.results_to ?? '')?.[1];
    if (view === 'sheet' && own && sheetOf(own) && sheetOf(own) !== MEN) return reply({ sheet: { url: doc(sheetOf(own)) } });
    if (view === 'sheet') {   // read fresh each time (one small read), so a tab added a moment ago is found
      const tabs = await read.tabs() as { title: string, sheetId: number }[], mine = tabFor(tabs.map(t => t.title), me.name, me.first_name, me.results_to);
      return reply({ sheet: { url: doc(MEN) + (mine ? `#gid=${tabs.find(t => t.title === mine)!.sheetId}` : '') } });
    }
    const from = view === 'attendance' ? 'erg' : view as 'erg' | 'miles';   // attendance comes with the erg read
    if (!kept[from] || Date.now() - kept[from].at > 60e3) { const body = read[from](); kept[from] = { at: Date.now(), body }; body.catch(() => { if (kept[from]?.body === body) delete kept[from]; }); }   // a failed read is tried again next time
    const body = await kept[from].body;
    return reply({ [view]: view === 'erg' && me.role !== 'admin' ? tookPart(body.erg, me.name, me.first_name, me.results_to) : from === 'erg' ? body[view] : body });
  } catch (err) {
    return reply({ error: (err as Error).message || 'The spreadsheet could not be read.' });
  }
});

// Reading and setting up the TEST COPIES of the Google Sheets as the robot, for the tracker tests. Never the real sheets.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const MEN = '1i7IIYujLnyHKbLWm15AMHtVKcBU_Nxr-jB7g99gjhpc';
export const OWN = '1YY4Vygv6FenWtY7XHuym2Ylt5GFbcjRFjkAsthDehO0';   // the test copies
export const REAL_MEN = '1HYJzCBDzvgH_mFUvC0gUy7Mg1LGbmxHuJCA2QPGxSW0';   // the real men's sheet: only ever named in a link, which the test project turns into the copy
export const REAL_OWN = '1u3hVN38J3ShSPgYZqvwWn8bsW2Ia4L36aHnJxaWl7KQ';   // a link to the real one, which the test project turns into the copy
const robot = JSON.parse(readFileSync('.secrets/google-robot.json', 'utf8'));
let token;
export async function google(id, method, path, body) {
  if (!token) {
    const b = x => Buffer.from(JSON.stringify(x)).toString('base64url'), now = Math.floor(Date.now() / 1000);
    const jwt = b({ alg: 'RS256', typ: 'JWT' }) + '.' + b({ iss: robot.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
    const sig = createSign('RSA-SHA256').update(jwt).sign(robot.private_key, 'base64url');
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt + '.' + sig }) });
    token = (await r.json()).access_token;
  }
  for (let i = 0; ; i++) {   // Google allows the robot about 60 reads a minute, shared with the server functions: when it's busy (429), wait and try again
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    const j = await r.json();
    if (r.status === 429 && i < 5) { await new Promise(ok => setTimeout(ok, 2000 * 2 ** i)); continue; }
    if (!r.ok) throw new Error(JSON.stringify(j.error)); return j;
  }
}
// A cell's value and colour: 'G7' on a tab
export async function cell(id, tab, a1) {
  const g = await google(id, 'GET', `?ranges=${encodeURIComponent(`'${tab}'!${a1}`)}&fields=sheets.data.rowData.values(effectiveValue,effectiveFormat.backgroundColor)`);
  const v = g.sheets[0].data[0].rowData?.[0]?.values?.[0] ?? {};
  const e = v.effectiveValue ?? {}, c = v.effectiveFormat?.backgroundColor ?? {};
  return { value: e.numberValue ?? e.stringValue ?? '', colour: ['red', 'green', 'blue'].map(k => Math.round((c[k] ?? 0) * 100) / 100).join(',') };
}
export const WHITE = '1,1,1', GREEN = '0.85,0.92,0.82', ORANGE = '1,0.85,0.4';   // as the sheet keeps them (it stores colours a little less precisely)

// A copy of Sean's tab (sheet 127) called name, with weeks 6 to 9 only: his week 9 is Tuesday AM "Weights", Wednesday 20 and 21.
// Resolves to a function that removes it again.
export async function copyTab(name) {
  const { replies } = await google(MEN, 'POST', ':batchUpdate', { requests: [{ duplicateSheet: { sourceSheetId: 127, newSheetName: name, insertSheetIndex: 200 } }] });
  const sheetId = replies[0].duplicateSheet.properties.sheetId;
  await google(MEN, 'POST', ':batchUpdate', { requests: [{ updateCells: { range: { sheetId, startRowIndex: 7, endRowIndex: 60, startColumnIndex: 0, endColumnIndex: 20 }, fields: 'userEnteredValue' } }] });
  return () => google(MEN, 'POST', ':batchUpdate', { requests: [{ deleteSheet: { sheetId } }] });
}

// Google Sheets as the club's robot account: its key is the GOOGLE_ROBOT secret (the downloaded JSON), and the sheets
// are shared with its email as an editor. The access token lasts an hour, so it is kept between calls.
const robot = () => JSON.parse(Deno.env.get('GOOGLE_ROBOT') ?? '{}');
let token = '', until = 0;

const b64 = (b: ArrayBuffer | string) => btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function accessToken() {
  if (token && Date.now() < until) return token;
  const { client_email, private_key } = robot();
  if (!client_email) throw new Error('The spreadsheet robot is not set up yet.');
  const pem = private_key.replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({ iss: client_email, scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const jwt = body + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body)));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  if (!r.ok) throw new Error('Google would not let the robot in.');
  const j = await r.json(); token = j.access_token; until = Date.now() + (j.expires_in - 120) * 1000;
  return token;
}

// sheets(id, 'GET', '?ranges=...') and the like; throws with a plain reason. Google allows the robot about 60 reads a minute,
// so when it says it's busy (429) this waits and tries again a few times.
export async function sheets(id: string, method: string, path: string, body?: unknown) {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, { method,
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    console.error('sheets', r.status, j.error?.message);
    if (r.status === 429 && i < 4) { await new Promise(ok => setTimeout(ok, 2000 * 2 ** i)); continue; }
    if (r.status === 404 || r.status === 403) throw new Error("The robot can't open that spreadsheet. Share it with the robot as an editor.");
    if (r.status === 400 && /Unable to parse range/.test(j.error?.message ?? '')) throw new Error('There is no tab with that name in the spreadsheet.');
    throw new Error(r.status === 429 ? 'The spreadsheet is busy. Try again in a minute.' : "The spreadsheet didn't answer. Try again in a minute.");
  }
}

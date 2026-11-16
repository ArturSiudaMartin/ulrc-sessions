import { memoryStore } from './data.js';
import { supabaseStore } from './supabase.js';
import { start } from './ui.js';
import { MEMBERS, TIMETABLE_NOV_26, SAMPLE_SESSIONS, SAMPLE_PLANS, SAMPLE_VIEWS } from './fixtures.js';

// The app runs on the real database. In development, ?mock runs it on test data instead (signed in as Artur, with the
// November timetable), and ?mock&examples adds the tester's example sessions and plan.
const q = new URLSearchParams(location.search), mock = import.meta.env.DEV && q.has('mock'), examples = mock && q.has('examples');
const store = mock
  ? memoryStore({ me: 'artur', members: MEMBERS, timetables: [{ month: '2026-11', ...TIMETABLE_NOV_26 }], sessions: examples ? SAMPLE_SESSIONS() : [], plans: examples ? SAMPLE_PLANS() : [], views: SAMPLE_VIEWS })
  : supabaseStore(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const ui = start(store);
if (store.subscribe) store.subscribe(ui.live);

// A newer version of the site: the app reloads itself when it comes back into view, and every few minutes,
// unless someone is in the middle of something.
async function checkVersion() {
  if (document.hidden || ui.occupied()) return;
  const mine = document.querySelector('script[type=module][src*="/assets/"]')?.getAttribute('src');
  const page = await fetch(location.pathname, { cache: 'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
  if (mine && page.includes('/assets/') && !page.includes(mine)) location.reload();
}
if (import.meta.env.PROD) { document.addEventListener('visibilitychange', checkVersion); setInterval(checkVersion, 5 * 60e3); }
// Lets page tests set up a state directly, and look at the app as the member Sean and back as the admin Artur.
if (mock) window.ulrcDev = { db: store.db, store, refresh: ui.refresh, swap: () => { store.db.me = store.db.me === 'artur' ? 'sean' : 'artur'; return ui.refresh(); } };

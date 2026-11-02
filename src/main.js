import { memoryStore } from './data.js';
import { supabaseStore } from './supabase.js';
import { start } from './ui.js';
import { MEMBERS, TIMETABLE_NOV_26, SAMPLE_SESSIONS, SAMPLE_PLANS } from './fixtures.js';

// The app runs on the real database. In development, ?mock runs it on test data instead (signed in as Artur, with the
// November timetable), and ?mock&examples adds the tester's example sessions and plan.
const q = new URLSearchParams(location.search), mock = import.meta.env.DEV && q.has('mock'), examples = mock && q.has('examples');
const store = mock
  ? memoryStore({ me: 'artur', members: MEMBERS, timetables: [{ month: '2026-11', ...TIMETABLE_NOV_26 }], sessions: examples ? SAMPLE_SESSIONS() : [], plans: examples ? SAMPLE_PLANS() : [] })
  : supabaseStore(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const ui = start(store);
// Lets page tests set up a state directly, and look at the app as the member Sean and back as the admin Artur.
if (mock) window.ulrcDev = { db: store.db, refresh: ui.refresh, swap: () => { store.db.me = store.db.me === 'artur' ? 'sean' : 'artur'; return ui.refresh(); } };

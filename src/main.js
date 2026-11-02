import { memoryStore } from './data.js';
import { start } from './ui.js';
import { MEMBERS, TIMETABLE_NOV_26, SAMPLE_SESSIONS, SAMPLE_PLANS } from './fixtures.js';

// Until the real backend arrives, the app runs on test data: signed in as Artur, with the November timetable.
// In development, ?examples adds the tester's example sessions and plan.
const examples = import.meta.env.DEV && new URLSearchParams(location.search).has('examples');
const store = memoryStore({ me: 'artur', members: MEMBERS, timetable: TIMETABLE_NOV_26,
  sessions: examples ? SAMPLE_SESSIONS() : [], plans: examples ? SAMPLE_PLANS() : [] });
const ui = start(store);
if (import.meta.env.DEV) window.ulrcDev = { db: store.db, refresh: ui.refresh };   // lets page tests set up a state directly

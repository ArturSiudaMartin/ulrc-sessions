/* The data layer on the real database. Same actions as memoryStore, plus accounts.
   Every action resolves to null on success, or the reason it was refused. */
import { createClient } from '@supabase/supabase-js';

const DOMAIN = '@users.ulrc.invalid';   // logins need an email, so each account gets a made-up one from a hidden login key; real emails are kept apart
const NO_CONNECTION = 'No connection. Check your connection and try again.';
const WRONG = 'Wrong name or password.';
const newKey = () => 'u' + [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('');   // the hidden login key

// "Remember me" keeps the login on the device. Without it the login lives in this tab only and ends when the browser closes.
const TAB_ONLY = 'ulrc-tab-only';
const authStorage = {
  getItem: k => localStorage.getItem(k) ?? sessionStorage.getItem(k),
  setItem: (k, v) => { const tab = sessionStorage.getItem(TAB_ONLY) === '1'; (tab ? sessionStorage : localStorage).setItem(k, v); (tab ? localStorage : sessionStorage).removeItem(k); },
  removeItem: k => { localStorage.removeItem(k); sessionStorage.removeItem(k); }
};
const remember = on => on ? sessionStorage.removeItem(TAB_ONLY) : sessionStorage.setItem(TAB_ONLY, '1');

export function supabaseStore(url, key) {
  let recovering = /type=recovery/.test(location.hash);   // opened from a password reset link
  const sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage } });
  const ready = new Promise(ok => sb.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') recovering = true; ok(); }));
  const rpc = async (f, a) => { const { data, error } = await sb.rpc(f, a); return error ? NO_CONNECTION : data; };
  const fn = async (name, body) => { const { data, error } = await sb.functions.invoke(name, { body }); return error ? NO_CONNECTION : data; };
  const toSheet = async id => { const r = await fn('tracker', { session: id }); return typeof r === 'string' ? r : r.error; };
  const loginError = e => e.status === 429 ? 'Too many tries. Wait a few minutes and try again.'
    : /invalid login/i.test(e.message) ? WRONG : NO_CONNECTION;

  const toSession = s => {
    const o = { id: s.id, date: s.day, time: s.start_time, period: s.period, type: s.type,
      signups: [...s.signups].sort((a, b) => a.seq - b.seq).map(x => x.bike ? { member: x.member, bike: true } : { member: x.member }) };
    if (s.row_limit != null) o.limit = s.row_limit;
    if (s.blocks.length) o.blocks = s.blocks;
    if (s.plan_id) o.planId = s.plan_id;
    if (s.note) o.note = s.note;
    if (s.tt) o.tt = s.tt;
    return o;
  };

  return {
    async load() {   // null when signed out
      await ready;
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return null;
      const [me, members, sessions, plans, tts, entries] = await Promise.all([sb.rpc('my_account'), sb.from('profiles').select('id, name, first_name, last_name, removed_at'),
        sb.from('sessions').select('*, signups(member, bike, seq)'), sb.from('plans').select('*').order('seq'), sb.from('timetables').select('month, source, days').order('month'),
        sb.from('tracker_entries').select('session_id, kind, metres, seconds, removed, error')]);   // only your own
      const err = [me, members, sessions, plans, tts, entries].find(r => r.error);
      if (err) throw new Error(NO_CONNECTION);
      const m = me.data[0];
      if (!m) { await sb.auth.signOut(); return null; }   // the account was removed
      return {
        me: { id: m.id, name: m.name, first: m.first_name, last: m.last_name, admin: m.role === 'admin', adminRequested: m.admin_requested,
          mustChange: m.must_change_password || recovering, email: m.email || '', squad: m.squad || '', resultsTo: m.results_to || '' },
        members: members.data.map(p => ({ id: p.id, name: p.name, first: p.first_name, last: p.last_name, removed_at: p.removed_at })), sessions: sessions.data.map(toSession),
        plans: plans.data.map(p => ({ id: p.id, name: p.name, exercises: p.exercises, ...(p.deleted ? { deleted: true } : {}) })),
        timetables: tts.data.map(t => ({ month: t.month.slice(0, 7), source: t.source, days: t.days })),
        timetable: { days: Object.assign({}, ...tts.data.map(t => t.days)) },
        entries: Object.fromEntries(entries.data.map(e => [e.session_id, { kind: e.kind, metres: e.metres, seconds: e.seconds, removed: e.removed, error: e.error }]))
      };
    },
    join: (id, bike) => rpc('join_session', { p_session: id, p_bike: !!bike }),
    leave: id => rpc('leave_session', { p_session: id }),
    toggleBike: id => rpc('toggle_bike', { p_session: id }),
    removeSignup: (id, member) => rpc('admin_remove_signup', { p_session: id, p_member: member }),
    addSignup: (id, member, bike) => rpc('admin_add_signup', { p_session: id, p_member: member, p_bike: !!bike }),
    saveSession: (v, id) => rpc('save_session', { p_id: id || null, p: v }),
    deleteSession: id => rpc('delete_session', { p_id: id }),
    savePlans: list => rpc('save_plans', { p: list.map(({ value, id }) => id ? { ...value, id } : value) }),
    deletePlan: id => rpc('delete_plan', { p_id: id }),
    saveTimetable: (month, source, days) => rpc('save_timetable', { p_month: month + '-01', p_source: source, p_days: days }),
    deleteTimetable: month => rpc('delete_timetable', { p_month: month + '-01' }),
    // The tracker: the entry is saved, then the server function puts it in the spreadsheet (the reply is why not, if it couldn't)
    async saveEntry(id, kind, metres, seconds) { return await rpc('save_tracker_entry', { p_session: id, p_kind: kind, p_metres: metres, p_seconds: seconds }) || toSheet(id); },
    async removeEntry(id) { return await rpc('remove_tracker_entry', { p_session: id }) || toSheet(id); },
    retryEntry: id => toSheet(id),
    // km already in that session's cell of the sheet that this entry didn't put there (0 if none, or if the sheet can't be read now)
    async checkEntry(id) { const r = await fn('tracker', { session: id, check: true }); return typeof r === 'string' ? 0 : r.has || 0; },
    async view(which) {   // the Tracker tabs: the data, or why not. Only reads, so a failed ask (the free server now and then) is tried once more
      let r = await fn('rankings', { view: which }); if (r === NO_CONNECTION) r = await fn('rankings', { view: which });
      return typeof r === 'string' ? r : r.error || r[which]; },

    subscribe(onChange) {   // live updates: calls onChange soon after anyone changes sessions, sign-ups, plans or timetables
      let ch = null, wait;
      const ping = () => { clearTimeout(wait); wait = setTimeout(onChange, 300); };   // a burst of changes is one update
      const open = () => {
        if (ch) sb.removeChannel(ch);
        ch = sb.channel('club');
        for (const table of ['sessions', 'signups', 'plans', 'timetables']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, ping);
        ch.subscribe();
      };
      sb.auth.onAuthStateChange((event, session) => {   // only signed-in members may read the tables, so listen while signed in
        if (!session) { if (ch) sb.removeChannel(ch); ch = null; }
        else if (event !== 'TOKEN_REFRESHED' || !ch) setTimeout(open);
      });
    },

    // Accounts
    async signUp({ first, last, password, email, adminRequest, rememberMe = true }) {
      const bad = await rpc('check_signup', { p_first: first, p_last: last });
      if (bad) return bad;
      if (password.length < 8) return 'The password needs at least 8 characters.';
      remember(rememberMe);
      const { error } = await sb.auth.signUp({ email: newKey() + DOMAIN, password,
        options: { data: { first_name: first.trim(), last_name: last.trim(), contact_email: email.trim(), admin_request: !!adminRequest } } });
      return !error ? null : error.status === 429 ? loginError(error) : NO_CONNECTION;
    },
    async logIn(first, last, password, rememberMe = true) {
      const { data: key, error: e } = await sb.rpc('login_name', { p_first: first, p_last: last });
      if (e) return NO_CONNECTION;
      if (!key) return WRONG;
      remember(rememberMe);
      const { error } = await sb.auth.signInWithPassword({ email: key + DOMAIN, password });
      return error ? loginError(error) : null;
    },
    async logOut() { await sb.auth.signOut(); return null; },
    async changePassword(password) {
      if (password.length < 8) return 'The password needs at least 8 characters.';
      const { error } = await sb.auth.updateUser({ password });
      if (error) return /different/i.test(error.message) ? 'Choose a password you haven\'t used here before.' : NO_CONNECTION;
      recovering = false;
      return rpc('password_changed');
    },
    changeName: (first, last) => rpc('change_name', { p_first: first, p_last: last }),
    setEmail: email => rpc('set_my_email', { p_email: email }),
    async forgotPassword(first, last) { const r = await fn('forgot-password', { first, last, redirect: location.origin + location.pathname }); return r === NO_CONNECTION ? r : null; },
    async users() { const { data, error } = await sb.rpc('admin_users'); return error ? [] : data.filter(u => !u.removed_at); },
    setRole: (user, role) => rpc('set_role', { p_user: user, p_role: role }),
    decideRequest: (user, approve) => rpc('decide_admin_request', { p_user: user, p_approve: approve }),
    setSquad: (user, squad, resultsTo) => rpc('set_squad', { p_user: user, p_squad: squad, p_results_to: resultsTo }),
    async removeAccount(user) { const r = await fn('admin', { action: 'remove', user }); return typeof r === 'string' ? r : r.error; }
  };
}

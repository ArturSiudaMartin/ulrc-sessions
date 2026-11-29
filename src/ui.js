/* The screens. They read a snapshot from the store, render it, and send every change back through the store. */
import { limitOf, TYPES, today, fmt, dayName, stats, group, clash, parseDate, validate, blockLine, FIELDS, MAXLEN, setDistances,
  cleanBlocks, cleanExercises, setsReps, validatePlan, planOptions, parsePlans, ttFor, ttHas, ttFill, ttSummary, recommendPlan, wodItems, sameTime, shortName, trackable } from './logic.js';
import { KINDS, NAMES, km, parseTime, showTime, tabFor } from '../supabase/functions/_shared/tracker.js';
import { fileRows, pdfPages } from './reader.js';
import { readTimetable } from './timetable.js';

export function start(store) {
  let data = null;   // null until loaded, and while signed out
  let tab = 'upcoming', adminOn = false, editing = null, confirmDel = null, draft = null;   // editing is 'new', 'plan' or 'plans' (draft holds them) or a session id
  let view = 'login', page = 'main', ttab = 'erg', users = [], uedit = null, sedit = null, tedit = null, aedit = null, mopen = null, tpick = null, tconfirm = null;   // tconfirm: { id, kind, metres, seconds, has, from, kept } while asking whether to overwrite the sheet. tpick: the session whose one-tap distances show (Add to mileage tracker). mopen: the session whose Manage options show (admins). aedit: the session whose Add someone form is open (admins)   // tedit: the session whose tracker form is open. page: main, settings or tracker; ttab: the Tracker tab. uedit is { id } while removing someone, sedit their id while setting their squad
  const $ = id => document.getElementById(id), root = document.documentElement, me = () => data.me.id;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* Signed out: log in, create an account, forgotten password. Signed in after a reset: choose a new password. */
  const PRIVACY = `What ULRC stores: your first name and surname, your password (only in a scrambled form nobody can read back),
    the sessions you sign up to and, if you add one, your email address. Everyone in the club sees your name on the sessions you join.
    Your email is used only to send you a password reset link, and nobody else can see it, not even admins.
    The data is kept in the EU (Ireland) by Supabase, the service the app runs on. To have your account deleted, ask a club admin.
    Your name then comes off upcoming sessions but stays on past ones.`;
  const field = (id, label, extra = '') => `<label class="f">${label}<input id="${id}" ${extra}></label>`;
  const authErr = '<p class="err" id="a-err" role="alert" hidden></p>';
  const nameFields = (f = '', l = '', id = 'a') => `<div class="two">${field(id + '-first', 'First name', `value="${esc(f)}" maxlength="30" autocomplete="given-name"`)}
    ${field(id + '-last', 'Surname', `value="${esc(l)}" maxlength="29" autocomplete="family-name"`)}</div>`;
  const NO_EMAIL = '<p class="warn" id="no-email">Without an email, nobody can reset your password if you forget it, not even an admin. You would have to ask an admin to remove your account, then sign up again.</p>';
  const rememberBox = '<label class="chk"><input type="checkbox" id="a-remember" checked><span>Remember me on this device</span></label>';
  const authHtml = () => ({
    login: `<form class="form" data-kind="login" novalidate><p class="label">Log in</p>
      ${nameFields()}
      ${field('a-pass', 'Password', 'type="password" autocomplete="current-password"')}${rememberBox}${authErr}
      <div class="acts"><button class="pri" type="submit">Log in</button></div>
      <div class="acts"><button type="button" data-view="signup">Create an account</button><button type="button" data-view="forgot">Forgot password</button></div></form>`,
    signup: `<form class="form" data-kind="signup" novalidate><p class="label">Create an account</p>
      <p class="mine">You log in with your first name and surname. Session lists show your first name, and your surname too if someone else in the club has the same first name.</p>
      ${nameFields()}
      ${field('a-pass', 'Password, at least 8 characters', 'type="password" autocomplete="new-password"')}
      ${field('a-email', 'Email (optional), only for resetting your password', 'type="email" autocomplete="email" maxlength="254"')}${NO_EMAIL}
      <label class="chk"><input type="checkbox" id="a-admin"><span>I'd like to be an admin (only Captains should be admins)</span></label>${rememberBox}
      <p class="mine">${PRIVACY}</p>${authErr}
      <div class="acts"><button class="pri" type="submit">Create account</button><button type="button" data-view="login">I already have an account</button></div></form>`,
    forgot: `<form class="form" data-kind="forgot" novalidate><p class="label">Forgot password</p>
      ${nameFields()}${authErr}
      <p class="mine" id="a-done" role="status">If your account has an email address, we'll send it a link to choose a new password. No email on your account? Nobody else can reset your password, so ask an admin to remove your account, then sign up again.</p>
      <div class="acts"><button class="pri" type="submit">Send reset link</button><button type="button" data-view="login">Back to log in</button></div></form>`
  })[view];
  const newPassHtml = () => `<form class="form" data-kind="newpass" novalidate><p class="label">Choose a new password</p>
    <p class="mine">${data.me.mustChange ? 'Choose your own password to carry on. It needs at least 8 characters.' : ''}</p>
    ${field('a-pass', 'New password', 'type="password" autocomplete="new-password"')}
    ${field('a-pass2', 'New password again', 'type="password" autocomplete="new-password"')}${authErr}
    <div class="acts"><button class="pri" type="submit">Save password</button><button type="button" data-act="logout">Log out</button></div></form>`;

  /* The menu: your own account. */
  const box = h => `<div class="panel">${h}</div>`;   // each part of Settings is its own box
  const menuHtml = () => `${store.changeName ? box(accountHtml()) : ''}${data.me.admin ? `${box(`<p class="label">Weights plans</p>
    ${editing === 'plan' ? pform(draft) : editing === 'plans' ? mform(draft) : `<div class="acts">${btn('pnew', { id: '' }, 'Add plan', 'class="pri"')}</div>`}${plist()}`)}
    ${store.saveTimetable ? box(ttSection()) : ''}${store.users ? box(usersHtml()) : ''}` : ''}
    ${store.logOut ? '<div class="acts out"><button type="button" data-act="logout">Log out</button></div>' : ''}`;
  const accountHtml = () => `<p class="label">Your account</p>
    <form class="form" data-kind="name" novalidate>${nameFields(data.me.first, data.me.last, 'm')}
      <div class="acts"><button class="sm" type="submit">Save name</button></div></form>
    <form class="form" data-kind="pass" novalidate>${field('m-pass', 'New password, at least 8 characters', 'type="password" autocomplete="new-password"')}
      <div class="acts"><button class="sm" type="submit">Save password</button></div></form>
    <form class="form" data-kind="email" novalidate>${field('m-email', 'Email (optional), only for resetting your password', `type="email" value="${esc(data.me.email)}" maxlength="254" autocomplete="email"`)}${data.me.email ? '' : NO_EMAIL}
      <div class="acts"><button class="sm" type="submit">Save email</button></div></form>
    <p class="ok" id="m-msg" role="status" hidden></p>`;

  /* Admins: everyone's account. */
  const usersHtml = () => {
    const req = users.filter(u => u.admin_requested);
    const row = u => `<li><div><b>${esc(u.name)}</b><span>${u.role === 'admin' ? 'admin' : 'member'}${u.squad ? ` · ${SQUADS[u.squad]}` : ''}</span></div>
      ${sedit === u.id ? squadForm(u) : `<span class="acts uacts${uedit && uedit.id === u.id ? ' conf' : ''}">${btn('squad', u, 'Squad', 'class="sm"')}${btn(u.role === 'admin' ? 'mkmember' : 'mkadmin', u, u.role === 'admin' ? 'Make member' : 'Make admin', 'class="sm"')}${
        u.id === me() ? '' : uedit && uedit.id === u.id ? btn('uremoveyes', u, 'Confirm remove', 'class="sm pri"') + btn('ucancel', u, 'Cancel', 'class="sm"') : btn('uremove', u, 'Remove', 'class="sm"')}</span>`}</li>`;   // nobody can set someone else's password
    return `<p class="label">Users</p>${req.length ? `<p class="mine">Admin requests</p><ul class="adm ul">${req.map(u => `<li><div><b>${esc(u.name)}</b></div>
      <span class="acts">${btn('approve', u, 'Approve', 'class="sm pri"')}${btn('decline', u, 'Decline', 'class="sm"')}</span></li>`).join('')}</ul>` : ''}
      <p class="err" id="u-msg" role="alert" hidden></p><ul class="adm ul">${users.map(row).join('')}</ul>`;
  };
  const SQUADS = { men: 'Men', women: 'Women' };
  const squadForm = u => `<form class="form sq" data-kind="squad" data-id="${u.id}" novalidate>
    <label class="f">Squad<select id="s-squad">${opt('', 'No squad', u.squad || '')}${Object.keys(SQUADS).map(k => opt(k, SQUADS[k], u.squad || '')).join('')}</select></label>
    <div class="acts"><button class="sm pri" type="submit">Save squad</button>${btn('scancel', u, 'Cancel', 'class="sm"')}</div></form>`;
  async function loadUsers() { users = store.users ? await store.users() : []; }

  /* Admins: the monthly training timetables. A PDF is read, checked and corrected day by day, then saved. */
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthName = ym => `${MONTH[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
  let ttDraft = null;   // { month: 'YYYY-MM', source, days } while a timetable is being checked
  const ttEntry = e => { const b = (e.blocks || [])[0] || {}; return `<div class="blk tte">
    <div class="t-sum"><div><b>${esc(e.label || TYPES[e.type])}</b><span>${esc(ttSummary(e))}</span></div>
      <span class="acts">${btn('ttedit', { id: '' }, e.open ? 'Done' : 'Change', 'class="sm"')}${btn('ttrm', { id: '' }, 'Remove', 'class="sm"')}</span></div>
    <div class="t-fields"${e.open ? '' : ' hidden'}>
    <div class="two"><label class="f">Type<select class="t-type">${Object.keys(TYPES).map(k => opt(k, TYPES[k], e.type)).join('')}</select></label>
      <label class="f">Name<input class="t-label" value="${esc(e.label || '')}" maxlength="40" autocomplete="off"></label></div>
    <div class="bg t-erg"${e.type === 'erg' ? '' : ' hidden'}>${FIELDS.filter(k => k !== 'notes').map(k => `<label class="f">${{ n: 'No. of pieces', piece: 'Piece', rest: 'Rest', rate: 'Rate' }[k]}<input class="t-${k}" value="${esc(b[k] || '')}" maxlength="${MAXLEN[k]}" autocomplete="off"></label>`).join('')}</div>
    <label class="f t-erg"${e.type === 'erg' ? '' : ' hidden'}>Piece notes<input class="t-notes" value="${esc(b.notes || '')}" maxlength="300" autocomplete="off"></label>
    <label class="f t-wt"${e.type === 'weights' ? '' : ' hidden'}>Weights plan name<input class="t-plan" value="${esc(e.plan || '')}" maxlength="60" autocomplete="off"></label>
    <label class="f">Note<input class="t-note" value="${esc(e.note || '')}" maxlength="300" autocomplete="off"></label></div></div>`; };
  const ttForm = d => `<form class="form" data-kind="tt" novalidate><p class="label">${esc(monthName(d.month))}, from ${esc(d.source)}</p>
    <p class="mine">Check each day and correct anything, then save. The PDF has no times: you add those when you make a session.${
      data.timetables.some(t => t.month === d.month) ? ` Saving replaces the ${esc(monthName(d.month))} timetable already saved.` : ''}</p>
    ${Object.keys(d.days).sort().map(iso => `<fieldset class="pgrp" data-day="${iso}"><legend class="label">${dayName(iso)} ${fmt(iso)}</legend>
      <div class="blist">${d.days[iso].map(ttEntry).join('') || '<p class="mine">Off</p>'}</div>
      ${btn('ttadd', { id: iso }, 'Add a session', 'class="sm"')}</fieldset>`).join('')}
    <p class="err" id="t-err" role="alert" hidden></p>
    <div class="acts"><button class="pri" type="submit">Save timetable</button>${btn('ttcancel', { id: '' }, 'Cancel')}</div></form>`;
  const ttSection = () => { const y = +today().slice(0, 4), m = +today().slice(5, 7);
    return `<p class="label">Timetables</p>${ttDraft ? ttForm(ttDraft) : `<div class="tt">
      <div class="two"><label class="f">Month<select id="t-mon">${MONTH.map((n, i) => opt(String(i + 1), n, String(m))).join('')}</select></label>
        <label class="f">Year<input id="t-year" value="${y}" inputmode="numeric" maxlength="4" autocomplete="off"></label></div>
      <label class="f">Timetable PDF for that month<input type="file" id="t-file" accept=".pdf,application/pdf"></label>
      <p id="t-msg" role="status">Pick the month and year first. Each day's sessions are read from the PDF, and you check them before saving.</p></div>`}
    ${data.timetables.length ? `<ul class="adm">${data.timetables.map(t => `<li><span>${esc(monthName(t.month))}</span><span class="acts">${btn('ttcheck', { id: t.month }, 'Check again', 'class="sm"')}${
      confirmDel === 't' + t.month ? btn('ttdelyes', { id: t.month }, 'Confirm delete', 'class="sm pri"') + btn('delno', { id: '' }, 'Cancel', 'class="sm"') : btn('ttdel', { id: t.month }, 'Delete', 'class="sm"')}</span></li>`).join('')}</ul>` : ''}`; };
  function readTtForm(f) {   // the checked timetable as typed, day by day
    const days = {};
    f.querySelectorAll('fieldset[data-day]').forEach(fs => { days[fs.dataset.day] = [...fs.querySelectorAll('.tte')].map(el => {
      const v = c => el.querySelector('.t-' + c).value.trim(), type = v('type'), e = { type, label: v('label') };
      if (type === 'erg') { const b = cleanBlocks([Object.fromEntries(FIELDS.map(k => [k, v(k)]))]); if (b.length) e.blocks = b; }
      if (type === 'weights' && v('plan')) e.plan = v('plan');
      if (v('note')) e.note = v('note');
      if (!el.querySelector('.t-fields').hidden) e.open = true;   // stays open when the list is redrawn; never saved
      return e;
    }); });
    return days;
  }
  async function readTimetableFile(input) {
    const file = input.files[0], msg = $('t-msg'); if (!file) return;
    const y = +$('t-year').value, m = +$('t-mon').value, want = `${y}-${String(m).padStart(2, '0')}`;
    if (!/^\d{4}$/.test($('t-year').value.trim())) { msg.textContent = 'Enter the year, for example 2026.'; input.value = ''; return; }
    if (file.size > 10e6) { msg.textContent = 'That file is over 10 MB. Pick a smaller one.'; input.value = ''; return; }
    msg.textContent = `Reading ${file.name}...`;
    try {
      const r = readTimetable(await pdfPages(file), y);
      if (!r.month) msg.textContent = `No timetable was found in ${file.name}. Use the club's monthly timetable PDF, with real text (not a scan or photo).`;
      else if (r.month !== want) msg.textContent = `${file.name} looks like the timetable for ${monthName(r.month)}, not ${monthName(want)}. Pick the right month above, or the right file.`;
      else { ttDraft = { month: want, source: file.name, days: r.days }; return render(); }
    } catch (err) {
      msg.textContent = err.message === 'load' ? 'The file reader could not load. Check your connection and try again.' : `Could not read ${file.name}. Use the club's timetable PDF.`;
    }
    input.value = '';
  }
  /* The men's squad: erg rankings and the mileage tracker, from the squad's Google Sheets. */
  const tracks = () => !!data && !data.me.mustChange && data.me.squad === 'men';   // everyone in the men's squad
  // Each tab is read from the sheets when it is first opened on a visit to the page (Refresh reads it again).
  // views: { erg, miles } the data, a reason it couldn't be read, or 'loading'. ergOpen: the session whose table shows; week, month: the ones picked.
  let views = {}, ergOpen = null, ergMonth = '', week = 0, month = 0;   // ergMonth: 'YYYY-MM' picked (the newest when empty)
  async function loadView(which) {
    views[which] = 'loading';
    const r = await store.view(which);
    views[which] = r; if (page === 'tracker') render();
  }
  const youIn = names => tabFor(names, data.me.name, data.me.first, data.me.resultsTo);   // your own row stands out: your nickname, full name or first name, as the sheet has it
  const table = (head, rows) => `<div class="tbl"><table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const row = (cells, name, colour, you) => `<tr${name === you ? ' class="you"' : ''}${colour ? ` style="background:${colour};color:#0b0f0c"` : ''}>${cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`;
  const ergHtml = all => { if (!all.length) return '<p class="mine">No erg sessions with your name in the spreadsheet yet.</p>';
    const months = [...new Set(all.map(s => s.date.slice(0, 7)))], pick = months.includes(ergMonth) ? ergMonth : months[0];   // newest first, like the sessions
    return `<select id="t-erg-month" aria-label="Month">${months.map(m => opt(m, monthName(m), pick)).join('')}</select>` + all.filter(s => s.date.startsWith(pick)).map(s => `<div class="erg">
      <button type="button" data-erg="${esc(s.title)}" aria-expanded="${ergOpen === s.title}"><b>${esc(s.title)}</b> <span>${dayName(s.date)} ${fmt(s.date)}</span></button>${ergOpen !== s.title ? '' : `
      <p class="mine">${esc(s.workout)}</p>${table(s.columns, s.rows.map(r => row(r.cells, r.cells[1], r.colour, youIn(s.rows.map(x => x.cells[1])))))}${s.key.length ? `<p class="key">${s.key.map(k =>
        `<span${k.colour ? ` style="background:${k.colour};color:#0b0f0c"` : ''}>${esc(k.text)}</span>`).join('')}</p>` : ''}`}</div>`).join(''); };
  // Your piece attendance, at the top of Erg rankings: the last 3 weeks, as in the ERG sheet's Attendance tab (and the whole season under it)
  const attHtml = () => { const a = views.attendance; if (a === undefined) loadView('attendance');
    if (a === undefined || a === 'loading') return '<div class="att3"><p class="mine">Loading your attendance...</p></div>';
    if (typeof a === 'string') return '';   // the rankings below say why the sheet couldn't be read
    const you = youIn(a.map(x => x.name)), r = a.find(x => x.name === you);
    if (!r) return `<div class="att3"><p class="mine">You're not on the Attendance page of the erg spreadsheet yet.</p></div>`;
    const of = a.filter(x => /\d/.test(x.pct3)).length, none = !/\d/.test(r.pct3);
    return `<div class="att3" id="t-att"><p class="label">Your pieces, last 3 weeks</p>${none ? '<p class="mine">No pieces in the last 3 weeks.</p>'
      : `<p class="big"><b>${esc(r.pct3)}</b> <span>${esc(r.pieces3)} pieces</span></p>${r.rank3 ? `<p class="mine">Rank ${esc(r.rank3)} of ${of} in the squad</p>` : ''}`}
      <p class="mine">Whole season: ${esc(r.pct)} (${esc(r.pieces)})</p></div>`; };
  const milesHtml = m => { const w = m.weeks[week] ?? m.weeks[0], mo = m.months[month] ?? m.months[0];
    return `<h3>Weekly mileage</h3>${!w ? '<p class="mine">No weeks with mileage yet.</p>' : `
      <select id="t-week" aria-label="Week">${m.weeks.map((x, i) => `<option value="${i}"${x === w ? ' selected' : ''}>Week ${esc(x.week)}, from ${esc(x.date)} (${esc(x.month)})</option>`).join('')}</select>
      <p class="mine">Squad average: ${w.avg} km</p>${table(['', 'Name', 'km'], w.people.map((p, i) => row([i + 1, p.name, p.km], p.name, null, youIn(w.people.map(x => x.name)))))}`}
      <h3>Monthly rankings</h3>${!mo ? '<p class="mine">No months with mileage yet.</p>' : `
      <select id="t-month" aria-label="Month">${m.months.map((x, i) => `<option value="${i}"${x === mo ? ' selected' : ''}>${esc(x.month)}</option>`).join('')}</select>
      ${table(['Rank', 'Name', 'km'], mo.people.map(p => row([p.rank, p.name, p.km], p.name, null, youIn(mo.people.map(x => x.name)))))}`}
      <p class="mine" id="up-to">Your mileage goes to: ${ownSheet() ? 'your own spreadsheet' : "your tab in the squad's spreadsheet, the one named after you"}.</p>`; };
  // the Spreadsheet button, on the Mileage tracker tab: straight to your own tab in the squad's sheet (or your own sheet), in a new tab
  const SHEETS_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#0f9d58" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path fill="#87ceac" d="M14 2v6h6z"/><path fill="#fff" d="M7 11h10v7H7zm1.5 1.5v1.25h3v-1.25zm4.5 0v1.25h2.5v-1.25zm-4.5 2.75v1.25h3v-1.25zm4.5 0v1.25h2.5v-1.25z"/></svg>';
  const sheetLink = () => { const s = views.sheet; if (s === undefined) loadView('sheet');
    return s && s.url ? `<a class="sheet" id="t-sheet" href="${esc(s.url)}" target="_blank" rel="noopener">${SHEETS_ICON}<span>Spreadsheet</span></a>` : ''; };
  const trackerHtml = () => { const v = views[ttab];
    if (v === undefined) loadView(ttab);
    return `${ttab === 'miles' ? sheetLink() : ''}<div class="tabs" role="group" aria-label="Tracker view">
      <button type="button" data-ttab="erg" aria-pressed="${ttab === 'erg'}">Erg rankings</button>
      <button type="button" data-ttab="miles" aria-pressed="${ttab === 'miles'}">Mileage tracker</button></div>
    <div class="panel" id="tview">${v === undefined || v === 'loading' ? '<p class="mine">Loading from the spreadsheet...</p>'
      : typeof v === 'string' ? `<p class="err">${esc(v)}</p>` : ttab === 'erg' ? attHtml() + ergHtml(v) : milesHtml(v)}
      <div class="acts"><button type="button" class="sm" data-act="trefresh">Refresh</button></div></div>`; };
  // Beside an erg or run session you're signed up to (past or to come): what you did, for the squad's mileage spreadsheet
  const ownSheet = () => /docs\.google\.com\/spreadsheets\/d\//.test(data.me.resultsTo);   // their own sheet takes the time too
  // With no time typed, their own sheet gets 4 minutes per km, on the km the sheet counts (bike as half, so 44k on the bike is 88 minutes like 22k on the erg)
  const PACE = 240, timeFor = (kind, metres) => ownSheet() ? Math.round(km(metres, kind) * PACE) : null;
  const trackForm = (s, e) => `<form class="form trk" data-kind="track" data-id="${s.id}" novalidate>
    <div class="two"><label class="f">Distance (km)<input id="k-m" inputmode="decimal" value="${e ? e.metres / 1000 : ''}" autocomplete="off"></label>
    <label class="f">On<select id="k-kind">${KINDS[s.type].map(k => opt(k, NAMES[k], e ? e.kind : s.type)).join('')}</select></label></div>
    ${ownSheet() ? `<label class="f">Time (optional, like 24:30)<input id="k-time" value="${e && e.seconds ? showTime(e.seconds) : ''}" autocomplete="off"></label>
      <p class="mine">Left empty, the time is 4 minutes per km.</p>` : ''}
    <p class="mine">It goes into the squad's mileage spreadsheet, which the squad can see. Bike counts as half.</p>
    <p class="err" id="k-err" hidden></p>
    <div class="acts"><button class="sm pri" type="submit">Save</button>${e ? btn('tremove', s, 'Remove from tracker', 'class="sm"') : ''}${btn('tcancel', s, 'Cancel', 'class="sm"')}</div></form>`;
  const trackHtml = s => {
    if (!tracks() || !trackable(s, me())) return '';
    const e = data.entries && data.entries[s.id], retry = btn('tretry', s, 'Try again', 'class="sm"');
    if (tconfirm && tconfirm.id === s.id) return `<div class="trk" id="t-over"><p><b>This session has ${tconfirm.has}km in it. Overwrite it?</b></p>
      <div class="acts">${btn('tover', s, 'Overwrite', 'class="sm pri"')}${btn('tcancel', s, 'Cancel', 'class="sm"')}</div></div>`;
    if (tedit === s.id) return trackForm(s, e && !e.removed ? e : null);
    if (tpick === s.id) return `<div class="trk"><p class="mine">How far did you go?</p><div class="acts quick">${setDistances(s).map(d =>   // the session's set distance in one tap, or Custom for the form
      `<button type="button" class="sm pri" data-act="tquick" data-id="${s.id}" data-kind="${d.kind}" data-km="${d.km}">${d.km}k${d.kind === s.type ? '' : ' ' + NAMES[d.kind].toLowerCase()}</button>`).join('')}${
      btn('tcustom', s, 'Custom', 'class="sm"')}${btn('tcancel', s, 'Cancel', 'class="sm"')}</div><p class="err" id="k-err" role="alert" hidden></p></div>`;
    if (e && e.removed) return e.error ? `<div class="trk"><p class="err">Taken off the tracker, but still in the spreadsheet: ${esc(e.error)}</p><div class="acts">${retry}</div></div>` : '';
    if (!e) return `<div class="acts addtrk">${btn('tadd', s, 'Add to mileage tracker', 'class="sm"')}</div>`;
    return `<div class="trk"><p>In the tracker: <b>${km(e.metres, e.kind)} km</b> ${NAMES[e.kind].toLowerCase()}</p>
      ${e.error ? `<p class="err">Not in the spreadsheet yet: ${esc(e.error)}</p>` : ''}<div class="acts">${e.error ? retry : ''}${btn('tedit', s, 'Edit', 'class="sm"')}</div></div>`;
  };
  const nameOf = id => shortName(data.members, id);
  const openAtt = new Set();   // sessions whose attending list is open, kept open when the list redraws
  const btn = (act, s, text, extra = '') => `<button type="button" ${extra} data-act="${act}" data-id="${s.id}">${text}</button>`;
  const opt = (val, label, cur) => `<option value="${val}"${val === cur ? ' selected' : ''}>${label}</option>`;
  const blocksHtml = bl => bl && bl.length ? `<div class="blocks">${bl.map(b => `<div class="bl">${blockLine(b) ? `<b>${esc(blockLine(b))}</b>` : ''}${b.notes ? `<span>${esc(b.notes)}</span>` : ''}</div>`).join('')}</div>` : '';
  const blockForm = (b = {}) => `<div class="blk"><div class="bg">
    <label class="f">No. of pieces<input class="b-n" value="${esc(b.n || '')}" maxlength="${MAXLEN.n}" placeholder="3 or 6" autocomplete="off"></label>
    <label class="f">Piece<input class="b-piece" value="${esc(b.piece || '')}" maxlength="${MAXLEN.piece}" placeholder="500m or 10 mins" autocomplete="off"></label>
    <label class="f">Rest<input class="b-rest" value="${esc(b.rest || '')}" maxlength="${MAXLEN.rest}" placeholder="2 mins" autocomplete="off"></label>
    <label class="f">Rate<input class="b-rate" value="${esc(b.rate || '')}" maxlength="${MAXLEN.rate}" placeholder="22, 28 or RP" autocomplete="off"></label></div>
    <label class="f">Notes<input class="b-notes" value="${esc(b.notes || '')}" maxlength="${MAXLEN.notes}" autocomplete="off"></label>
    <button class="sm" type="button" data-act="rmblock">Remove</button></div>`;
  const readBlocks = f => [...f.querySelectorAll('.blk')].map(el => Object.fromEntries(FIELDS.map(k => [k, el.querySelector('.b-' + k).value])));
  const exForm = (x = {}) => `<div class="blk"><div class="xg">
    <label class="f">Exercise<input class="x-name" value="${esc(x.name || '')}" maxlength="60" autocomplete="off"></label>
    <label class="f">Sets<input class="x-sets" value="${esc(x.sets || '')}" maxlength="10" autocomplete="off"></label>
    <label class="f">Reps<input class="x-reps" value="${esc(x.reps || '')}" maxlength="20" autocomplete="off"></label></div>
    <label class="f">Notes (optional)<input class="x-notes" value="${esc(x.notes || '')}" maxlength="150" autocomplete="off"></label>
    <button class="sm" type="button" data-act="rmblock">Remove</button></div>`;
  const readEx = f => [...f.querySelectorAll('.blk')].map(el => ({ name: el.querySelector('.x-name').value, sets: el.querySelector('.x-sets').value, reps: el.querySelector('.x-reps').value, notes: el.querySelector('.x-notes').value }));
  const pform = p => `<form class="form" data-kind="plan" data-id="${p.id || ''}">
    <label class="f">Plan name<input id="f-pname" value="${esc(p.name || '')}" maxlength="60" autocomplete="off"></label>
    <div class="tt"><label class="f">Fill from a file (PDF, Excel or CSV)<input type="file" id="f-pfile" accept=".pdf,.xlsx,.xls,.csv,application/pdf"></label>
      <p id="f-pmsg" role="status">Each day in the file, such as Tuesday or Thursday, becomes its own plan. Exercise names, sets, reps and coach's notes are read. You can check and change them before saving.</p></div>
    <div class="blocks-ed"><p class="label">Exercises</p><div class="blist">${(p.exercises || []).map(exForm).join('')}</div>${btn('addex', { id: '' }, 'Add exercise', 'class="sm"')}</div>
    <p class="err" id="f-err" hidden></p>
    <div class="acts"><button class="pri" type="submit">Save plan</button>${btn('cancel', { id: '' }, 'Cancel')}</div></form>`;
  const taken = name => data.plans.some(p => !p.deleted && p.name.trim().toLowerCase() === name.trim().toLowerCase());
  const mform = d => `<form class="form" data-kind="plans"><p class="label">Plans from ${esc(d.file)}</p>
    <p class="mine">Found ${d.plans.length} plans. Check each one, then save them all.</p>
    ${d.plans.map((p, i) => `<fieldset class="pgrp"><legend class="label">Plan ${i + 1}</legend>
      <label class="f">Plan name<input class="p-name" value="${esc(p.name)}" maxlength="60" autocomplete="off"></label>
      ${taken(p.name) ? `<p class="mine">A plan called ${esc(p.name)} already exists. Saving adds a second one, so you may want to rename this.</p>` : ''}
      <div class="blocks-ed"><div class="blist">${p.exercises.map(exForm).join('')}</div>${btn('addex', { id: '' }, 'Add exercise', 'class="sm"')}</div>
      ${btn('rmplan', { id: '' }, 'Leave this plan out', 'class="sm"')}</fieldset>`).join('')}
    <p class="err" id="f-err" hidden></p>
    <div class="acts"><button class="pri" type="submit">Save these plans</button>${btn('cancel', { id: '' }, 'Cancel')}</div></form>`;
  const plist = () => { const l = data.plans.filter(p => !p.deleted); return !l.length ? '' : `<ul class="adm">${l.map(p => `<li><span>${esc(p.name)}</span><span class="acts">${btn('pedit', p, 'Edit', 'class="sm"')}${confirmDel === 'p' + p.id ? btn('pdelyes', p, 'Confirm delete', 'class="sm pri"') + btn('delno', { id: '' }, 'Cancel', 'class="sm"') : btn('pdel', p, 'Delete', 'class="sm"')}</span></li>`).join('')}</ul>`; };
  const planHtml = (id, shown) => { const p = data.plans.find(x => x.id === id); return !p ? '' : `<div class="plan">${p.name === shown ? '' : `<span class="lbl">${esc(p.name)}</span>`}<ul class="ex">${p.exercises.map(x => `<li><span>${esc(x.name)}${x.notes ? `<i>${esc(x.notes)}</i>` : ''}</span><b>${esc(setsReps(x))}</b></li>`).join('')}</ul></div>`; };
  const ttHtml = iso => {
    const tt = data.timetable;
    if (!iso) return '<p>Enter a date to see the timetable for that day.</p>';
    if (!ttHas(tt, iso)) return `<p>The timetable has nothing for ${fmt(iso)}. Add your own session above.</p>`;
    const l = ttFor(tt, iso);
    if (!l.length) return `<p>${dayName(iso)} ${fmt(iso)} is Off in the timetable. You can still add your own session above.</p>`;
    const added = e => data.sessions.filter(s => s.tt === e.key).map(s => s.time).sort();   // it can be added again at another time
    return `<p>From the timetable for ${dayName(iso)} ${fmt(iso)}. Pick one, then add the start time. Or fill in your own above.</p><ul>${l.map(e => `<li><div><b>${esc(e.label)}</b><span>${esc(ttSummary(e))}</span>${
      added(e).length ? `<em>Added at ${added(e).join(', ')}</em>` : ''}</div><button class="sm" type="button" data-act="usett" data-id="${e.key}">Use this</button></li>`).join('')}</ul>`;
  };
  const planSelect = (iso, sel, keep) => { const r = recommendPlan(data.plans, iso);   // the day's plan is marked, and picked on a new session
    return `<option value="">No plan</option>${planOptions(data.plans, keep).map(p => opt(p.id, esc(p.name) + (p.deleted ? ' (deleted)' : '') + (r && r.id === p.id ? ' (recommended)' : ''), sel)).join('')}`; };
  function refreshPlan(iso) {   // a new date updates the mark; on a new session the pick follows it unless the admin chose another plan
    const s = $('f-plan'); if (!s) return; const auto = !s.dataset.picked, cur = s.value;
    s.innerHTML = planSelect(iso, auto ? (recommendPlan(data.plans, iso) || {}).id || '' : cur, cur);
  }
  const form = (v, id) => `<form class="form" data-id="${id || ''}" novalidate>
    <div class="two"><label class="f">Date<input id="f-date" type="date" lang="en-IE" value="${v.date}"></label>
    <label class="f">Start time (24-hour)<input id="f-time" placeholder="HH:MM" value="${v.time}" inputmode="numeric" autocomplete="off"></label></div>
    <div class="two"><label class="f">Type<select id="f-type">${Object.keys(TYPES).map(k => opt(k, TYPES[k], v.type)).join('')}</select></label>
    <div class="f" id="f-limit-wrap"${v.type === 'run' ? ' hidden' : ''}><span id="f-limit-lbl">Limit</span>
      <div class="lim" id="f-limit-show"><b id="f-limit-text">${v.limit}</b>${btn('chlimit', { id: '' }, 'Change', 'class="sm"')}</div>
      <input id="f-limit" type="number" min="1" value="${v.limit}" aria-labelledby="f-limit-lbl" hidden></div></div>
    <label class="f" id="f-plan-wrap"${v.type === 'weights' ? '' : ' hidden'}>Plan<select id="f-plan">${planSelect(v.date, id ? v.planId || '' : (recommendPlan(data.plans, v.date) || {}).id || '', v.planId)}</select></label>
    <div class="blocks-ed" id="f-pieces"${v.type === 'erg' ? '' : ' hidden'}><p class="label">Pieces (all optional)</p><div class="blist">${(v.blocks || []).map(blockForm).join('')}</div>${btn('addblock', { id: '' }, 'Add pieces', 'class="sm"')}</div>
    <label class="f">Note (optional)<textarea id="f-note" rows="2" maxlength="300">${esc(v.note || '')}</textarea></label>
    ${id ? '' : `<div class="tt" id="f-tt">${ttHtml(parseDate(v.date))}</div><input type="hidden" id="f-ttkey" value="">`}
    <p class="err" id="f-err" hidden></p>
    <div class="acts"><button class="pri" type="submit">Save</button>${btn('cancel', { id: '' }, 'Cancel')}</div></form>`;
  const panel = () => editing === 'new' ? form({ date: today(), time: '', type: 'erg', limit: limitOf('erg') })   // the button goes while its form is open
    : `<div class="acts">${btn('new', { id: '' }, 'Add session', 'class="pri"')}</div>`;
  const acts = s => {
    const mine = s.signups.find(x => x.member === me()), st = stats(s);
    if (mine) return `<div class="acts main">${btn('leave', s, 'Leave')}${s.type === 'erg' ? btn('bike', s, mine.bike ? 'Switch to rowing' : 'Switch to bike', (mine.bike ? st.full : st.bikeFull) ? 'disabled' : '') : ''}</div>`;
    if (clash(data.sessions, s, me())) return `<p class="note">You can only be in one ${s.period} session at a time.</p>`;
    return `<div class="acts main">${btn('join', s, 'Join', 'class="pri"' + (st.full ? ' disabled' : ''))}${s.type === 'erg' ? btn('joinbike', s, st.bikeFull ? 'Bikes full' : 'Join on bike', st.bikeFull ? 'disabled' : '') : ''}</div>`;
  };
  const who = x => { const t = esc(nameOf(x.member)) + (x.bike ? ' (bike)' : ''); return x.member === me() ? `<b>${t}</b>` : t; };
  const names = s => !s.signups.length ? '<p class="names">No one signed up yet</p>'
    : `<details class="names att" data-id="${s.id}"${openAtt.has(s.id) ? ' open' : ''}><summary><span class="sh">Show attending</span><span class="hd">Hide attending</span></summary>${!adminOn ? `<p>${s.signups.map(who).join(', ')}</p>`
      : `<ul class="adm">${s.signups.map(x => `<li><span>${who(x)}</span><button class="sm" type="button" data-act="adminremove" data-id="${s.id}" data-m="${x.member}">Remove</button></li>`).join('')}</ul>`}</details>`;
  // Admins: add someone to a session (anyone with an account who isn't on it yet)
  const addForm = s => { const on = new Set(s.signups.map(x => x.member));
    const people = data.members.filter(m => !m.removed_at && !on.has(m.id)).sort((a, b) => a.name.localeCompare(b.name));
    return `<form class="form addp" data-kind="addsomeone" data-id="${s.id}" novalidate>
      <label class="f">Add someone<select id="as-m"><option value="">Choose a person</option>${people.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label>
      ${s.type === 'erg' ? '<label class="chk"><input type="checkbox" id="as-bike"><span>On bike</span></label>' : ''}
      <p class="err" id="as-err" role="alert" hidden></p>
      <div class="acts"><button class="sm pri" type="submit">Add</button>${btn('acancel', s, 'Cancel', 'class="sm"')}</div></form>`; };
  // Admins: one Manage button on each session opens Add someone, Edit session and Delete session
  const tools = s => aedit === s.id ? addForm(s) : mopen !== s.id ? `<div class="acts end">${btn('manage', s, 'Manage', 'class="sm quiet"')}</div>`
    : `<div class="mng">${confirmDel === s.id ? btn('delyes', s, 'Confirm delete', 'class="sm pri"') + btn('delno', s, 'Cancel', 'class="sm"')
      : btn('aopen', s, 'Add someone', 'class="sm"') + btn('edit', s, 'Edit session', 'class="sm"') + btn('del', s, 'Delete session', 'class="sm"') + btn('mclose', s, 'Close', 'class="sm quiet"')}</div>`;
  const card = (s, canAct) => { const st = stats(s); return `<li class="sess">
    <div class="head"><div class="when"><span class="time">${s.time}</span><span class="per">${s.period === 'morning' ? 'Morning' : 'Evening'}</span></div>
      <div class="row"><h4>${TYPES[s.type]}</h4>${st.full ? '<span class="full">Session full</span>' : ''}${st.bikeFull ? '<span class="full">Bikes full</span>' : ''}</div></div>
    <div class="what">${s.note ? `<p class="detail">${esc(s.note)}</p>` : ''}${blocksHtml(s.blocks)}${s.type === 'weights' ? planHtml(s.planId) : ''}
      <p class="count">${st.text}</p>
      ${names(s)}
      ${editing === s.id ? form({ date: s.date, time: s.time, type: s.type, limit: s.limit ?? limitOf(s.type), blocks: s.blocks, planId: s.planId, note: s.note }, s.id)
        : (canAct ? acts(s) : '') + trackHtml(s) + (adminOn ? tools(s) : '')}</div></li>`; };
  const wodHtml = day => { const l = wodItems(data.sessions, data.timetable, data.plans, day);
    return l.length ? l.map(w => `<div class="wk"><span class="lbl">${esc(w.label)}</span>${blocksHtml(w.blocks)}${w.planId ? planHtml(w.planId, w.label) : ''}${
      w.note ? `<p class="wnote">${esc(w.note)}</p>` : ''}</div>`).join('') : '<p class="none">No workout today</p>'; };
  const render = () => {
    const out = !data, must = !out && data.me.mustChange;
    const up = tracks(); if (!up && page === 'tracker') page = 'main';
    // Three pages: the sessions (Menu), Tracker and Settings, with a button for each in the header.
    $('wholine').hidden = out; $('auth').hidden = !out && !must; $('nav').hidden = out || must;
    for (const [id, p] of [['homebtn', 'main'], ['trackbtn', 'tracker'], ['menubtn', 'settings']]) {   // always the three pages (Tracker only for those who have it); the one you're on is green and can't be tapped
      const b = $(id); b.hidden = out || must || (p === 'tracker' && !up); b.disabled = page === p;
      if (page === p) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    $('main').hidden = out || must || page !== 'main'; $('menu').hidden = out || must || page !== 'settings'; $('tracker').hidden = page !== 'tracker';
    if (out || must) { $('auth').innerHTML = must ? newPassHtml() : authHtml(); return; }
    if (page === 'settings') $('menu').innerHTML = menuHtml();
    if (page === 'tracker') $('tracker').innerHTML = trackerHtml();
    const day = today(), groups = group(data.sessions, day)[tab];
    $('who').textContent = data.me.name + (data.me.admin ? ' (admin)' : '');
    adminOn = !!data.me.admin;   // admins always see the admin controls
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
    $('admin').hidden = !adminOn; $('admin').className = editing === 'new' ? 'panel' : ''; $('admin').innerHTML = adminOn ? panel() : '';
    $('wod').innerHTML = wodHtml(day);
    if (!data.sessions.length) { $('list').innerHTML = '<p class="empty">No sessions yet.</p>'; return; }
    const n = data.sessions.filter(s => s.date >= day && s.signups.some(x => x.member === me())).length;
    const mine = tab === 'upcoming' ? `<p class="mine">${n ? `You are signed up to ${n} upcoming session${n > 1 ? 's' : ''}.` : 'You are not signed up to any upcoming sessions.'}</p>` : '';
    $('list').innerHTML = mine + (groups.length ? groups.map(g => `<section><h3>${g.date === day ? 'Today, ' : ''}${dayName(g.date)} ${fmt(g.date)}</h3><ul>${g.items.map(s => card(s, tab === 'upcoming')).join('')}</ul></section>`).join('')
      : `<p class="empty">No ${tab === 'history' ? 'past' : 'upcoming'} sessions.</p>`);
  };
  // Saves an entry and puts it in the sheet. If that session's cell in the sheet already has km in it, it asks first (sure: the answer was Overwrite).
  // Refused: back to the buttons (from 'pick') or the form as it was typed (from 'form', with kept), with why.
  async function track(id, kind, metres, seconds, from, kept, sure = false) {
    if (!sure && store.checkEntry) { const has = await store.checkEntry(id); if (has > 0) { tconfirm = { id, kind, metres, seconds, has, from, kept }; tpick = tedit = null; return render(); } }
    const err = await store.saveEntry(id, kind, metres, seconds);
    tconfirm = tpick = tedit = null; await refresh();
    if (!err || (data.entries[id] && data.entries[id].error === err)) return;   // saved (if only the sheet failed, the card says why and offers Try again)
    if (from === 'pick') tpick = id; else tedit = id;
    render(); if (from === 'form') { $('k-m').value = kept.metres; $('k-kind').value = kept.kind; if ($('k-time')) $('k-time').value = kept.time; }
    show('k-err', err);
  }
  const say = t => { $('msg').textContent = t || ''; $('msg').hidden = !t; };
  let stale = false;   // something changed while the page couldn't be redrawn; it is, as soon as it can be
  let loads = 0;   // reloads can overlap; only the newest one draws, so a slow older answer never puts old data back
  const opened = () => JSON.stringify([view, page, editing, confirmDel, uedit, sedit, tedit, tpick, !!tconfirm, aedit, !!ttDraft]);   // what's open on the page
  async function refresh() {
    const n = ++loads, was = opened(); let d = data;
    try { d = await store.load(); } catch (e) { say(e.message); }
    if (n !== loads) return;
    data = d; if (data && data.me.admin && page === 'settings') await loadUsers();   // the list of accounts is only read for Settings, not on every live update
    if (n !== loads) return;
    if (opened() !== was) { stale = true; return; }   // a form was opened or closed while it loaded: redrawing would wipe it, so it shows once you're done
    render();
  }
  async function send(p) { say(await p); await refresh(); }   // a refused change shows why, then the fresh list
  const show = (id, t) => { const p = $(id); if (p) { p.textContent = t || ''; p.hidden = !t; } };
  async function busy(form, work) {   // one tap at a time while the server answers
    const b = form.querySelector('[type=submit]'); b.disabled = true;
    try { return await work(); } finally { b.disabled = false; }
  }
  const accountForms = {
    login: () => store.logIn($('a-first').value, $('a-last').value, $('a-pass').value, $('a-remember').checked),
    signup: () => store.signUp({ first: $('a-first').value, last: $('a-last').value, password: $('a-pass').value, email: $('a-email').value, adminRequest: $('a-admin').checked, rememberMe: $('a-remember').checked }),
    newpass: () => $('a-pass').value !== $('a-pass2').value ? 'The two passwords are different.' : store.changePassword($('a-pass').value)
  };

  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const SUN = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  const label = () => { const t = isDark() ? 'Light mode' : 'Dark mode'; $('theme').innerHTML = isDark() ? SUN : MOON; $('theme').setAttribute('aria-label', t); $('theme').title = t; };   // the sun switches to light, the moon to dark
  $('theme').onclick = () => { root.dataset.theme = isDark() ? 'light' : 'dark'; label(); };
  const go = to => { page = to; if (editing === 'plan' || editing === 'plans') editing = null; ttDraft = null; sedit = null; uedit = null; tedit = null; tpick = null; tconfirm = null; aedit = null; mopen = null; views = {}; render(); scrollTo(0, 0); 
    if (to === 'settings' && data.me.admin) loadUsers().then(() => { if (page === 'settings' && !document.activeElement.matches('input, select, textarea')) render(); }); };   // never redrawn under someone typing
  $('homebtn').onclick = () => go('main');
  $('menubtn').onclick = () => go('settings');
  $('trackbtn').onclick = () => go('tracker');
  const app = $('app');
  app.addEventListener('click', async e => {
    // an attending list is opened or closed by its tap, noted at once: the browser says so only later, and a live update redrawing in between would undo it
    const sum = e.target.closest('details.att > summary');
    if (sum) { const d = sum.parentElement; d.open ? openAtt.delete(d.dataset.id) : openAtt.add(d.dataset.id); return; }
    if (e.target.dataset.tab) { tab = e.target.dataset.tab; return render(); }
    if (e.target.dataset.ttab) { ttab = e.target.dataset.ttab; return render(); }
    const erg = e.target.closest('[data-erg]'); if (erg) { ergOpen = ergOpen === erg.dataset.erg ? null : erg.dataset.erg; return render(); }
    if (e.target.dataset.view) { view = e.target.dataset.view; return render(); }
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const { act, id, m } = b.dataset;
    if (act === 'logout') { await store.logOut(); data = null; page = 'main'; view = 'login'; return refresh(); }
    const account = { approve: () => store.decideRequest(id, true), decline: () => store.decideRequest(id, false),
      mkadmin: () => store.setRole(id, 'admin'), mkmember: () => store.setRole(id, 'member'), uremoveyes: () => store.removeAccount(id) }[act];
    if (account) { b.disabled = true; const err = await account(); uedit = null; await refresh(); return show('u-msg', err); }
    if (act === 'uremove') { uedit = { id }; return render(); }
    if (act === 'ucancel') { uedit = null; return render(); }
    if (act === 'squad') { sedit = id; uedit = null; return render(); }
    if (act === 'scancel') { sedit = null; return render(); }
    if (act === 'tedit') { tedit = id; render(); return $('k-m').focus(); }
    if (act === 'tadd' || act === 'tcustom') { const pick = act === 'tadd' && setDistances(data.sessions.find(s => s.id === id)).length;   // set distances first, if the session has any
      tpick = pick ? id : null; tedit = pick ? null : id; render(); return pick ? app.querySelector(`[data-act=tquick][data-id="${id}"]`).focus() : $('k-m').focus(); }   // the redraw replaced the tapped button
    if (act === 'tquick') { b.disabled = true; const metres = Math.round(Number(b.dataset.km) * 1000); return track(id, b.dataset.kind, metres, timeFor(b.dataset.kind, metres), 'pick'); }
    if (act === 'tover') { b.disabled = true; const c = tconfirm; return track(c.id, c.kind, c.metres, c.seconds, c.from, c.kept, true); }
    if (act === 'tcancel') { tedit = null; tpick = null; tconfirm = null; return render(); }
    if (act === 'manage' || act === 'mclose') { mopen = act === 'manage' ? id : null; confirmDel = null; return render(); }
    if (act === 'aopen') { aedit = id; mopen = null; render(); return $('as-m').focus(); }
    if (act === 'acancel') { aedit = null; return render(); }
    if (act === 'trefresh') { views[ttab] = undefined; if (ttab === 'erg') views.attendance = undefined; return render(); }
    if (act === 'tremove' || act === 'tretry') { b.disabled = true; tedit = null; return send(act === 'tremove' ? store.removeEntry(id) : store.retryEntry(id)); }
    if (act === 'ttcheck') { ttDraft = structuredClone(data.timetables.find(t => t.month === id)); confirmDel = null; return render(); }
    if (act === 'ttadd') { ttDraft.days = readTtForm(b.closest('form')); ttDraft.days[id].push({ type: 'erg', label: 'Ergo', open: true }); return render(); }
    if (act === 'ttrm') { b.closest('.tte').remove(); return; }
    if (act === 'ttedit') { const el = b.closest('.tte').querySelector('.t-fields'); el.hidden = !el.hidden; b.textContent = el.hidden ? 'Change' : 'Done'; return; }
    if (act === 'ttcancel') { ttDraft = null; return render(); }
    if (act === 'ttdel') { confirmDel = 't' + id; return render(); }
    if (act === 'ttdelyes') { confirmDel = null; return send(store.deleteTimetable(id)); }
    if (act === 'addblock') { const l = b.closest('form').querySelector('.blist'); l.insertAdjacentHTML('beforeend', blockForm()); l.lastElementChild.querySelector('input').focus(); return; }
    if (act === 'usett') {   // fills the form from the timetable; everything stays editable
      const [date] = id.split('#'), e = ttFor(data.timetable, date).find(x => x.key === id), v = ttFill(e, data.plans);
      $('f-type').value = v.type; showFor(v.type);
      b.closest('form').querySelector('#f-pieces .blist').innerHTML = v.blocks.map(blockForm).join('');
      $('f-plan').value = v.planId; delete $('f-plan').dataset.picked; $('f-note').value = v.note; $('f-ttkey').value = v.tt;
      $('f-tt').innerHTML = ttHtml(date);
      $('f-tt').querySelector(`[data-id="${id}"]`).closest('li').querySelector('b').textContent = e.label + ' (picked)';
      $('f-time').focus(); return;
    }
    if (act === 'chlimit') { $('f-limit-show').hidden = true; $('f-limit').hidden = false; $('f-limit').focus(); $('f-limit').select(); return; }
    if (act === 'rmplan') { b.closest('.pgrp').remove(); if (!$('app').querySelector('.pgrp')) { editing = null; render(); } return; }
    if (act === 'addex') { const l = (b.closest('.pgrp') || b.closest('form')).querySelector('.blist'); l.insertAdjacentHTML('beforeend', exForm()); l.lastElementChild.querySelector('input').focus(); return; }
    if (act === 'rmblock') { b.closest('.blk').remove(); return; }   // typed values in the form stay as they are
    const change = { join: () => store.join(id, false), joinbike: () => store.join(id, true), leave: () => store.leave(id), bike: () => store.toggleBike(id),
      adminremove: () => store.removeSignup(id, m), pdelyes: () => { confirmDel = null; return store.deletePlan(id); },
      delyes: () => { confirmDel = null; if (editing === id) editing = null; return store.deleteSession(id); } }[act];
    if (change) return send(change());
    ({ pnew: () => { editing = 'plan'; draft = { exercises: [{}] }; }, pedit: () => { editing = 'plan'; draft = data.plans.find(p => p.id === id); confirmDel = null; },
       pdel: () => { confirmDel = 'p' + id; }, new: () => { editing = 'new'; }, edit: () => { editing = id; confirmDel = null; mopen = null; }, cancel: () => { editing = null; },
       del: () => { confirmDel = id; }, delno: () => { confirmDel = null; } })[act]();
    render();
  });
  app.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, kind = f.dataset.kind, plan = kind === 'plan', fail = t => { const p = $('f-err'); p.textContent = t; p.hidden = false; };
    if (accountForms[kind]) {
      show('a-err', '');   // an old message goes while the new try is sent
      const err = await busy(f, accountForms[kind]);
      if (err) return show('a-err', err);
      return refresh();
    }
    if (kind === 'forgot') {
      const err = await busy(f, () => store.forgotPassword($('a-first').value, $('a-last').value));
      show('a-err', err); if (!err) $('a-done').textContent = 'Thanks. If that account has an email address, a reset link is on its way. It works for one hour.';
      return;
    }
    if (kind === 'name' || kind === 'pass' || kind === 'email') {   // the menu
      const err = await busy(f, () => kind === 'name' ? store.changeName($('m-first').value, $('m-last').value) : kind === 'pass' ? store.changePassword($('m-pass').value) : store.setEmail($('m-email').value));
      const text = err || { name: 'Name saved.', pass: 'Password saved.', email: $('m-email').value.trim() ? 'Email saved.' : 'Email removed.' }[kind];
      if (!err) await refresh();   // redraws the menu, so the message comes after
      $('m-msg').className = err ? 'err' : 'ok'; show('m-msg', text);
      return;
    }
    if (kind === 'addsomeone') {   // an admin adds someone; refused: the form stays, with why
      const who = $('as-m').value; if (!who) return show('as-err', 'Choose who to add.');
      const err = await busy(f, () => store.addSignup(f.dataset.id, who, $('as-bike') && $('as-bike').checked));
      if (err) return show('as-err', err);
      aedit = null; return refresh();
    }
    if (kind === 'track') {   // saved, then put in the spreadsheet; if only the spreadsheet failed, the card says why and offers Try again
      // the distance in km, like 10 or 2.5 (a comma works as the point too); kept in metres
      const id = f.dataset.id, kmTyped = $('k-m').value.trim().replace(/\s/g, '').replace(',', '.'), seconds = $('k-time') ? parseTime($('k-time').value) : null;
      if (!/^\d+(\.\d{1,3})?$/.test(kmTyped)) return show('k-err', 'Enter the distance in km, such as 10 or 2.5.');
      const mt = String(Math.round(Number(kmTyped) * 1000)), time = seconds ?? timeFor($('k-kind').value, Number(mt));
      if (Number.isNaN(seconds)) return show('k-err', 'Enter the time like 24:30, or 1:05:30 for over an hour.');
      const kept = { metres: $('k-m').value, kind: $('k-kind').value, time: $('k-time') && $('k-time').value };
      return busy(f, () => track(id, kept.kind, Number(mt), time, 'form', kept));
    }
    if (kind === 'squad') {
      const err = await busy(f, () => store.setSquad(f.dataset.id, $('s-squad').value, users.find(u => u.id === f.dataset.id)?.results_to || ''));
      if (!err) { sedit = null; await refresh(); }
      return show('u-msg', err);
    }
    if (kind === 'tt') {
      const days = readTtForm(f); Object.values(days).flat().forEach(e => delete e.open);
      const bad = Object.keys(days).find(d => days[d].some(e => !e.label));
      if (bad) return show('t-err', `Check ${fmt(bad)}: each session needs a name, such as Ergo or GYM 1.`);
      const err = await busy(f, () => store.saveTimetable(ttDraft.month, ttDraft.source, days));
      if (err) return show('t-err', err);
      const saved = monthName(ttDraft.month); ttDraft = null; await refresh();
      return show('t-msg', `Saved the ${saved} timetable. It now shows in Add session for those dates.`);
    }
    if (f.dataset.kind === 'plans') {   // several plans from one file are checked and then saved together
      const gs = [...f.querySelectorAll('.pgrp')], rs = gs.map(g => validatePlan({ name: g.querySelector('.p-name').value, exercises: readEx(g) }));
      const bad = rs.findIndex(r => r.error);
      if (bad >= 0) return fail(`${gs[bad].querySelector('.p-name').value.trim() || gs[bad].querySelector('legend').textContent}: ${rs[bad].error}`);
      editing = null; return send(store.savePlans(rs.map(r => ({ value: r.value }))));
    }
    const r = plan ? validatePlan({ name: $('f-pname').value, exercises: readEx(f) })
      : validate({ date: $('f-date').value, time: $('f-time').value, type: $('f-type').value, limit: $('f-limit').value, plan: $('f-plan').value, note: $('f-note').value, tt: $('f-ttkey') ? $('f-ttkey').value : '', blocks: readBlocks(f) });
    if (r.error) return fail(r.error);
    const dup = !plan && sameTime(data.sessions, r.value, f.dataset.id || null); if (dup) return fail(dup);
    editing = null;
    send(plan ? store.savePlans([{ value: r.value, id: f.dataset.id || null }]) : store.saveSession(r.value, f.dataset.id || null));
  });
  function showFor(t) {
    if (!$('f-limit-show').hidden && !$('f-type').closest('form').dataset.id) { $('f-limit').value = limitOf(t); $('f-limit-text').textContent = limitOf(t); }   // a new session's limit follows the type until changed
    $('f-limit-wrap').hidden = t === 'run'; $('f-pieces').hidden = t !== 'erg'; $('f-plan-wrap').hidden = t !== 'weights'; }   // limit for erg and weights, pieces for erg, plan for weights
  app.addEventListener('change', e => {
    if (e.target.id === 'f-type') showFor(e.target.value); if (e.target.id === 'f-pfile') readPlanFile(e.target); if (e.target.id === 't-file') readTimetableFile(e.target);
    if (e.target.classList.contains('t-type')) {   // pieces for erg, a plan for weights
      const el = e.target.closest('.tte'); el.querySelectorAll('.t-erg').forEach(x => { x.hidden = e.target.value !== 'erg'; }); el.querySelector('.t-wt').hidden = e.target.value !== 'weights';
    }
    if (e.target.id === 't-erg-month') { ergMonth = e.target.value; ergOpen = null; render(); } if (e.target.id === 't-week') { week = +e.target.value; render(); } if (e.target.id === 't-month') { month = +e.target.value; render(); }
    if (e.target.id === 'f-plan') e.target.dataset.picked = '1';   // the admin chose, so a date change won't override it
  });
  async function readPlanFile(input) {
    const file = input.files[0], form = input.closest('form'), msg = $('f-pmsg'); if (!file) return;
    if (file.size > 10e6) { msg.textContent = 'That file is over 10 MB. Pick a smaller one.'; input.value = ''; return; }
    msg.textContent = `Reading ${file.name}...`;
    try {
      const plans = parsePlans(await fileRows(file)), base = file.name.replace(/\.[^.]+$/, '').slice(0, 56);
      const kept = cleanExercises(readEx(form)), typed = $('f-pname').value.trim();   // what was already typed stays, blank rows go
      if (!plans.length) msg.textContent = `No exercises with sets and reps were found in ${file.name}. Add them by hand below.`;
      else if (plans.length === 1) {
        const ex = plans[0].exercises;
        form.querySelector('.blist').innerHTML = [...kept, ...ex].map(exForm).join('');
        if (!typed) $('f-pname').value = plans[0].name || base;
        msg.textContent = `Found ${ex.length} exercise${ex.length > 1 ? 's' : ''} in ${file.name}. Check them below, then save.`;
      } else if (!form.dataset.id) {   // a new plan: show each plan found to check, then save them together
        const list = plans.map((p, i) => ({ name: p.name || `${base} ${i + 1}`, exercises: p.exercises }));
        if (typed || kept.length) list.unshift({ name: typed, exercises: kept });
        editing = 'plans'; draft = { file: file.name, plans: list }; return render();
      } else msg.textContent = `${file.name} has ${plans.length} plans in it. To make several plans, use Add plan instead of Edit.`;
    } catch (err) {
      msg.textContent = err.message === 'load' ? 'The file reader could not load. Check your connection and try again.'
        : `Could not read ${file.name}. Use a PDF with real text (not a scan or photo), an Excel file or a CSV file.`;
    }
    input.value = '';   // so the same file can be picked again
  }
  app.addEventListener('input', e => {   // a new date shows that day's timetable and forgets any earlier pick
    if (e.target.id === 'f-date') {
      const iso = parseDate(e.target.value);
      if ($('f-tt')) { $('f-tt').innerHTML = ttHtml(iso); $('f-ttkey').value = ''; refreshPlan(iso); }
      else { const s = $('f-plan'), cur = s.value; s.innerHTML = planSelect(iso, cur, cur); }   // editing: only the mark moves
    }
  });
  /* Live updates: other people's changes redraw the page, but never while someone is typing, choosing a password,
     or has a form, a confirm button or Settings open. Those wait, and show as soon as the person is done. */
  const occupied = () => !data || data.me.mustChange || page !== 'main' || !!editing || !!confirmDel || !!uedit || !!sedit || !!tedit || !!tpick || !!tconfirm || !!aedit
    || (app.contains(document.activeElement) && document.activeElement.matches('input, select, textarea'));
  async function live() { if (occupied()) { stale = true; return; } stale = false; await refresh(); }
  setInterval(() => { if (stale && !occupied()) live(); }, 2000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) live(); });   // back from another app or a locked phone
  label(); refresh();
  return { refresh, live, occupied };
}

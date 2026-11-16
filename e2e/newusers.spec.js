// New accounts in the real app against the Supabase TEST project: a member and an admin who just signed up see the same
// page and the same sessions as an account that was already there, and can join. Also "Remember me". Everything made here is removed at the end.
import { test, expect } from '@playwright/test';
import { server, run, ok, keeper, member, track, tidy, day, addr } from '../db/helpers.js';
import { press, logIn } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.afterAll(tidy);
const btn = (page, t) => page.getByRole('button', { name: t, exact: true });

async function signUp(page, who, admin = false) {
  await page.goto('/'); await btn(page, 'Create an account').click();
  await page.fill('#a-first', who.first); await page.fill('#a-last', who.last); await page.fill('#a-pass', 'a-good-password');
  if (admin) await page.check('#a-admin');
  await press(page, 'Create account'); await expect(page.locator('#who')).toHaveText(`${who.first} ${who.last}`);
  const [p] = await ok(server.from('profiles').select('id').eq('first_name', who.first).eq('last_name', who.last)); track(p.id); return p.id;
}
// What a card says, without its buttons. Other test runs' sessions come and go, so they're left out.
const cards = (page, mine) => page.locator('#list section').evaluateAll((secs, mine) => secs.flatMap(sec => [...sec.querySelectorAll('.sess')].map(c => {
  const x = c.cloneNode(true); x.querySelectorAll('button, .acts, .note').forEach(b => b.remove());
  x.querySelectorAll('.names ul').forEach(u => u.replaceWith([...u.querySelectorAll('li')].map(l => l.textContent.trim()).join(', ')));   // admins see a list
  return sec.querySelector('h3').textContent + ' | ' + x.textContent.replace(/\s+/g, ' ').trim();
})).filter(t => !/ test \S+ /.test(t) || t.includes(mine)), mine);

test('new members and admins see the same page and sessions as everyone else, and can join', async ({ browser }, info) => {
  const t = info.project.name[0], note = `test ${run} ${t} new users`;
  await keeper();
  const A = await member(t + 'old', true);   // an admin who was already there
  expect(await A.rpc('save_session', { p_id: null, p: { date: day(7), time: t === 'a' ? '07:00' : '07:01', type: 'erg', note } })).toBe(null);   // each phone at its own time
  const upcoming = (await ok(server.from('sessions').select('note').gte('day', day(0)))).filter(s => !/^test /.test(s.note || '') || s.note === note);

  const page = async () => (await browser.newContext()).newPage();
  const [old, mem, adm] = await Promise.all([page(), page(), page()]);
  await logIn(old, A, A.password); await expect(old.locator('#who')).toHaveText(`Test ${run} ${t}old (admin)`);
  // the member's first name is theirs alone; someone else has the admin's first name, so the admin's surname shows too
  const memWho = { first: `M${run}${t}`, last: 'Newmember' }, admWho = { first: `D${run}${t}`, last: 'Newadmin' };
  const { user: twin } = await ok(server.auth.admin.createUser({ email: addr(`t${run}${t}twin`), password: crypto.randomUUID(), email_confirm: true, user_metadata: { first_name: admWho.first, last_name: 'Twin' } }));
  track(twin.id);
  const memName = memWho.first, admName = `${admWho.first} ${admWho.last}`;   // as session lists show them
  await signUp(mem, memWho);
  const admId = await signUp(adm, admWho, true);
  await expect(adm.locator('#admin')).toBeHidden();                                    // a member until an admin approves
  expect(await A.rpc('decide_admin_request', { p_user: admId, p_approve: true })).toBe(null);
  await adm.reload(); await expect(adm.locator('#who')).toHaveText(admName + ' (admin)');
  await expect(mem.locator('#who')).toHaveText(`${memWho.first} ${memWho.last}`);   // your own full name at the top

  // the same page: workout of the day, tabs, list; admin controls for admins only
  for (const p of [old, mem, adm]) {
    for (const id of ['#wod', '#list']) await expect(p.locator(id)).toBeVisible();
    await expect(btn(p, 'Settings')).toBeVisible(); await expect(p.locator('[data-tab]')).toHaveCount(2);
    await expect(p.locator('.sess', { hasText: note })).toHaveCount(1);
  }
  for (const p of [old, adm]) { await expect(p.locator('#admin')).toBeVisible(); await expect(btn(p, 'Add session')).toBeVisible(); }
  await expect(mem.locator('#admin')).toBeHidden(); await expect(btn(mem, 'Edit session')).toHaveCount(0); await expect(btn(mem, 'Delete session')).toHaveCount(0);
  await expect(btn(adm, 'Edit session')).toHaveCount(await adm.locator('.sess').count());
  expect(await mem.locator('#wod').textContent()).toBe(await old.locator('#wod').textContent());

  // the same sessions, with the same counts and names, as in the database
  const seen = await cards(old, note);
  expect(seen).toHaveLength(upcoming.length);
  expect(await cards(mem, note)).toEqual(seen); expect(await cards(adm, note)).toEqual(seen);

  // both can join; everyone sees them
  const card = p => p.locator('.sess', { hasText: note });
  await card(mem).getByRole('button', { name: 'Join', exact: true }).click(); await expect(card(mem)).toContainText(memName);
  await card(adm).getByRole('button', { name: 'Join on bike', exact: true }).click(); await expect(card(adm)).toContainText(admName + ' (bike)');
  await expect(card(adm)).toContainText('1 of 20, plus 1 of 4 on bike');
  for (const p of [old, mem, adm]) {
    await p.reload(); const att = card(p).locator('.names');
    await expect(att.locator('summary')).toHaveText('Show attending', { useInnerText: true }); await expect(att.locator('p, ul')).toBeHidden();   // closed until opened
    await att.locator('summary').click(); await expect(att.locator('summary')).toHaveText('Hide attending', { useInnerText: true });
    await expect(att).toContainText(memName); await expect(att).not.toContainText(memWho.last);   // first name only
    await expect(att).toContainText(admName + ' (bike)');                              // first name and surname: there are two of that first name
  }
  await expect(card(mem).locator('.names p')).toHaveText(`${memName}, ${admName} (bike)`);   // in the order they joined
  await expect(card(mem).locator('.names b')).toHaveText(memName);                     // your own name in bold
  await card(mem).locator('.names summary').click(); await expect(card(mem).locator('.names p')).toBeHidden();   // and closes again
  await expect(mem.locator('#list .mine')).toContainText('You are signed up to');
  await card(mem).getByRole('button', { name: 'Leave', exact: true }).click(); await expect(card(mem)).not.toContainText(memName);
  const [s] = await ok(server.from('sessions').select('signups(member)').eq('note', note));
  expect(s.signups.map(x => x.member)).toEqual([admId]);
});

test('remember me keeps the login after the browser closes; without it the login ends', async ({ browser, page }, info) => {
  const p = await member(info.project.name[0] + 'rem');
  await page.goto('/'); await expect(page.locator('#a-remember')).toBeChecked();
  await btn(page, 'Create an account').click(); await expect(page.locator('#a-remember')).toBeChecked();
  const reopen = async () => { const n = await (await browser.newContext({ storageState: await page.context().storageState() })).newPage(); await n.goto('/'); return n; };

  await logIn(page, p, p.password); await expect(page.locator('#main')).toBeVisible();
  await expect((await reopen()).locator('#main')).toBeVisible();                       // still logged in after closing the browser

  await btn(page, 'Settings').click(); await btn(page, 'Log out').click(); await expect(page.locator('form[data-kind=login]')).toBeVisible();   // logged out before reloading
  await logIn(page, p, p.password, false); await expect(page.locator('#main')).toBeVisible();
  await page.reload(); await expect(page.locator('#main')).toBeVisible();              // still logged in in the same tab
  const n = await reopen();
  await expect(n.locator('form[data-kind=login]')).toBeVisible(); await expect(n.locator('#main')).toBeHidden();   // closing the browser logs out

  await btn(page, 'Settings').click(); await btn(page, 'Log out').click(); await expect(page.locator('form[data-kind=login]')).toBeVisible();   // and ticking it again remembers again
  await logIn(page, p, p.password); await expect((await reopen()).locator('#main')).toBeVisible();
});

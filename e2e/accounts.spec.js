// Accounts in the real app against the Supabase TEST project: sign up, stay logged in, log out, the menu,
// admin requests and roles, removing accounts, and password resets by email link only. Everything made here is removed at the end.
import { test, expect } from '@playwright/test';
import { server, run, ok, keeper, member, track, tidy } from '../db/helpers.js';
import { press, logIn } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.afterAll(tidy);
const btn = (page, t) => page.getByRole('button', { name: t, exact: true });
const idOf = async who => { const [p] = await ok(server.from('profiles').select('id').eq('first_name', who.first).eq('last_name', who.last)); track(p.id); return p.id; };
const FN = { timeout: 20000 };   // the server functions (remove account, reset link) can take several seconds to wake up
const fillName = async (page, who) => { await page.fill('#a-first', who.first); await page.fill('#a-last', who.last); };

test('sign up with first name and surname, stay logged in, log out, log in again', async ({ page }, info) => {
  const tag = info.project.name[0], me = { first: 'E2E', last: `${run} ${tag} Signup` }, name = `${me.first} ${me.last}`;
  await page.goto('/');
  await expect(page.locator('form[data-kind=login]')).toBeVisible(); await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('#a-user')).toHaveCount(0);                                 // no usernames
  await btn(page, 'Create an account').click();
  await expect(page.locator('#auth')).toContainText('nobody else can see it, not even admins');   // the privacy note
  await expect(page.locator('#no-email')).toContainText('Without an email, nobody can reset your password if you forget it');   // the warning next to the email box
  await page.fill('#a-pass', 'a-good-password'); await press(page, 'Create account'); await expect(page.locator('#a-err')).toHaveText('Enter your first name, up to 30 characters.');
  await page.fill('#a-first', me.first); await press(page, 'Create account'); await expect(page.locator('#a-err')).toHaveText('Enter your surname, up to 29 characters.');
  await page.fill('#a-last', me.last); await page.fill('#a-pass', 'short');
  await press(page, 'Create account'); await expect(page.locator('#a-err')).toHaveText('The password needs at least 8 characters.');
  await page.fill('#a-pass', 'a-good-password'); await page.fill('#a-email', 'su@example.com'); await page.check('#a-admin');
  await press(page, 'Create account');
  await expect(page.locator('#who')).toHaveText(name);                                  // a member, not an admin, until approved
  await expect(page.locator('#admin')).toBeHidden();
  const id = await idOf(me);
  expect((await ok(server.from('profiles').select('name, role, admin_requested').eq('id', id)))[0]).toEqual({ name, role: 'member', admin_requested: true });
  await page.reload(); await expect(page.locator('#who')).toHaveText(name);              // stays logged in
  await btn(page, 'Settings').click(); await btn(page, 'Log out').click();
  await expect(page.locator('form[data-kind=login]')).toBeVisible();
  await page.reload(); await expect(page.locator('form[data-kind=login]')).toBeVisible();   // stays logged out
  await logIn(page, me, 'wrong-password'); await expect(page.locator('#a-err')).toHaveText('Wrong name or password.');
  await logIn(page, { first: 'Nobody', last: me.last }, 'a-good-password'); await expect(page.locator('#a-err')).toHaveText('Wrong name or password.');
  await logIn(page, { first: ' e2e ', last: me.last.toUpperCase() }, 'a-good-password'); await expect(page.locator('#who')).toHaveText(name);   // capitals and spaces don't matter
  // the same first name and surname can't be used twice; the same first name with another surname can
  await btn(page, 'Settings').click(); await btn(page, 'Log out').click(); await btn(page, 'Create an account').click();
  await fillName(page, { first: 'e2e', last: me.last.toLowerCase() }); await page.fill('#a-pass', 'a-good-password');
  await press(page, 'Create account');
  await expect(page.locator('#a-err')).toHaveText('Someone in the club already has that name. Add a middle initial to your first name, for example Sean P.');
  const twin = { first: 'E2E', last: `${run} ${tag} Other` };
  await fillName(page, twin); await press(page, 'Create account'); await expect(page.locator('#who')).toHaveText(`${twin.first} ${twin.last}`);
  await idOf(twin);
});

test('the menu: change name, email and password', async ({ page }, info) => {
  const p = await member(info.project.name[0] + 'menu'), other = await member(info.project.name[0] + 'other');
  await logIn(page, p, p.password);
  await btn(page, 'Settings').click(); await expect(page.locator('#menubtn')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#m-first')).toHaveValue(p.first); await expect(page.locator('#m-last')).toHaveValue(p.last);
  await page.fill('#m-first', 'test'); await page.fill('#m-last', other.last.toUpperCase()); await btn(page, 'Save name').click();
  await expect(page.locator('#m-msg')).toContainText('already has that name');
  await page.fill('#m-last', ''); await btn(page, 'Save name').click(); await expect(page.locator('#m-msg')).toHaveText('Enter your surname, up to 29 characters.');
  const renamed = { first: 'Test', last: `${run} ${info.project.name[0]} Renamed` };
  await page.fill('#m-first', renamed.first); await page.fill('#m-last', renamed.last); await btn(page, 'Save name').click();
  await expect(page.locator('#m-msg')).toHaveText('Name saved.'); await expect(page.locator('#who')).toHaveText(`Test ${run} ${info.project.name[0]} Renamed`);
  await expect(page.locator('#no-email')).toBeVisible();                                // no email yet: the warning shows
  await page.fill('#m-email', 'nope'); await btn(page, 'Save email').click(); await expect(page.locator('#m-msg')).toHaveText('That doesn\'t look like an email address.');
  await page.fill('#m-email', 'menu@example.com'); await btn(page, 'Save email').click(); await expect(page.locator('#m-msg')).toHaveText('Email saved.');
  await expect(page.locator('#no-email')).toHaveCount(0);                                // gone once there's an email
  await page.reload(); await btn(page, 'Settings').click(); await expect(page.locator('#m-email')).toHaveValue('menu@example.com');
  await page.fill('#m-email', ''); await btn(page, 'Save email').click(); await expect(page.locator('#m-msg')).toHaveText('Email removed.');
  await expect(page.locator('#no-email')).toBeVisible();                                // and back when it's removed
  await page.fill('#m-pass', 'a-new-password'); await btn(page, 'Save password').click(); await expect(page.locator('#m-msg')).toHaveText('Password saved.');
  await btn(page, 'Log out').click(); await expect(page.locator('form[data-kind=login]')).toBeVisible(); await logIn(page, renamed, 'a-new-password'); await expect(page.locator('#who')).toContainText('Renamed');   // logs in with the new name
});

test("admins: requests, roles and removing accounts, but no setting other people's passwords", async ({ page }, info) => {
  const t = info.project.name[0];
  await keeper();
  const [A, R, M, G] = await Promise.all([member(t + 'adm', true), member(t + 'req', false, { admin_request: true }), member(t + 'mem'), member(t + 'gone')]);
  await logIn(page, A, A.password);
  await expect(page.locator('#who')).toHaveText(`Test ${run} ${t}adm (admin)`);
  await btn(page, 'Settings').click();
  const adm = page.locator('#menu'), row = name => adm.locator('.ul li', { hasText: `Test ${run} ${name}` });
  await expect(adm).toContainText('Admin requests');
  await adm.locator('.ul').first().locator('li', { hasText: `${t}req` }).getByRole('button', { name: 'Approve' }).click();
  await expect(row(t + 'req').last().locator('div span')).toHaveText('admin');            // the role, with no username
  expect((await ok(server.from('profiles').select('role').eq('id', R.id)))[0].role).toBe('admin');
  await row(t + 'req').getByRole('button', { name: 'Make member' }).click();
  await expect(row(t + 'req').locator('div span')).toHaveText('member');
  // admins can't set anyone's password: there's no button for it, only Make admin/member and Remove
  await expect(adm.getByRole('button', { name: 'Reset password' })).toHaveCount(0); await expect(page.locator('#u-pass')).toHaveCount(0);
  await expect(row(t + 'mem').getByRole('button')).toHaveText(['Squad', 'Make admin', 'Remove']);
  // put a member in a squad (their mileage goes to the tab named after them, so there's no box for it); Cancel leaves it as it was
  await row(t + 'mem').getByRole('button', { name: 'Squad' }).click(); await row(t + 'mem').getByRole('button', { name: 'Cancel' }).click();
  await expect(row(t + 'mem').locator('div span')).toHaveText('member');
  await row(t + 'mem').getByRole('button', { name: 'Squad' }).click();
  await expect(page.locator('#s-to')).toHaveCount(0);
  await page.selectOption('#s-squad', 'men'); await btn(page, 'Save squad').click();
  await expect(row(t + 'mem').locator('div span')).toHaveText('member · Men');
  expect((await ok(server.from('profiles').select('squad, results_to').eq('id', M.id)))[0]).toEqual({ squad: 'men', results_to: null });
  // a long name with no spaces wraps on a phone instead of spilling over the next person and covering their buttons
  await ok(server.from('profiles').update({ name: 'W'.repeat(60) }).eq('id', M.id)); await page.reload(); await btn(page, 'Settings').click();   // the longest a name can be
  const width = await page.evaluate(() => innerWidth), long = adm.locator('.ul li', { has: page.locator(`[data-id="${M.id}"]`) });
  for (const box of [await long.boundingBox(), await row(t + 'gone').boundingBox()]) expect(box.x + box.width).toBeLessThanOrEqual(width);
  await row(t + 'gone').getByRole('button', { name: 'Make admin' }).click({ trial: true, timeout: 5000 });   // nothing covers it
  // every row's buttons are in the same places, Make admin and Make member the same width, your own row (no Remove) too
  const at = async (who, act) => (await row(who).locator(`[data-act=${act}]`).boundingBox());
  const rows = [[t + 'adm', 'mkmember'], [t + 'req', 'mkadmin'], [t + 'gone', 'mkadmin']];
  const boxes = await Promise.all(rows.map(async ([who, act]) => [await at(who, 'squad'), await at(who, act)]));
  for (const [sq, role] of boxes) { expect(sq.x).toBeCloseTo(boxes[0][0].x, 0); expect(role.x).toBeCloseTo(boxes[0][1].x, 0); expect(role.width).toBeCloseTo(boxes[0][1].width, 0); }
  const rm = await at(t + 'gone', 'uremove'), [sq, role] = boxes[2];
  expect(role.x - (sq.x + sq.width)).toBeCloseTo(rm.x - (role.x + role.width), 0);   // the same gap between each
  // remove an account, with a second tap
  await row(t + 'gone').getByRole('button', { name: 'Remove' }).click();
  await row(t + 'gone').getByRole('button', { name: 'Cancel' }).click();
  await row(t + 'gone').getByRole('button', { name: 'Remove' }).click(); await row(t + 'gone').getByRole('button', { name: 'Confirm remove' }).click();
  await expect(row(t + 'gone')).toHaveCount(0, FN);
  expect((await server.auth.admin.getUserById(G.id)).error).toBeTruthy();
  await expect(row(t + 'adm').getByRole('button', { name: 'Remove' })).toHaveCount(0);   // admins can't remove themselves here
});

test('forgot password, and opening a reset link', async ({ page }, info) => {
  const p = await member(info.project.name[0] + 'fgt', false, { contact_email: 'fgt@example.com' });
  await page.goto('/'); await btn(page, 'Forgot password').click();
  await fillName(page, p); await btn(page, 'Send reset link').click();
  await expect(page.locator('#a-done')).toHaveText('Thanks. If that account has an email address, a reset link is on its way. It works for one hour.', FN);
  expect((await ok(server.from('reset_requests').select('at').eq('id', p.id))).length).toBe(1);
  const { properties } = await ok(server.auth.admin.generateLink({ type: 'recovery', email: `${p.username}@users.ulrc.invalid`, options: { redirectTo: 'http://localhost:5174/' } }));
  await page.goto(properties.action_link);
  await expect(page.locator('form[data-kind=newpass]')).toBeVisible();
  await page.fill('#a-pass', 'after-the-link'); await page.fill('#a-pass2', 'after-the-lin'); await btn(page, 'Save password').click();
  await expect(page.locator('#a-err')).toHaveText('The two passwords are different.');
  await page.fill('#a-pass2', 'after-the-link'); await btn(page, 'Save password').click();
  await expect(page.locator('#main')).toBeVisible();
  await page.reload(); await expect(page.locator('#main')).toBeVisible();
  await btn(page, 'Settings').click(); await btn(page, 'Log out').click(); await expect(page.locator('form[data-kind=login]')).toBeVisible();
  await logIn(page, p, 'after-the-link'); await expect(page.locator('#who')).toHaveText(`Test ${run} ${info.project.name[0]}fgt`);
});

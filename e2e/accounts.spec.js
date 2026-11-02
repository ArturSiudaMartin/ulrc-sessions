// Accounts in the real app against the Supabase TEST project: sign up, stay logged in, log out, the menu,
// admin requests and roles, password resets and removing accounts. Everything made here is removed at the end.
import { test, expect } from '@playwright/test';
import { server, run, ok, keeper, member, track, tidy } from '../db/helpers.js';

test.describe.configure({ mode: 'serial' });
test.afterAll(tidy);
const btn = (page, t) => page.getByRole('button', { name: t, exact: true });
// The project refuses a quick burst of about 30 logins (it protects against password guessing), so the tests wait and press again.
async function press(page, name) {
  for (let i = 0; i < 30; i++) {
    await btn(page, name).click();
    await page.waitForFunction(() => !document.querySelector('#auth [type=submit]:disabled'));   // the server has answered
    const err = page.locator('#a-err');
    if (!(await err.isVisible()) || !/Too many tries/.test(await err.textContent())) return;
    await page.waitForTimeout(1000);
  }
}
async function logIn(page, username, password) {
  await page.goto('/');
  await page.fill('#a-user', username); await page.fill('#a-pass', password); await press(page, 'Log in');
}
const idOf = async username => { const [p] = await ok(server.from('profiles').select('id').eq('username', username)); track(p.id); return p.id; };

test('sign up, stay logged in, log out, log in again', async ({ page }, info) => {
  const tag = info.project.name[0], u = `t${run}${tag}su`, name = `E2E ${run} ${tag} Signup`;
  await page.goto('/');
  await expect(page.locator('form[data-kind=login]')).toBeVisible(); await expect(page.locator('#main')).toBeHidden();
  await btn(page, 'Create an account').click();
  await expect(page.locator('#auth')).toContainText('nobody else can see it, not even admins');   // the privacy note
  await page.fill('#a-name', name); await page.fill('#a-user', u.toUpperCase()); await page.fill('#a-pass', 'short');
  await press(page, 'Create account'); await expect(page.locator('#a-err')).toHaveText('The password needs at least 8 characters.');
  await page.fill('#a-pass', 'a-good-password'); await page.fill('#a-email', 'su@example.com'); await page.check('#a-admin');
  await press(page, 'Create account');
  await expect(page.locator('#who')).toHaveText(name);                                  // a member, not an admin, until approved
  await expect(page.locator('#admin')).toBeHidden();
  const id = await idOf(u);
  expect((await ok(server.from('profiles').select('role, admin_requested').eq('id', id)))[0]).toEqual({ role: 'member', admin_requested: true });
  await page.reload(); await expect(page.locator('#who')).toHaveText(name);              // stays logged in
  await btn(page, 'Settings').click(); await btn(page, 'Log out').click();
  await expect(page.locator('form[data-kind=login]')).toBeVisible();
  await page.reload(); await expect(page.locator('form[data-kind=login]')).toBeVisible();   // stays logged out
  await logIn(page, u, 'wrong-password'); await expect(page.locator('#a-err')).toHaveText('Wrong username or password.');
  await page.fill('#a-pass', 'a-good-password'); await press(page, 'Log in'); await expect(page.locator('#who')).toHaveText(name);
  // the same name can't be used twice
  await btn(page, 'Settings').click(); await btn(page, 'Log out').click(); await btn(page, 'Create an account').click();
  await page.fill('#a-name', name.toLowerCase()); await page.fill('#a-user', u + 'x'); await page.fill('#a-pass', 'a-good-password');
  await press(page, 'Create account');
  await expect(page.locator('#a-err')).toHaveText('Someone in the club already uses that name. Add your surname\'s initial, for example Sean O.');
  await page.fill('#a-user', u); await page.fill('#a-name', name + ' B'); await press(page, 'Create account');
  await expect(page.locator('#a-err')).toHaveText('That username is taken. Pick another one.');
});

test('the menu: change name, email and password', async ({ page }, info) => {
  const p = await member(info.project.name[0] + 'menu'), other = await member(info.project.name[0] + 'other');
  await logIn(page, p.username, p.password);
  await btn(page, 'Settings').click(); await expect(page.locator('#menubtn')).toHaveAttribute('aria-expanded', 'true');
  await page.fill('#m-name', `test ${run} ${info.project.name[0]}other`); await btn(page, 'Save name').click();
  await expect(page.locator('#m-msg')).toContainText('already uses that name');
  await page.fill('#m-name', `Test ${run} ${info.project.name[0]} Renamed`); await btn(page, 'Save name').click();
  await expect(page.locator('#m-msg')).toHaveText('Name saved.'); await expect(page.locator('#who')).toHaveText(`Test ${run} ${info.project.name[0]} Renamed`);
  await page.fill('#m-email', 'nope'); await btn(page, 'Save email').click(); await expect(page.locator('#m-msg')).toHaveText('That doesn\'t look like an email address.');
  await page.fill('#m-email', 'menu@example.com'); await btn(page, 'Save email').click(); await expect(page.locator('#m-msg')).toHaveText('Email saved.');
  await page.reload(); await btn(page, 'Settings').click(); await expect(page.locator('#m-email')).toHaveValue('menu@example.com');
  await page.fill('#m-email', ''); await btn(page, 'Save email').click(); await expect(page.locator('#m-msg')).toHaveText('Email removed.');
  await page.fill('#m-pass', 'a-new-password'); await btn(page, 'Save password').click(); await expect(page.locator('#m-msg')).toHaveText('Password saved.');
  await btn(page, 'Log out').click(); await expect(page.locator('form[data-kind=login]')).toBeVisible(); await logIn(page, p.username, 'a-new-password'); await expect(page.locator('#who')).toContainText('Renamed');
  expect(other).toBeTruthy();
});

test('admins: requests, roles, password resets and removing accounts', async ({ page, browser }, info) => {
  const t = info.project.name[0];
  await keeper();
  const [A, R, M, G] = await Promise.all([member(t + 'adm', true), member(t + 'req', false, { admin_request: true }), member(t + 'mem'), member(t + 'gone')]);
  await logIn(page, A.username, A.password);
  await expect(page.locator('#who')).toHaveText(`Test ${run} ${t}adm (admin)`);
  await btn(page, 'Settings').click();
  const adm = page.locator('#menu'), row = name => adm.locator('.ul li', { hasText: `Test ${run} ${name}` });
  await expect(adm).toContainText('Admin requests');
  await adm.locator('.ul').first().locator('li', { hasText: `${t}req` }).getByRole('button', { name: 'Approve' }).click();
  await expect(row(t + 'req').last()).toContainText(', admin');
  expect((await ok(server.from('profiles').select('role').eq('id', R.id)))[0].role).toBe('admin');
  await row(t + 'req').getByRole('button', { name: 'Make member' }).click();
  await expect(row(t + 'req')).toContainText(', member');
  // reset a member's password, then they must choose their own
  await row(t + 'mem').getByRole('button', { name: 'Reset password' }).click();
  await page.fill('#u-pass', 'short'); await btn(page, 'Set password').click(); await expect(page.locator('#u-msg')).toHaveText('The temporary password needs at least 8 characters.');
  await page.fill('#u-pass', 'temporary-1'); await btn(page, 'Set password').click();
  await expect(page.locator('#u-msg')).toHaveText('Temporary password set. They choose their own at their next login.');
  const other = await (await browser.newContext()).newPage();
  await logIn(other, M.username, 'temporary-1');
  await expect(other.locator('form[data-kind=newpass]')).toBeVisible(); await expect(other.locator('#main')).toBeHidden();
  await other.fill('#a-pass', 'my-own-pass'); await other.fill('#a-pass2', 'my-own-pas'); await btn(other, 'Save password').click();
  await expect(other.locator('#a-err')).toHaveText('The two passwords are different.');
  await other.fill('#a-pass2', 'my-own-pass'); await btn(other, 'Save password').click();
  await expect(other.locator('#main')).toBeVisible(); await expect(other.locator('#who')).toHaveText(`Test ${run} ${t}mem`);
  await other.reload(); await expect(other.locator('#main')).toBeVisible();              // not asked again
  // remove an account, with a second tap
  await row(t + 'gone').getByRole('button', { name: 'Remove' }).click();
  await row(t + 'gone').getByRole('button', { name: 'Cancel' }).click();
  await row(t + 'gone').getByRole('button', { name: 'Remove' }).click(); await row(t + 'gone').getByRole('button', { name: 'Confirm remove' }).click();
  await expect(row(t + 'gone')).toHaveCount(0);
  expect((await server.auth.admin.getUserById(G.id)).error).toBeTruthy();
  await expect(row(t + 'adm').getByRole('button', { name: 'Remove' })).toHaveCount(0);   // admins can't remove themselves here
});

test('forgot password, and opening a reset link', async ({ page }, info) => {
  const p = await member(info.project.name[0] + 'fgt', false, { contact_email: 'fgt@example.com' });
  await page.goto('/'); await btn(page, 'Forgot password').click();
  await page.fill('#a-user', p.username); await btn(page, 'Send reset link').click();
  await expect(page.locator('#a-done')).toHaveText('Thanks. If that account has an email address, a reset link is on its way. It works for one hour.');
  expect((await ok(server.from('reset_requests').select('at').eq('id', p.id))).length).toBe(1);
  const { properties } = await ok(server.auth.admin.generateLink({ type: 'recovery', email: `${p.username}@users.ulrc.invalid`, options: { redirectTo: 'http://localhost:5174/' } }));
  await page.goto(properties.action_link);
  await expect(page.locator('form[data-kind=newpass]')).toBeVisible();
  await page.fill('#a-pass', 'after-the-link'); await page.fill('#a-pass2', 'after-the-link'); await btn(page, 'Save password').click();
  await expect(page.locator('#main')).toBeVisible();
  await page.reload(); await expect(page.locator('#main')).toBeVisible();
  await btn(page, 'Settings').click(); await btn(page, 'Log out').click(); await expect(page.locator('form[data-kind=login]')).toBeVisible();
  await logIn(page, p.username, 'after-the-link'); await expect(page.locator('#who')).toHaveText(`Test ${run} ${info.project.name[0]}fgt`);
});

// Shared by the database tests: test accounts on the Supabase TEST project in .env, removed again by tidy().
import { createClient } from '@supabase/supabase-js';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: pub, SUPABASE_SECRET_KEY: secret } = process.env;
export const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const server = createClient(url, secret, opts);   // the secret key, for setting up and tidying only
export const client = () => createClient(url, pub, opts);
export const run = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);   // marks everything this run makes
export const KEEPER = '00000000-0000-4000-8000-00000000000a';   // a standing test admin, so test admins can be tidied away
export const addr = u => `${u}@users.ulrc.invalid`;
export const ok = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
export const day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin' }).format(new Date(Date.now() + n * 864e5));
const made = [];
// The project refuses a quick burst of about 30 logins (it protects against password guessing), so test logins wait and try again.
export async function again(f) {
  for (let i = 0; ; i++) { const r = await f(); if (r.error?.status !== 429 || i === 30) return r; await new Promise(ok => setTimeout(ok, 1000)); }
}

export async function keeper() {   // two test files can add it at the same moment; the second one then finds it there
  const add = () => server.from('profiles').upsert({ id: KEEPER, name: 'Test keeper', first_name: 'Test', last_name: 'keeper', username: 'testkeeper', role: 'admin' });
  const { error } = await add(); if (error) await ok(add());
}
// Test accounts are called "Test <run> <tag>": first name Test, surname "<run> <tag>". The username is the hidden login key.
export async function member(tag, admin = false, extra = {}) {
  const username = `t${run}${tag}`, password = crypto.randomUUID(), first = 'Test', last = `${run} ${tag}`;
  const { user } = await ok(server.auth.admin.createUser({ email: addr(username), password, email_confirm: true, user_metadata: { first_name: first, last_name: last, ...extra } }));
  made.push(user.id);
  if (admin) await ok(server.from('profiles').update({ role: 'admin' }).eq('id', user.id));
  const c = client();
  await ok(again(() => c.auth.signInWithPassword({ email: addr(username), password })));
  return { id: user.id, username, first, last, password, c, rpc: async (f, a) => ok(c.rpc(f, a)) };
}
export const track = id => made.push(id);
export async function tidy() {
  await ok(server.from('sessions').delete().like('note', `test ${run}%`));
  await ok(server.from('plans').delete().like('name', `%${run}%`));
  await ok(server.from('profiles').update({ role: 'admin' }).eq('id', KEEPER));
  await ok(server.from('signups').delete().in('member', made));
  await ok(server.from('profiles').delete().in('id', made));
  for (const id of made) await server.auth.admin.deleteUser(id);   // some are already gone, removed by a test
  await server.from('profiles').delete().eq('id', KEEPER);   // stays only if it's the project's last admin
}

// { first, last, redirect }: emails a reset link if the account has an email, at most 3 an hour.
// The reply is the same whether or not the account exists or has an email, so nobody can find out who does.
import nodemailer from 'npm:nodemailer@6.9.16';
import { server, reply, preflight } from '../_shared/server.ts';

Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  const done = reply({ ok: true });
  const { first, last, redirect } = await req.json().catch(() => ({}));
  const { data: login } = await server.rpc('login_name', { p_first: String(first ?? ''), p_last: String(last ?? '') });
  if (!login) return done;
  const { data: p } = await server.from('profiles').select('id, name').eq('username', login).is('removed_at', null).maybeSingle();
  if (!p) return done;
  const { data: e } = await server.from('private_emails').select('email').eq('id', p.id).maybeSingle();
  if (!e) return done;
  const { count } = await server.from('reset_requests').select('*', { count: 'exact', head: true })
    .eq('id', p.id).gte('at', new Date(Date.now() - 3600e3).toISOString());
  if ((count ?? 0) >= 3) return done;
  await server.from('reset_requests').insert({ id: p.id });

  const { data: link, error } = await server.auth.admin.generateLink({ type: 'recovery', email: `${login}@users.ulrc.invalid`, options: { redirectTo: redirect } });
  if (error) { console.error('reset link', error.message); return done; }
  const user = Deno.env.get('GMAIL_USER'), pass = Deno.env.get('GMAIL_APP_PASSWORD');
  if (!user || !pass) { console.warn('The club Gmail is not set up yet, so no reset email was sent.'); return done; }
  await nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } }).sendMail({
    from: `ULRC <${user}>`, to: e.email, subject: 'Reset your ULRC password',
    text: `Hi ${p.name},\n\nSomeone asked to reset the password for your ULRC account. To choose a new password, open this link within an hour:\n\n${link.properties.action_link}\n\nIf it wasn't you, ignore this email and nothing changes.\n`
  }).catch(err => console.error('reset email', err.message));
  return done;
});

// Admin-only account actions that need the secret key: { action: 'remove', user }. Admins can't set anyone else's password.
// Replies { error: null } on success, or { error: reason }.
import { server, reply, preflight } from '../_shared/server.ts';

Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const { data: { user } } = await server.auth.getUser(token);
  if (!user) return reply({ error: 'Please sign in again.' });
  const { data: me } = await server.from('profiles').select('role, removed_at').eq('id', user.id).maybeSingle();
  if (!me || me.role !== 'admin' || me.removed_at) return reply({ error: 'Only admins can do that.' });

  const { action, user: id } = await req.json().catch(() => ({}));
  const { data: them } = await server.from('profiles').select('removed_at').eq('id', String(id ?? '')).maybeSingle();
  if (!them || them.removed_at) return reply({ error: 'That account no longer exists.' });

  if (action === 'remove') {   // the name comes off upcoming sessions and stays on past ones, then the login is deleted
    const { data: err, error } = await server.rpc('remove_account', { p_user: id });
    if (error || err) return reply({ error: err ?? 'The account could not be removed. Try again.' });
    await server.auth.admin.deleteUser(id);
    return reply({ error: null });
  }
  return reply({ error: 'Unknown action.' });
});

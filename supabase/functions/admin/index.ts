// Admin-only account actions that need the secret key: { action: 'reset', user, password } and { action: 'remove', user }.
// Replies { error: null } on success, or { error: reason }.
import { server, reply, preflight } from '../_shared/server.ts';

Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const { data: { user } } = await server.auth.getUser(token);
  if (!user) return reply({ error: 'Please sign in again.' });
  const { data: me } = await server.from('profiles').select('role, removed_at').eq('id', user.id).maybeSingle();
  if (!me || me.role !== 'admin' || me.removed_at) return reply({ error: 'Only admins can do that.' });

  const { action, user: id, password } = await req.json().catch(() => ({}));
  const { data: them } = await server.from('profiles').select('removed_at').eq('id', String(id ?? '')).maybeSingle();
  if (!them || them.removed_at) return reply({ error: 'That account no longer exists.' });

  if (action === 'reset') {   // a temporary password the member must change at their next login
    if (typeof password !== 'string' || password.length < 8) return reply({ error: 'The temporary password needs at least 8 characters.' });
    const { error } = await server.auth.admin.updateUserById(id, { password });
    if (error) return reply({ error: 'The password could not be reset. Try again.' });
    await server.from('profiles').update({ must_change_password: true }).eq('id', id);
    return reply({ error: null });
  }
  if (action === 'remove') {   // the name comes off upcoming sessions and stays on past ones, then the login is deleted
    const { data: err, error } = await server.rpc('remove_account', { p_user: id });
    if (error || err) return reply({ error: err ?? 'The account could not be removed. Try again.' });
    await server.auth.admin.deleteUser(id);
    return reply({ error: null });
  }
  return reply({ error: 'Unknown action.' });
});

-- Admins can add someone to a session (someone who forgot, or has no phone with them), with the same rules as joining yourself:
-- the session isn't over, there's room (or a bike place), and the person isn't in another erg or weights session that morning or evening.
create function public.admin_add_signup(p_session uuid, p_member uuid, p_bike boolean default false) returns text
language plpgsql security definer set search_path = ''
as $$
declare s public.sessions; err text; c record; who text;
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  err := public.lock_session(p_session);
  if err is not null then return err; end if;
  select name into who from public.profiles where id = p_member and removed_at is null for update;
  if not found then return 'That person no longer has an account.'; end if;
  select * into s from public.sessions where id = p_session;
  if exists (select 1 from public.signups where session_id = s.id and member = p_member) then return format('%s is already signed up.', who); end if;
  if s.type <> 'run' and exists (select 1 from public.signups g join public.sessions o on o.id = g.session_id
      where g.member = p_member and o.id <> s.id and o.type <> 'run' and o.day = s.day and o.period = s.period) then
    return format('%s is already in a %s session that day.', who, s.period);   -- runs don't count
  end if;
  select * into c from public.counts(s.id);
  if p_bike then
    if s.type <> 'erg' then return 'Only erg sessions have on bike.'; end if;
    if c.bikes >= 4 then return 'Bikes full'; end if;
  elsif s.type <> 'run' and c.rowing >= s.row_limit then return 'Session full';
  end if;
  insert into public.signups (session_id, member, bike) values (s.id, p_member, p_bike);
  return null;
end $$;

revoke execute on function public.admin_add_signup from public, anon;
grant execute on function public.admin_add_signup to authenticated;

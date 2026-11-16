-- Squads: admins put each member in a squad (men or women) and say where their erg results go in the squad's
-- Google Sheet: the name of their tab there, or a link to their own spreadsheet that the squad sheet reads from.
-- Only admins set these; members can see their own.
alter table public.profiles add column squad text check (squad in ('men', 'women')),
  add column results_to text check (char_length(results_to) between 1 and 200);

drop function public.admin_users();
create function public.admin_users() returns table (id uuid, name text, username text, role text, admin_requested boolean, removed_at timestamptz, squad text, results_to text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then return; end if;
  return query select u.id, u.name, u.username, u.role, u.admin_requested, u.removed_at, u.squad, u.results_to from public.profiles u order by u.name;
end $$;

drop function public.my_account();
create function public.my_account() returns table (id uuid, name text, first_name text, last_name text, role text, admin_requested boolean, must_change_password boolean, email text, squad text, results_to text)
language sql stable security definer set search_path = ''
as $$ select p.id, p.name, p.first_name, p.last_name, p.role, p.admin_requested, p.must_change_password, e.email, p.squad, p.results_to
  from public.profiles p left join public.private_emails e on e.id = p.id where p.id = auth.uid() and p.removed_at is null $$;

create function public.set_squad(p_user uuid, p_squad text, p_results_to text) returns text language plpgsql security definer set search_path = ''
as $$
declare s text := nullif(trim(coalesce(p_squad, '')), ''); r text := nullif(trim(coalesce(p_results_to, '')), '');
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  if s is not null and s not in ('men', 'women') then return 'Choose Men, Women or No squad.'; end if;
  if char_length(r) > 200 then return 'Where results go can be up to 200 characters.'; end if;
  update public.profiles set squad = s, results_to = r where id = p_user and removed_at is null;
  if not found then return 'That account no longer exists.'; end if;
  return null;
end $$;

revoke execute on function public.admin_users, public.my_account, public.set_squad from public, anon, authenticated;
grant execute on function public.admin_users, public.my_account, public.set_squad to authenticated;

-- Members sign up and log in with their first name and surname instead of a username. No two current members share both.
-- The username stays as a hidden login key the app makes up at sign-up, so changing your name never changes your login.
-- name stays the full name, kept by the functions below, so past sessions and the admin list keep working.

create function public.clean_name(t text) returns text language sql immutable set search_path = ''
as $$ select nullif(regexp_replace(trim(coalesce(t, '')), '\s+', ' ', 'g'), '') $$;

alter table public.profiles add column first_name text, add column last_name text not null default '';
update public.profiles set first_name = split_part(name, ' ', 1), last_name = trim(substr(name, char_length(split_part(name, ' ', 1)) + 1));
alter table public.profiles alter column first_name set not null,
  add constraint profiles_first_name check (char_length(first_name) between 1 and 30),
  add constraint profiles_last_name check (char_length(last_name) <= 29);   -- older accounts may have no surname until they add one

drop index public.profiles_name_current;
create unique index profiles_full_name_current on public.profiles (lower(first_name), lower(last_name)) where removed_at is null;
grant select (first_name, last_name) on public.profiles to authenticated;

-- Sign-up messages people can act on. The database checks the same things again when the account is made.
drop function public.check_signup(text, text);
create function public.check_signup(p_first text, p_last text) returns text language plpgsql stable security definer set search_path = ''
as $$
declare f text := public.clean_name(p_first); l text := public.clean_name(p_last);
begin
  if f is null or char_length(f) > 30 then return 'Enter your first name, up to 30 characters.'; end if;
  if l is null or char_length(l) > 29 then return 'Enter your surname, up to 29 characters.'; end if;
  if exists (select 1 from public.profiles where lower(first_name) = lower(f) and lower(last_name) = lower(l) and removed_at is null) then
    return 'Someone in the club already has that name. Add a middle initial to your first name, for example Sean P.';
  end if;
  return null;
end $$;

-- Logging in: the hidden login key for a name, or nothing. Names are already public to members.
create function public.login_name(p_first text, p_last text) returns text language sql stable security definer set search_path = ''
as $$ select username from public.profiles where lower(first_name) = lower(public.clean_name(p_first))
  and lower(last_name) = lower(coalesce(public.clean_name(p_last), '')) and removed_at is null $$;

-- A new login gets a member profile, from the first name and surname the sign-up form sends.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_email text := nullif(trim(new.raw_user_meta_data ->> 'contact_email'), '');
  v_name text := coalesce(public.clean_name(new.raw_user_meta_data ->> 'name'), '');
  v_first text := coalesce(public.clean_name(new.raw_user_meta_data ->> 'first_name'), split_part(v_name, ' ', 1));
  v_last text := coalesce(public.clean_name(new.raw_user_meta_data ->> 'last_name'), trim(substr(v_name, char_length(split_part(v_name, ' ', 1)) + 1)));
begin
  if new.email not like '%@users.ulrc.invalid' then raise exception 'Sign up with your name, not an email address.'; end if;
  insert into public.profiles (id, name, first_name, last_name, username, admin_requested)
  values (new.id, trim(v_first || ' ' || v_last), v_first, v_last, split_part(new.email, '@', 1),
          coalesce((new.raw_user_meta_data ->> 'admin_request')::boolean, false));
  if v_email is not null then insert into public.private_emails (id, email) values (new.id, v_email); end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'contact_email';
  return new;
end $$;

drop function public.my_account();
create function public.my_account() returns table (id uuid, name text, first_name text, last_name text, role text, admin_requested boolean, must_change_password boolean, email text)
language sql stable security definer set search_path = ''
as $$ select p.id, p.name, p.first_name, p.last_name, p.role, p.admin_requested, p.must_change_password, e.email
  from public.profiles p left join public.private_emails e on e.id = p.id where p.id = auth.uid() and p.removed_at is null $$;

drop function public.change_name(text);
create function public.change_name(p_first text, p_last text) returns text language plpgsql security definer set search_path = ''
as $$
declare f text := public.clean_name(p_first); l text := public.clean_name(p_last);
begin
  if f is null or char_length(f) > 30 then return 'Enter your first name, up to 30 characters.'; end if;
  if l is null or char_length(l) > 29 then return 'Enter your surname, up to 29 characters.'; end if;
  if exists (select 1 from public.profiles where lower(first_name) = lower(f) and lower(last_name) = lower(l) and removed_at is null and id <> auth.uid()) then
    return 'Someone in the club already has that name. Add a middle initial to your first name, for example Sean P.';
  end if;
  update public.profiles set first_name = f, last_name = l, name = f || ' ' || l where id = auth.uid() and removed_at is null;
  if not found then return 'Please sign in again.'; end if;
  return null;
end $$;

revoke execute on function public.clean_name, public.check_signup, public.login_name, public.my_account, public.change_name from public, anon, authenticated;
grant execute on function public.my_account, public.change_name to authenticated;
grant execute on function public.check_signup, public.login_name to anon, authenticated;

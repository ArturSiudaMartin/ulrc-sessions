-- Accounts: unique names, optional private emails for password resets, forced password changes and removing accounts.

-- Names are unique among current members, ignoring case. A removed member's name stays on past sessions and is free again.
create unique index profiles_name_current on public.profiles (lower(name)) where removed_at is null;

-- An email is optional and used only to send a password reset link. Nobody can read it but its owner, not even admins.
create table public.private_emails (
  id uuid primary key references public.profiles on delete cascade,
  email text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
alter table public.private_emails enable row level security;
revoke all on public.private_emails from anon, authenticated;

-- When reset emails were asked for, so one account gets at most 3 an hour.
create table public.reset_requests (
  id uuid not null references public.profiles on delete cascade,
  at timestamptz not null default now()
);
alter table public.reset_requests enable row level security;
revoke all on public.reset_requests from anon, authenticated;

-- Sign-up messages people can act on. The database checks the same things again when the account is made.
create function public.check_signup(p_username text, p_name text) returns text language plpgsql stable security definer set search_path = ''
as $$
begin
  if lower(coalesce(p_username, '')) !~ '^[a-z0-9._-]{3,30}$' then return 'The username needs 3 to 30 letters or numbers. Dots, dashes and underscores are fine too.'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 60 then return 'Enter your name, up to 60 characters.'; end if;
  if exists (select 1 from public.profiles where username = lower(p_username)) then return 'That username is taken. Pick another one.'; end if;
  if exists (select 1 from public.profiles where lower(name) = lower(trim(p_name)) and removed_at is null) then
    return 'Someone in the club already uses that name. Add your surname''s initial, for example Sean O.';
  end if;
  return null;
end $$;

-- A new login gets a member profile. Runs before the login is saved, so the email can be moved into the private table
-- and taken out of the login's details, where the member's own browser could otherwise see it.
drop trigger on_auth_user_created on auth.users;
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_email text := nullif(trim(new.raw_user_meta_data ->> 'email'), '');
begin
  if new.email not like '%@users.ulrc.invalid' then raise exception 'Sign up with a username, not an email address.'; end if;
  insert into public.profiles (id, name, username, admin_requested)
  values (new.id, trim(new.raw_user_meta_data ->> 'name'), split_part(new.email, '@', 1),
          coalesce((new.raw_user_meta_data ->> 'admin_request')::boolean, false));
  if v_email is not null then insert into public.private_emails (id, email) values (new.id, v_email); end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'email';
  return new;
end $$;
create trigger on_auth_user_created before insert on auth.users for each row execute function public.handle_new_user();

-- What the signed-in member knows about their own account.
create function public.my_account() returns table (id uuid, name text, username text, role text, admin_requested boolean, must_change_password boolean, email text)
language sql stable security definer set search_path = ''
as $$ select p.id, p.name, p.username, p.role, p.admin_requested, p.must_change_password, e.email
  from public.profiles p left join public.private_emails e on e.id = p.id where p.id = auth.uid() and p.removed_at is null $$;

create function public.change_name(p_name text) returns text language plpgsql security definer set search_path = ''
as $$
declare v text := trim(coalesce(p_name, ''));
begin
  if char_length(v) not between 1 and 60 then return 'Enter your name, up to 60 characters.'; end if;
  if exists (select 1 from public.profiles where lower(name) = lower(v) and removed_at is null and id <> auth.uid()) then
    return 'Someone in the club already uses that name. Add your surname''s initial, for example Sean O.';
  end if;
  update public.profiles set name = v where id = auth.uid() and removed_at is null;
  if not found then return 'Please sign in again.'; end if;
  return null;
end $$;

create function public.set_my_email(p_email text) returns text language plpgsql security definer set search_path = ''
as $$
declare v text := nullif(trim(coalesce(p_email, '')), '');
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and removed_at is null) then return 'Please sign in again.'; end if;
  if v is null then delete from public.private_emails where id = auth.uid(); return null; end if;
  if char_length(v) > 254 or v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'That doesn''t look like an email address.'; end if;
  insert into public.private_emails (id, email) values (auth.uid(), v) on conflict (id) do update set email = excluded.email;
  return null;
end $$;

-- Called by the app once the member has chosen their own password after an admin reset.
create function public.password_changed() returns text language sql security definer set search_path = ''
as $$ update public.profiles set must_change_password = false where id = auth.uid(); select null::text $$;

-- Used only by the server function for admins: the login itself is deleted there, after this.
-- The name comes off upcoming sessions and stays on past ones; the username is freed for someone new.
create function public.remove_account(p_user uuid) returns text language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set removed_at = now(), admin_requested = false, must_change_password = false,
    username = 'removed-' || left(replace(id::text, '-', ''), 12)
    where id = p_user and removed_at is null;
  if not found then return 'That account no longer exists.'; end if;
  delete from public.signups where member = p_user and session_id in (select id from public.sessions where day >= public.dublin_today());
  delete from public.private_emails where id = p_user;
  delete from public.reset_requests where id = p_user;
  return null;
exception when raise_exception then return sqlerrm;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.join_session, public.leave_session, public.toggle_bike, public.admin_remove_signup,
  public.save_session, public.delete_session, public.save_plans, public.delete_plan,
  public.set_role, public.decide_admin_request, public.admin_users, public.dublin_today,
  public.my_account, public.change_name, public.set_my_email, public.password_changed to authenticated;
grant execute on function public.check_signup to anon, authenticated;

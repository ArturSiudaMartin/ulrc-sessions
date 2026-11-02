-- The sign-up form sends the optional email as contact_email. Supabase saves a new login's details again after creating it,
-- so the email is taken out of the details every time they're saved, not only the first time.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_email text := nullif(trim(new.raw_user_meta_data ->> 'contact_email'), '');
begin
  if new.email not like '%@users.ulrc.invalid' then raise exception 'Sign up with a username, not an email address.'; end if;
  insert into public.profiles (id, name, username, admin_requested)
  values (new.id, trim(new.raw_user_meta_data ->> 'name'), split_part(new.email, '@', 1),
          coalesce((new.raw_user_meta_data ->> 'admin_request')::boolean, false));
  if v_email is not null then insert into public.private_emails (id, email) values (new.id, v_email); end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'contact_email';
  return new;
end $$;

create function public.strip_contact_email() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - 'contact_email';
  return new;
end $$;
create trigger strip_contact_email before update on auth.users for each row
  when (new.raw_user_meta_data ? 'contact_email') execute function public.strip_contact_email();
revoke execute on function public.strip_contact_email from public, anon, authenticated;

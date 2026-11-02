-- ULRC database. Signed-in members can read sessions, sign-ups, plans, timetables and names.
-- Nobody writes to the tables directly: every change goes through the functions below, which check the club's rules.

create table public.profiles (
  id uuid primary key,   -- the login's id. The row stays after an account is removed, so past sessions keep the name.
  name text not null check (char_length(name) between 1 and 60),
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  role text not null default 'member' check (role in ('member', 'admin')),
  admin_requested boolean not null default false,
  must_change_password boolean not null default false,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,   -- creation order: when two plans match a weekday, the newest is recommended
  name text not null check (char_length(name) between 1 and 60),
  exercises jsonb not null check (jsonb_typeof(exercises) = 'array'),
  deleted boolean not null default false   -- a deleted plan stays on the sessions that use it
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  period text not null generated always as (case when start_time <= '12:00' then 'morning' else 'evening' end) stored,
  type text not null check (type in ('erg', 'weights', 'run')),
  row_limit int check (row_limit >= 1),
  blocks jsonb not null default '[]' check (jsonb_typeof(blocks) = 'array'),
  plan_id uuid references public.plans,
  note text check (char_length(note) <= 300),
  tt text check (char_length(tt) <= 20),   -- the timetable entry it came from, such as 2026-11-02#0
  check ((type = 'run') = (row_limit is null)),
  check (type = 'erg' or blocks = '[]'),
  check (type = 'weights' or plan_id is null)
);
create index on public.sessions (day);

create table public.signups (
  session_id uuid not null references public.sessions on delete cascade,
  member uuid not null references public.profiles,
  bike boolean not null default false,
  seq bigint generated always as identity,   -- join order, kept when switching between rowing and bike
  primary key (session_id, member)
);
create index on public.signups (member);

create table public.timetables (
  month date primary key check (extract(day from month) = 1),
  source text not null default '',
  days jsonb not null check (jsonb_typeof(days) = 'object'),
  uploaded_at timestamptz not null default now()
);

-- Reading
alter table public.profiles enable row level security;
alter table public.plans enable row level security;
alter table public.sessions enable row level security;
alter table public.signups enable row level security;
alter table public.timetables enable row level security;
create policy "members read" on public.profiles for select to authenticated using (true);
create policy "members read" on public.plans for select to authenticated using (true);
create policy "members read" on public.sessions for select to authenticated using (true);
create policy "members read" on public.signups for select to authenticated using (true);
create policy "members read" on public.timetables for select to authenticated using (true);
revoke all on public.profiles, public.plans, public.sessions, public.signups, public.timetables from anon, authenticated;
grant select on public.plans, public.sessions, public.signups, public.timetables to authenticated;
grant select (id, name, role, removed_at) on public.profiles to authenticated;   -- members see names only, never usernames

-- Helpers
create function public.dublin_today() returns date language sql stable
as $$ select (now() at time zone 'Europe/Dublin')::date $$;

create function public.is_admin() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and removed_at is null) $$;

-- A new login gets a member profile. The username is the part of the made-up address before the @.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.email not like '%@users.ulrc.invalid' then raise exception 'Sign up with a username, not an email address.'; end if;
  insert into public.profiles (id, name, username, admin_requested)
  values (new.id, trim(new.raw_user_meta_data ->> 'name'), split_part(new.email, '@', 1),
          coalesce((new.raw_user_meta_data ->> 'admin_request')::boolean, false));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- The club always keeps at least one admin, whatever makes the change.
create function public.keep_an_admin() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'admin' and old.removed_at is null
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.removed_at is not null)
     and not exists (select 1 from public.profiles where role = 'admin' and removed_at is null and id <> old.id) then
    raise exception 'The club must always have at least one admin.';
  end if;
  return coalesce(new, old);
end $$;
create trigger keep_an_admin before update or delete on public.profiles for each row execute function public.keep_an_admin();

-- Member actions. Each returns null on success, or the reason it was refused.
-- Locking the member's profile, then the session, makes two clicks at the same moment happen one after the other,
-- so only one person gets the last place, and nobody ends up in two morning sessions.
create function public.lock_session(p_session uuid) returns text language plpgsql security definer set search_path = ''
as $$
declare v_day date;
begin
  perform 1 from public.profiles where id = auth.uid() and removed_at is null for update;
  if not found then return 'Please sign in again.'; end if;
  select day into v_day from public.sessions where id = p_session for update;
  if not found then return 'That session no longer exists.'; end if;
  if v_day < public.dublin_today() then return 'That session has finished.'; end if;
  return null;
end $$;

create function public.counts(p_session uuid, out rowing int, out bikes int) language sql stable security definer set search_path = ''
as $$ select (count(*) filter (where not bike))::int, (count(*) filter (where bike))::int from public.signups where session_id = p_session $$;

create function public.join_session(p_session uuid, p_bike boolean default false) returns text language plpgsql security definer set search_path = ''
as $$
declare s public.sessions; err text; c record;
begin
  err := public.lock_session(p_session);
  if err is not null then return err; end if;
  select * into s from public.sessions where id = p_session;
  if exists (select 1 from public.signups where session_id = s.id and member = auth.uid()) then return 'Already signed up.'; end if;
  if s.type <> 'run' and exists (select 1 from public.signups g join public.sessions o on o.id = g.session_id
      where g.member = auth.uid() and o.id <> s.id and o.type <> 'run' and o.day = s.day and o.period = s.period) then
    return format('You can only be in one %s session at a time.', s.period);   -- runs don't count
  end if;
  select * into c from public.counts(s.id);
  if p_bike then
    if s.type <> 'erg' then return 'Only erg sessions have on bike.'; end if;
    if c.bikes >= 4 then return 'Bikes full'; end if;   -- 4 bike places per erg session, on top of the rowing limit
  elsif s.type <> 'run' and c.rowing >= s.row_limit then return 'Session full';   -- on bike stays open when full
  end if;
  insert into public.signups (session_id, member, bike) values (s.id, auth.uid(), p_bike);
  return null;
end $$;

create function public.leave_session(p_session uuid) returns text language plpgsql security definer set search_path = ''
as $$
declare s public.sessions; err text;
begin
  err := public.lock_session(p_session);
  if err is not null then return err; end if;
  select * into s from public.sessions where id = p_session;
  delete from public.signups where session_id = s.id and member = auth.uid();
  return null;
end $$;

create function public.toggle_bike(p_session uuid) returns text language plpgsql security definer set search_path = ''
as $$
declare s public.sessions; err text; on_bike boolean; c record;
begin
  err := public.lock_session(p_session);
  if err is not null then return err; end if;
  select * into s from public.sessions where id = p_session;
  select bike into on_bike from public.signups where session_id = s.id and member = auth.uid();
  if not found or s.type <> 'erg' then return 'Not available.'; end if;
  select * into c from public.counts(s.id);
  if on_bike and c.rowing >= s.row_limit then return 'Session full'; end if;
  if not on_bike and c.bikes >= 4 then return 'Bikes full'; end if;
  update public.signups set bike = not on_bike where session_id = s.id and member = auth.uid();   -- keeps the place in the join order
  return null;
end $$;

-- Admin actions
create function public.admin_remove_signup(p_session uuid, p_member uuid) returns text language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  delete from public.signups where session_id = p_session and member = p_member;
  return null;
end $$;

-- p is { date: 'YYYY-MM-DD', time: 'HH:MM', type, limit?, blocks?, planId?, note?, tt? }, already tidied by the app; this checks it again.
create function public.save_session(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path = ''
as $$
declare v_day date; v_time text := p ->> 'time'; v_type text := p ->> 'type'; v_limit int; v_blocks jsonb := '[]';
  v_plan uuid; v_note text := nullif(trim(p ->> 'note'), ''); v_tt text := nullif(p ->> 'tt', ''); cur public.sessions;
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  if p_id is not null then
    select * into cur from public.sessions where id = p_id for update;
    if not found then return 'That session no longer exists.'; end if;
  end if;
  begin v_day := (p ->> 'date')::date; exception when others then v_day := null; end;
  if v_day is null then return 'Pick a date.'; end if;
  if v_time is null or v_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return 'Enter the start time as HH:MM or HH.MM, 24-hour, for example 17:00 or 17.00.'; end if;
  if v_type is null or v_type not in ('erg', 'weights', 'run') then return 'Choose a type.'; end if;
  if v_type <> 'run' then
    if p ->> 'limit' is null then v_limit := 20;
    elsif p ->> 'limit' ~ '^[0-9]{1,6}$' and (p ->> 'limit')::int >= 1 then v_limit := (p ->> 'limit')::int;
    else return 'The limit must be a whole number, 1 or more.';
    end if;
  end if;
  if v_type = 'erg' and p ? 'blocks' then
    v_blocks := p -> 'blocks';
    if jsonb_typeof(v_blocks) <> 'array' or jsonb_array_length(v_blocks) > 20 or exists (
      select 1 from jsonb_array_elements(v_blocks) b where jsonb_typeof(b) <> 'object' or exists (
        select 1 from jsonb_each(b) e where e.key not in ('n', 'piece', 'rest', 'rate', 'notes') or jsonb_typeof(e.value) <> 'string'
          or char_length(e.value #>> '{}') > case e.key when 'n' then 20 when 'notes' then 300 else 40 end)) then
      return 'The pieces could not be saved. Check them and try again.';
    end if;
  end if;
  if v_type = 'weights' and nullif(p ->> 'planId', '') is not null then
    begin v_plan := (p ->> 'planId')::uuid; exception when others then v_plan := null; end;
    if not exists (select 1 from public.plans where id = v_plan and (not deleted or v_plan is not distinct from cur.plan_id)) then
      return 'That plan can no longer be picked.';   -- a deleted plan stays only on a session that already has it
    end if;
  end if;
  if char_length(v_note) > 300 then return 'The note can be up to 300 characters.'; end if;
  if char_length(v_tt) > 20 then v_tt := null; end if;
  if p_id is null then
    insert into public.sessions (day, start_time, type, row_limit, blocks, plan_id, note, tt) values (v_day, v_time, v_type, v_limit, v_blocks, v_plan, v_note, v_tt);
  else
    update public.sessions set day = v_day, start_time = v_time, type = v_type, row_limit = v_limit, blocks = v_blocks, plan_id = v_plan,
      note = v_note, tt = coalesce(v_tt, tt) where id = p_id;   -- editing keeps the sign-ups; lowering the limit removes no one
    if v_type <> 'erg' then update public.signups set bike = false where session_id = p_id; end if;
  end if;
  return null;
end $$;

create function public.delete_session(p_id uuid) returns text language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  delete from public.sessions where id = p_id;
  return null;
end $$;

-- p is a list of { id?, name, exercises: [{ name, sets, reps, notes? }] }. All are checked before any is saved.
create function public.save_plans(p jsonb) returns text language plpgsql security definer set search_path = ''
as $$
declare x jsonb;
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 20 then return 'Add at least one plan.'; end if;
  for x in select * from jsonb_array_elements(p) loop
    if char_length(trim(coalesce(x ->> 'name', ''))) not between 1 and 60 then return 'Give the plan a name.'; end if;
    if jsonb_typeof(x -> 'exercises') is distinct from 'array' or jsonb_array_length(x -> 'exercises') not between 1 and 50 then return 'Add at least one exercise.'; end if;
    if exists (select 1 from jsonb_array_elements(x -> 'exercises') e where char_length(trim(coalesce(e ->> 'name', ''))) not between 1 and 60) then return 'Each exercise needs a name.'; end if;
    if exists (select 1 from jsonb_array_elements(x -> 'exercises') e where jsonb_typeof(e) <> 'object'
        or char_length(e ->> 'sets') > 10 or char_length(e ->> 'reps') > 20 or char_length(e ->> 'notes') > 150) then
      return 'An exercise is too long. Shorten it and try again.';
    end if;
    if x ->> 'id' is not null and not exists (select 1 from public.plans where id::text = x ->> 'id' and not deleted) then return 'That plan no longer exists.'; end if;
  end loop;
  for x in select * from jsonb_array_elements(p) loop
    if x ->> 'id' is not null then update public.plans set name = trim(x ->> 'name'), exercises = x -> 'exercises' where id::text = x ->> 'id';   -- sessions using it see the change
    else insert into public.plans (name, exercises) values (trim(x ->> 'name'), x -> 'exercises');
    end if;
  end loop;
  return null;
end $$;

create function public.delete_plan(p_id uuid) returns text language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  update public.plans set deleted = true where id = p_id;
  return null;
end $$;

-- Users and roles. Locking every admin first makes role changes happen one at a time,
-- so two admins can't demote each other at the same moment and leave the club with none.
create function public.lock_admins() returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.profiles where role = 'admin' and removed_at is null for update;
  return public.is_admin();
end $$;

create function public.set_role(p_user uuid, p_role text) returns text language plpgsql security definer set search_path = ''
as $$
begin
  if not public.lock_admins() then return 'Only admins can do that.'; end if;
  if p_role not in ('member', 'admin') then return 'Choose member or admin.'; end if;
  update public.profiles set role = p_role, admin_requested = false where id = p_user and removed_at is null;
  if not found then return 'That account no longer exists.'; end if;
  return null;
exception when raise_exception then return sqlerrm;
end $$;

create function public.decide_admin_request(p_user uuid, p_approve boolean) returns text language plpgsql security definer set search_path = ''
as $$
begin
  if not public.lock_admins() then return 'Only admins can do that.'; end if;
  update public.profiles set admin_requested = false, role = case when p_approve then 'admin' else role end
    where id = p_user and admin_requested and removed_at is null;
  if not found then return 'There is no request to decide.'; end if;
  return null;
end $$;

create function public.admin_users() returns table (id uuid, name text, username text, role text, admin_requested boolean, removed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then return; end if;
  return query select u.id, u.name, u.username, u.role, u.admin_requested, u.removed_at from public.profiles u order by u.name;
end $$;

-- Only signed-in members can call the actions; the helpers and triggers are not callable at all.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.join_session, public.leave_session, public.toggle_bike, public.admin_remove_signup,
  public.save_session, public.delete_session, public.save_plans, public.delete_plan,
  public.set_role, public.decide_admin_request, public.admin_users, public.dublin_today to authenticated;

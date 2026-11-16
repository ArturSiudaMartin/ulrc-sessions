-- The mileage tracker: after an erg or run session has started, someone signed up to it can say how far they went (and on what),
-- and the server function "tracker" adds it to their tab of the squad's Google Sheet. For now: admins in the men's squad only.
-- Each entry remembers what it put in the sheet (sheet_km, sheet_mins, in which half of the day), so an edit or removal
-- takes exactly that off again. The session's day and time are kept on the entry, so it still works if the session is deleted.
create table public.tracker_entries (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references public.profiles on delete cascade,
  session_id uuid references public.sessions on delete set null,
  day date not null,
  start_time text not null,
  kind text not null check (kind in ('erg', 'bike', 'run')),
  metres int not null check (metres between 1 and 100000),
  seconds int check (seconds between 1 and 86400),
  removed boolean not null default false,       -- taken off: the function takes it out of the sheet, then deletes the entry
  sheet_half smallint check (sheet_half in (0, 1)),   -- what is in the sheet now from this entry (null: nothing yet)
  sheet_km numeric, sheet_mins numeric, mins_half smallint check (mins_half in (0, 1)),
  error text,                                   -- why the sheet couldn't be updated, until it is
  busy_at timestamptz,                          -- the function is writing it (so two at once can't add it twice)
  updated_at timestamptz not null default now(),
  unique (member, session_id)
);
alter table public.tracker_entries enable row level security;
create policy "own entries" on public.tracker_entries for select to authenticated using (member = auth.uid());

-- p_kind: erg sessions take erg or bike; runs take run, erg or bike. p_seconds: the time, or null.
create function public.save_tracker_entry(p_session uuid, p_kind text, p_metres int, p_seconds int) returns text
language plpgsql security definer set search_path = ''
as $$
declare s public.sessions; now_dublin timestamp := now() at time zone 'Europe/Dublin';
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and squad = 'men' and removed_at is null) then
    return 'The tracker is only for the men''s squad admins for now.';
  end if;
  select * into s from public.sessions where id = p_session;
  if not found then return 'That session no longer exists.'; end if;
  if s.type not in ('erg', 'run') then return 'Only erg and run sessions go in the tracker.'; end if;
  if not exists (select 1 from public.signups where session_id = s.id and member = auth.uid()) then return 'You are not signed up to that session.'; end if;
  if s.day + s.start_time::time > now_dublin then return 'You can add to the tracker once the session has started.'; end if;
  if p_kind is null or not (p_kind = any (case s.type when 'erg' then array['erg', 'bike'] else array['run', 'erg', 'bike'] end)) then
    return case s.type when 'erg' then 'Choose Erg or Bike.' else 'Choose Run, Erg or Bike.' end;
  end if;
  if p_metres is null or p_metres not between 1 and 100000 then return 'Enter the distance in metres, up to 100000.'; end if;
  if p_seconds is not null and p_seconds not between 1 and 86400 then return 'Enter a time under 24 hours.'; end if;
  insert into public.tracker_entries (member, session_id, day, start_time, kind, metres, seconds)
    values (auth.uid(), s.id, s.day, s.start_time, p_kind, p_metres, p_seconds)
  on conflict (member, session_id) do update set kind = excluded.kind, metres = excluded.metres, seconds = excluded.seconds,
    removed = false, updated_at = now();
  return null;
end $$;

-- Taken off: the function then takes it out of the sheet. If nothing of it is in the sheet, it goes at once.
create function public.remove_tracker_entry(p_session uuid) returns text language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.tracker_entries where member = auth.uid() and session_id = p_session and sheet_km is null and sheet_mins is null;
  update public.tracker_entries set removed = true, updated_at = now() where member = auth.uid() and session_id = p_session;
  return null;
end $$;

revoke execute on function public.save_tracker_entry, public.remove_tracker_entry from public, anon, authenticated;
grant execute on function public.save_tracker_entry, public.remove_tracker_entry to authenticated;

-- The tracker takes any erg or run session you're signed up to, whether it has happened yet or not (it used to wait until the session had started).
create or replace function public.save_tracker_entry(p_session uuid, p_kind text, p_metres int, p_seconds int) returns text
language plpgsql security definer set search_path = ''
as $$
declare s public.sessions;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and squad = 'men' and removed_at is null) then
    return 'The tracker is only for the men''s squad admins for now.';
  end if;
  select * into s from public.sessions where id = p_session;
  if not found then return 'That session no longer exists.'; end if;
  if s.type not in ('erg', 'run') then return 'Only erg and run sessions go in the tracker.'; end if;
  if not exists (select 1 from public.signups where session_id = s.id and member = auth.uid()) then return 'You are not signed up to that session.'; end if;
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

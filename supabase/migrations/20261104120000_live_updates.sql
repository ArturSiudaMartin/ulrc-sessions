-- Live updates: the app listens for changes to sessions, sign-ups, plans and timetables, so pages update without reloading.
-- The read rules still apply: only signed-in members hear about changes. Names (profiles) are not sent; the app reloads them.
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
  foreach t in array array['sessions', 'signups', 'plans', 'timetables'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

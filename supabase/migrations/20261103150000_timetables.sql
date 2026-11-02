-- Saving and deleting a month's training timetable. Several months are kept; saving a month again replaces it.
-- p_days is { 'YYYY-MM-DD': [{ type, label, blocks?, plan?, note? }] }, already checked by the admin in the app; this checks it again.
create function public.save_timetable(p_month date, p_source text, p_days jsonb) returns text language plpgsql security definer set search_path = ''
as $$
declare d record; e jsonb;
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  if p_month is null or extract(day from p_month) <> 1 then return 'Pick the month and year.'; end if;
  if jsonb_typeof(p_days) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_days)) not between 1 and 62 then return 'The timetable has no days in it.'; end if;
  for d in select * from jsonb_each(p_days) loop
    if d.key !~ '^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(d.value) <> 'array' or jsonb_array_length(d.value) > 6 then return 'A day in the timetable could not be read.'; end if;
    for e in select * from jsonb_array_elements(d.value) loop
      if jsonb_typeof(e) <> 'object' or e ->> 'type' is null or e ->> 'type' not in ('erg', 'weights', 'run')
         or char_length(coalesce(e ->> 'label', '')) not between 1 and 40 or char_length(e ->> 'note') > 300 or char_length(e ->> 'plan') > 60
         or (e ? 'blocks' and (jsonb_typeof(e -> 'blocks') <> 'array' or jsonb_array_length(e -> 'blocks') > 20 or char_length((e -> 'blocks')::text) > 2000)) then
        return format('Check %s: each session needs a type and a name, up to 40 characters.', to_char(d.key::date, 'DD/MM/YYYY'));
      end if;
    end loop;
  end loop;
  insert into public.timetables (month, source, days) values (p_month, left(coalesce(p_source, ''), 100), p_days)
    on conflict (month) do update set source = excluded.source, days = excluded.days, uploaded_at = now();
  return null;
end $$;

create function public.delete_timetable(p_month date) returns text language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  delete from public.timetables where month = p_month;
  return null;
end $$;

revoke execute on function public.save_timetable, public.delete_timetable from public, anon;
grant execute on function public.save_timetable, public.delete_timetable to authenticated;

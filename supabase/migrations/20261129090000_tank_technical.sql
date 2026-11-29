-- A new session type, Tank Technical ('tank'): it has a limit like erg and weights (8 unless set), and like a run it doesn't count
-- towards "one session per time slot", so anyone can join it whatever else they're in at that time (and still join another).

alter table public.sessions drop constraint sessions_type_check;
alter table public.sessions add constraint sessions_type_check check (type in ('erg', 'weights', 'run', 'tank'));

CREATE OR REPLACE FUNCTION public.join_session(p_session uuid, p_bike boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.sessions; err text; c record;
begin
  err := public.lock_session(p_session);
  if err is not null then return err; end if;
  select * into s from public.sessions where id = p_session;
  if exists (select 1 from public.signups where session_id = s.id and member = auth.uid()) then return 'Already signed up.'; end if;
  if s.type not in ('run', 'tank') and exists (select 1 from public.signups g join public.sessions o on o.id = g.session_id
      where g.member = auth.uid() and o.id <> s.id and o.type not in ('run', 'tank') and o.day = s.day and o.period = s.period) then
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
end $function$;

CREATE OR REPLACE FUNCTION public.admin_add_signup(p_session uuid, p_member uuid, p_bike boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.sessions; err text; c record; who text;
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  err := public.lock_session(p_session);
  if err is not null then return err; end if;
  select name into who from public.profiles where id = p_member and removed_at is null for update;
  if not found then return 'That person no longer has an account.'; end if;
  select * into s from public.sessions where id = p_session;
  if exists (select 1 from public.signups where session_id = s.id and member = p_member) then return format('%s is already signed up.', who); end if;
  if s.type not in ('run', 'tank') and exists (select 1 from public.signups g join public.sessions o on o.id = g.session_id
      where g.member = p_member and o.id <> s.id and o.type not in ('run', 'tank') and o.day = s.day and o.period = s.period) then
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
end $function$;

CREATE OR REPLACE FUNCTION public.save_session(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if v_type is null or v_type not in ('erg', 'weights', 'run', 'tank') then return 'Choose a type.'; end if;
  if v_type <> 'run' then
    if p ->> 'limit' is null then v_limit := case v_type when 'tank' then 8 else 20 end;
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
  perform pg_advisory_xact_lock(hashtext('save_session ' || v_day));
  if exists (select 1 from public.sessions where day = v_day and start_time = v_time and type = v_type and id is distinct from p_id) then
    return 'There is already ' || case v_type when 'erg' then 'an ' else 'a ' end || initcap(v_type) || ' session at ' || v_time || ' that day. Pick another start time.';
  end if;
  if p_id is null then
    insert into public.sessions (day, start_time, type, row_limit, blocks, plan_id, note, tt) values (v_day, v_time, v_type, v_limit, v_blocks, v_plan, v_note, v_tt);
  else
    update public.sessions set day = v_day, start_time = v_time, type = v_type, row_limit = v_limit, blocks = v_blocks, plan_id = v_plan,
      note = v_note, tt = coalesce(v_tt, tt) where id = p_id;   -- editing keeps the sign-ups; lowering the limit removes no one
    if v_type <> 'erg' then update public.signups set bike = false where session_id = p_id; end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.save_timetable(p_month date, p_source text, p_days jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d record; e jsonb;
begin
  if not public.is_admin() then return 'Only admins can do that.'; end if;
  if p_month is null or extract(day from p_month) <> 1 then return 'Pick the month and year.'; end if;
  if jsonb_typeof(p_days) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_days)) not between 1 and 62 then return 'The timetable has no days in it.'; end if;
  for d in select * from jsonb_each(p_days) loop
    if d.key !~ '^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(d.value) <> 'array' or jsonb_array_length(d.value) > 6 then return 'A day in the timetable could not be read.'; end if;
    for e in select * from jsonb_array_elements(d.value) loop
      if jsonb_typeof(e) <> 'object' or e ->> 'type' is null or e ->> 'type' not in ('erg', 'weights', 'run', 'tank')
         or char_length(coalesce(e ->> 'label', '')) not between 1 and 40 or char_length(e ->> 'note') > 300 or char_length(e ->> 'plan') > 60
         or (e ? 'blocks' and (jsonb_typeof(e -> 'blocks') <> 'array' or jsonb_array_length(e -> 'blocks') > 20 or char_length((e -> 'blocks')::text) > 2000)) then
        return format('Check %s: each session needs a type and a name, up to 40 characters.', to_char(d.key::date, 'DD/MM/YYYY'));
      end if;
    end loop;
  end loop;
  insert into public.timetables (month, source, days) values (p_month, left(coalesce(p_source, ''), 100), p_days)
    on conflict (month) do update set source = excluded.source, days = excluded.days, uploaded_at = now();
  return null;
end $function$;

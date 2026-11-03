-- The same session can run more than once a day, but not twice at the same time: no two sessions share a date, start time and type.
-- save_session as before, plus that check. A lock on the day stops two admins saving the same one at the same moment.
create or replace function public.save_session(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path = ''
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
end $$;

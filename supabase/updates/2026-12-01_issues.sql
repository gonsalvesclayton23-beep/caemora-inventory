-- Update for the live project (1 Dec 2026): FLG-05 one Issues tab; an admin can turn any warning into a to-do.
-- Run AFTER 2026-12-01_owners_and_costs_inr.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says "function assign_flag(bigint, uuid, text) already exists", it has already been applied: nothing to do.
-- Adds one function; nothing in the data changes.

-- FLG-05: Flags and Cases are one "Issues" tab. An admin can turn any open warning into a to-do (a case) for someone,
-- even a type that doesn't create cases by itself (e.g. "Courier changed"). Same rules as other cases: money warnings only
-- go to an admin; it is due in the usual working days; it closes by itself when the warning clears.
create function assign_flag(p_flag bigint, p_to uuid, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare f flags; r case_rules; ok boolean; cid bigint; label text;
begin
  if not is_admin() then raise exception 'Only an admin can assign a warning.' using errcode = 'P0001'; end if;
  select * into f from flags where id = p_flag;
  if not found then raise exception 'Warning not found.' using errcode = 'P0001'; end if;
  if f.status = 'resolved' then raise exception 'This warning is already resolved.' using errcode = 'P0001'; end if;
  if exists (select 1 from cases where flag_id = f.id and status <> 'resolved') then
    raise exception 'This is already a to-do: open it to reassign.' using errcode = 'P0001';
  end if;
  select * into r from case_rules where rule = f.rule;
  ok := coalesce(r.staff_ok, true) and entity_staff_ok(f.entity_type);
  if not can_take_case(p_to, ok) then
    raise exception '%', case when ok then 'Choose an active admin or India team member.'
                              else 'This is about payments or money, so it can only go to an admin.' end using errcode = 'P0001';
  end if;
  label := coalesce(r.label, f.rule);
  insert into cases (flag_id, rule, entity_type, entity_id, title, staff_ok, assigned_to, shared, due_on)
  values (f.id, f.rule, f.entity_type, f.entity_id, f.message, ok, p_to, false, add_working_days(london_today(), setting_num('case_due_working_days', 3)::int))
  returning id into cid;
  insert into case_events (case_id, by, kind, to_user, note)
  values (cid, auth.uid(), 'created', p_to, 'Assigned from the "' || label || '" warning' || coalesce(': ' || nullif(btrim(coalesce(p_note, '')), ''), ''));
  return cid;
end $$;
grant execute on function assign_flag(bigint, uuid, text) to authenticated;

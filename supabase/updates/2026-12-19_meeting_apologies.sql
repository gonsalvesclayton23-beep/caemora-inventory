-- CIMS update, 19 Dec 2026: "I can't make it" on the Agenda tab, with when it was marked (AGD-09).
-- Run after 2026-12-18_meeting_notes.sql. Paste all of this into Supabase -> SQL Editor -> New query and Run, once.

-- 19 Dec 2026: AGD-09 "I can't make it": a colleague marks themselves unavailable for a meeting. When they marked it is
-- recorded by the database (not typed), and anything marked less than 24 hours before the meeting starts is late notice.
-- A meeting with no start time is taken to start at 09:00 UK time.

create table meeting_apologies (
  id          bigint generated always as identity primary key,
  meeting_id  bigint not null references meetings (id) on delete cascade,
  person_id   uuid not null references profiles (id) default auth.uid(),
  reason      text,
  marked_at   timestamptz not null default now(),
  marked_by   uuid references profiles (id) default auth.uid(),
  unique (meeting_id, person_id)
);
-- the time is always the database's own clock; changing the reason later keeps the time it was first marked
create function meeting_apology_touch() returns trigger language plpgsql set search_path = public as $$
declare d date;
begin
  select meets_on into d from meetings where id = coalesce(new.meeting_id, old.meeting_id);
  if d < (now() at time zone 'Europe/London')::date and not is_admin() then
    raise exception 'This meeting has taken place: who could not make it can''t be changed';
  end if;
  if tg_op = 'INSERT' then
    new.marked_at := now(); new.marked_by := coalesce(auth.uid(), new.marked_by);
  elsif tg_op = 'UPDATE' then
    new.marked_at := old.marked_at; new.marked_by := old.marked_by; new.person_id := old.person_id; new.meeting_id := old.meeting_id;
  end if;
  return coalesce(new, old);
end $$;
create trigger a_meeting_apology before insert or update or delete on meeting_apologies for each row execute function meeting_apology_touch();
alter table meeting_apologies enable row level security;
create policy read_all on meeting_apologies for select to authenticated using (is_active_user());
-- your own; admins for anyone (e.g. someone who phoned in)
create policy own_insert on meeting_apologies for insert to authenticated with check (is_active_user() and (person_id = auth.uid() or is_admin()));
create policy own_update on meeting_apologies for update to authenticated using (person_id = auth.uid() or is_admin()) with check (person_id = auth.uid() or is_admin());
create policy own_delete on meeting_apologies for delete to authenticated using (person_id = auth.uid() or is_admin());
grant select, insert, update, delete on meeting_apologies to authenticated;
create trigger z_audit after insert or update or delete on meeting_apologies for each row execute function write_audit();

-- when the meeting starts (UK time), and so the 24-hour deadline
create function meeting_starts(p_meets_on date, p_starts_at time) returns timestamptz language sql immutable as $$
  select (p_meets_on + coalesce(p_starts_at, time '09:00')) at time zone 'Europe/London'
$$;

create view v_meeting_apologies with (security_invoker = true) as
select a.id, a.meeting_id, a.person_id, person_name(a.person_id) as person_name, a.reason, a.marked_at,
       a.marked_by, person_name(a.marked_by) as marked_by_name,
       meeting_starts(m.meets_on, m.starts_at) as meeting_starts,
       meeting_starts(m.meets_on, m.starts_at) - interval '24 hours' as deadline,
       a.marked_at > meeting_starts(m.meets_on, m.starts_at) - interval '24 hours' as late
  from meeting_apologies a join meetings m on m.id = a.meeting_id;
grant select on v_meeting_apologies to authenticated;

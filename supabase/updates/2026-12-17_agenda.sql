-- CIMS update, 17 Dec 2026: the Agenda tab (AGD-01..AGD-04).
-- Paste all of this into Supabase -> SQL Editor -> New query and Run, once.

-- 17 Dec 2026: AGD-01..AGD-04 the Agenda tab: the Caemora Group core meeting (about once a month) and its agenda.
-- Everyone signed in puts their own topics on the next meeting's agenda, with the time they need; admins change the date.

create table meetings (
  id          bigint generated always as identity primary key,
  title       text not null default 'Caemora Group core meeting',
  meets_on    date not null constraint meetings_meets_on_key unique,
  starts_at   time,
  created_by  uuid references profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);
alter table meetings enable row level security;
create policy read_all on meetings for select to authenticated using (is_active_user());
create policy admin_insert on meetings for insert to authenticated with check (is_admin());
create policy admin_update on meetings for update to authenticated using (is_admin()) with check (is_admin());
create policy admin_delete on meetings for delete to authenticated using (is_admin());
grant select, insert, update, delete on meetings to authenticated;
create trigger z_audit after insert or update or delete on meetings for each row execute function write_audit();

-- AGD-04 AC2: a meeting's date can't be moved into the past
create function meeting_date_check() returns trigger language plpgsql set search_path = public as $$
begin
  if new.meets_on < (now() at time zone 'Europe/London')::date and (tg_op = 'INSERT' or new.meets_on is distinct from old.meets_on) then
    raise exception 'The meeting date can''t be in the past';
  end if;
  return new;
end $$;
create trigger a_meeting_date before insert or update on meetings for each row execute function meeting_date_check();

create table agenda_items (
  id           bigint generated always as identity primary key,
  meeting_id   bigint not null references meetings (id) on delete cascade,
  person_id    uuid not null references profiles (id) default auth.uid(),
  topic        text not null constraint agenda_items_topic_check check (btrim(topic) <> ''),
  minutes      integer not null constraint agenda_items_minutes_check check (minutes between 1 and 120),
  notes        text,
  created_by   uuid references profiles (id) default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz
);
create index agenda_items_meeting on agenda_items (meeting_id, id);
alter table agenda_items enable row level security;
create policy read_all on agenda_items for select to authenticated using (is_active_user());
-- AGD-02/AGD-03: everyone adds and changes their own topics; admins anyone's
create policy own_insert on agenda_items for insert to authenticated with check (is_active_user() and (person_id = auth.uid() or is_admin()));
create policy own_update on agenda_items for update to authenticated using (person_id = auth.uid() or is_admin()) with check (person_id = auth.uid() or is_admin());
create policy own_delete on agenda_items for delete to authenticated using (person_id = auth.uid() or is_admin());
grant select, insert, update, delete on agenda_items to authenticated;
create trigger z_audit after insert or update or delete on agenda_items for each row execute function write_audit();

-- AGD-03 AC2: once the meeting day has passed its agenda is kept as it was (admins can still correct it)
create function agenda_item_check() returns trigger language plpgsql set search_path = public as $$
declare d date;
begin
  select meets_on into d from meetings where id = coalesce(new.meeting_id, old.meeting_id);
  if d < (now() at time zone 'Europe/London')::date and not is_admin() then
    raise exception 'This meeting has taken place: its agenda can''t be changed';
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return coalesce(new, old);
end $$;
create trigger a_agenda_item before insert or update or delete on agenda_items for each row execute function agenda_item_check();

-- AGD-04 AC1: the next meeting (today or later). If none is set, it is made one month after the last meeting (rolled on to
-- today or later), or, with no meetings yet, on the first Monday of next month. Anyone signed in can call it.
create function next_meeting() returns bigint language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Europe/London')::date; v_id bigint; last date; d date;
begin
  if not is_active_user() then raise exception 'Not signed in'; end if;
  select id into v_id from meetings where meets_on >= today order by meets_on limit 1;
  if v_id is not null then return v_id; end if;
  select max(meets_on) into last from meetings;
  if last is null then
    d := (date_trunc('month', today) + interval '1 month')::date;
    d := d + ((8 - extract(isodow from d)::int) % 7);
  else
    d := last;
    while d < today loop d := (d + interval '1 month')::date; end loop;
  end if;
  insert into meetings (meets_on) values (d) on conflict (meets_on) do nothing returning id into v_id;
  if v_id is null then select id into v_id from meetings where meets_on = d; end if;
  return v_id;
end $$;
grant execute on function next_meeting() to authenticated;

create view v_agenda_items with (security_invoker = true) as
select a.id, a.meeting_id, a.person_id, person_name(a.person_id) as person_name, a.topic, a.minutes, a.notes,
       a.created_by, a.created_at, a.updated_at
  from agenda_items a;
grant select on v_agenda_items to authenticated;

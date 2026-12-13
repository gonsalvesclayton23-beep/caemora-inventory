-- CIMS update, 18 Dec 2026: meeting notes and action items on the Agenda tab (AGD-05..AGD-08).
-- Run after 2026-12-17_agenda.sql. Paste all of this into Supabase -> SQL Editor -> New query and Run, once.

-- 18 Dec 2026: AGD-05..AGD-08 meeting notes and action items on the Agenda tab, so what was said and agreed at each
-- Caemora Group core meeting is kept, and open actions are followed up until done.

-- AGD-08: an admin can record a meeting that has already been held (to keep its notes and actions); moving a meeting's
-- date into the past is still refused (AGD-04 AC2)
create or replace function meeting_date_check() returns trigger language plpgsql set search_path = public as $$
begin
  if new.meets_on < (now() at time zone 'Europe/London')::date
     and (tg_op = 'UPDATE' and new.meets_on is distinct from old.meets_on) then
    raise exception 'The meeting date can''t be in the past';
  end if;
  if tg_op = 'INSERT' and new.meets_on < (now() at time zone 'Europe/London')::date and not is_admin() then
    raise exception 'The meeting date can''t be in the past';
  end if;
  return new;
end $$;

-- AGD-05: one set of notes per meeting; anyone signed in writes them; who saved them last and when is kept
create table meeting_notes (
  meeting_id  bigint primary key references meetings (id) on delete cascade,
  notes       text not null default '',
  updated_by  uuid references profiles (id) default auth.uid(),
  updated_at  timestamptz not null default now()
);
create function meeting_notes_touch() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;
create trigger b_meeting_notes before insert or update on meeting_notes for each row execute function meeting_notes_touch();
alter table meeting_notes enable row level security;
create policy read_all on meeting_notes for select to authenticated using (is_active_user());
create policy active_insert on meeting_notes for insert to authenticated with check (is_active_user());
create policy active_update on meeting_notes for update to authenticated using (is_active_user()) with check (is_active_user());
create policy admin_delete on meeting_notes for delete to authenticated using (is_admin());
grant select, insert, update, delete on meeting_notes to authenticated;
create trigger z_audit after insert or update or delete on meeting_notes for each row execute function write_audit();

-- AGD-06: action items agreed at a meeting: what, who, by when, done
create table meeting_actions (
  id          bigint generated always as identity primary key,
  meeting_id  bigint not null references meetings (id) on delete cascade,
  action      text not null constraint meeting_actions_action_check check (btrim(action) <> ''),
  owner_id    uuid not null references profiles (id),
  due_on      date,
  done_at     timestamptz,
  done_by     uuid references profiles (id),
  created_by  uuid references profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create index meeting_actions_open on meeting_actions (due_on) where done_at is null;
create function meeting_action_touch() returns trigger language plpgsql set search_path = public as $$
begin
  if new.done_at is null then new.done_by := null;
  elsif tg_op = 'INSERT' or old.done_at is null then new.done_by := auth.uid();
  end if;
  return new;
end $$;
create trigger b_meeting_action before insert or update on meeting_actions for each row execute function meeting_action_touch();
alter table meeting_actions enable row level security;
create policy read_all on meeting_actions for select to authenticated using (is_active_user());
create policy active_insert on meeting_actions for insert to authenticated with check (is_active_user());
-- the owner, whoever added it, or an admin changes it or marks it done; whoever added it or an admin removes it
create policy owner_update on meeting_actions for update to authenticated
  using (owner_id = auth.uid() or created_by = auth.uid() or is_admin()) with check (is_active_user());
create policy creator_delete on meeting_actions for delete to authenticated using (created_by = auth.uid() or is_admin());
grant select, insert, update, delete on meeting_actions to authenticated;
create trigger z_audit after insert or update or delete on meeting_actions for each row execute function write_audit();

create view v_meeting_actions with (security_invoker = true) as
select a.id, a.meeting_id, m.meets_on, a.action, a.owner_id, person_name(a.owner_id) as owner_name, a.due_on,
       a.done_at, a.done_by, person_name(a.done_by) as done_by_name, a.created_by, person_name(a.created_by) as created_by_name, a.created_at
  from meeting_actions a join meetings m on m.id = a.meeting_id;
grant select on v_meeting_actions to authenticated;

create view v_meeting_notes with (security_invoker = true) as
select n.meeting_id, n.notes, n.updated_by, person_name(n.updated_by) as updated_by_name, n.updated_at from meeting_notes n;
grant select on v_meeting_notes to authenticated;

-- AGD-06 AC1: the people an action can be given to (every active login), for everyone signed in
create function meeting_people() returns table (id uuid, name text) language sql stable security definer set search_path = public as $$
  select p.id, person_name(p.id) from profiles p where p.active and is_active_user() order by 2
$$;
grant execute on function meeting_people() to authenticated;

-- =====================================================================================================================
-- CIMS update, 24 Dec 2026: product cost and courier locked once entered (PRD-29); "I'll attend" for meetings (AGD-11).
-- Paste the whole file into Supabase -> SQL Editor -> New query and press Run, once. No data is changed.
-- =====================================================================================================================
-- 24 Dec 2026: PRD-29 a product's cost and courier per unit are locked once entered: only the super admin changes them;
-- anyone else on the team (admins and the India team) asks for a change, with a reason, and it waits for the super admin.
-- AGD-11: colleagues confirm they will attend a meeting; when they confirmed is recorded by the database.

-- ---------------------------------------------------------------- PRD-29

alter table price_change_requests add column if not exists reason text;

-- the reason travels with the change (set by change_unit_costs for this transaction only)
create or replace function open_price_change(p_kind text, p_id bigint, p_label text, p_old jsonb, p_new jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare rid bigint; cid bigint; boss uuid; old_req price_change_requests; what text := price_change_summary(p_old, p_new);
        why text := nullif(btrim(coalesce(current_setting('app.change_reason', true), '')), '');
begin
  for old_req in select * from price_change_requests where kind = p_kind and entity_id = p_id and status = 'pending' for update loop
    update price_change_requests set status = 'superseded', decided_at = now() where id = old_req.id;
    update cases set status = 'resolved', resolution = 'fix', resolution_note = 'Replaced by a newer change', resolved_at = now(), updated_at = now()
     where id = old_req.case_id and status <> 'resolved';
  end loop;
  insert into price_change_requests (kind, entity_id, label, old_values, new_values, summary, requested_by, reason)
  values (p_kind, p_id, p_label, p_old, p_new, what, auth.uid(), why) returning id into rid;
  boss := coalesce((select id from profiles where role::text = 'super_admin' and active order by created_at limit 1), default_case_admin());
  insert into cases (rule, entity_type, entity_id, title, staff_ok, assigned_to, due_on)
  values ('price_change', case p_kind when 'rate_card' then 'products' else 'margin_products' end, p_id,
          format('Approve %s for %s: %s', case p_kind when 'rate_card' then 'a rate card change' else 'a margin cost change' end, p_label, what),
          false, boss, add_working_days(london_today(), setting_num('case_due_working_days', 3)::int))
  returning id into cid;
  insert into case_events (case_id, by, kind, to_user, note)
  values (cid, auth.uid(), 'created', boss, 'Asked by ' || coalesce(person_name(auth.uid()), 'someone') || ': ' || what || coalesce(' · Reason: ' || why, ''));
  update price_change_requests set case_id = cid where id = rid;
  return rid;
end $$;

-- the India team may now ask for a change to figures already entered (it is held, PRD-12); setting the first figures stays with admins
create or replace function protect_rate_card() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_admin() or is_system() then return new; end if;
  if tg_op = 'INSERT' then
    new.agreed_courier_per_unit := null;
    new.agreed_courier_from := null;
    new.agreed_unit_price := null;
  elsif (new.agreed_courier_per_unit, new.agreed_courier_currency, new.agreed_courier_from, new.agreed_unit_price, new.agreed_price_currency)
        is distinct from
        (old.agreed_courier_per_unit, old.agreed_courier_currency, old.agreed_courier_from, old.agreed_unit_price, old.agreed_price_currency) then
    if not is_staff() or (old.agreed_unit_price is null and old.agreed_courier_per_unit is null) then
      raise exception 'Only an admin can change the agreed rate card.' using errcode = 'P0001';
    end if;
    if nullif(btrim(coalesce(current_setting('app.change_reason', true), '')), '') is null then
      raise exception 'The cost and courier are locked: use Request a change and give a reason.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop view if exists v_price_change_requests;
create view v_price_change_requests with (security_invoker = true) as
select r.*, person_name(r.requested_by) as requested_by_name, person_name(r.decided_by) as decided_by_name
  from price_change_requests r;
grant select on v_price_change_requests to authenticated;

-- PRD-29: save (super admin) or ask for (anyone else on the team) a change to a product's cost and courier per unit.
-- p: {price, price_currency, courier, courier_currency, reason}. Returns 'saved', 'held' or 'unchanged'.
create or replace function change_unit_costs(p_id bigint, p jsonb) returns text
language plpgsql set search_path = public as $$
declare before products; after products; why text := nullif(btrim(coalesce(p ->> 'reason', '')), '');
begin
  if not is_staff() then raise exception 'Only the team can change a product''s cost.' using errcode = 'P0001'; end if;
  select * into before from products where id = p_id;
  if not found then raise exception 'Product not found.' using errcode = 'P0001'; end if;
  if not is_super_admin() and (before.agreed_unit_price is not null or before.agreed_courier_per_unit is not null) and why is null then
    raise exception 'Give a reason for the change: the super admin sees it when approving.' using errcode = 'P0001';
  end if;
  perform set_config('app.change_reason', coalesce(why, ''), true);
  update products set agreed_unit_price = (p ->> 'price')::numeric, agreed_price_currency = (p ->> 'price_currency')::currency_code,
                      agreed_courier_per_unit = (p ->> 'courier')::numeric, agreed_courier_currency = (p ->> 'courier_currency')::currency_code
   where id = p_id returning * into after;
  perform set_config('app.change_reason', '', true);
  if (after.agreed_unit_price, after.agreed_price_currency, after.agreed_courier_per_unit, after.agreed_courier_currency)
     is distinct from ((p ->> 'price')::numeric, (p ->> 'price_currency')::currency_code, (p ->> 'courier')::numeric, (p ->> 'courier_currency')::currency_code) then
    return 'held';
  end if;
  return case when (before.agreed_unit_price, before.agreed_price_currency, before.agreed_courier_per_unit, before.agreed_courier_currency)
                   is not distinct from (after.agreed_unit_price, after.agreed_price_currency, after.agreed_courier_per_unit, after.agreed_courier_currency)
              then 'unchanged' else 'saved' end;
end $$;
grant execute on function change_unit_costs(bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------- AGD-11

create table if not exists meeting_confirmations (
  id            bigint generated always as identity primary key,
  meeting_id    bigint not null references meetings (id) on delete cascade,
  person_id     uuid not null references profiles (id) default auth.uid(),
  confirmed_at  timestamptz not null default now(),
  confirmed_by  uuid references profiles (id) default auth.uid(),
  unique (meeting_id, person_id)
);
-- the time is the database's own clock; a meeting already held can't be changed (admins can correct it)
create or replace function meeting_confirmation_touch() returns trigger language plpgsql set search_path = public as $$
declare d date;
begin
  select meets_on into d from meetings where id = coalesce(new.meeting_id, old.meeting_id);
  if d < (now() at time zone 'Europe/London')::date and not is_admin() then
    raise exception 'This meeting has taken place: who attended can''t be changed';
  end if;
  if tg_op = 'INSERT' then
    new.confirmed_at := now(); new.confirmed_by := coalesce(auth.uid(), new.confirmed_by);
  elsif tg_op = 'UPDATE' then
    new.confirmed_at := old.confirmed_at; new.confirmed_by := old.confirmed_by; new.person_id := old.person_id; new.meeting_id := old.meeting_id;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists a_meeting_confirmation on meeting_confirmations;
create trigger a_meeting_confirmation before insert or update or delete on meeting_confirmations for each row execute function meeting_confirmation_touch();
alter table meeting_confirmations enable row level security;
drop policy if exists read_all on meeting_confirmations;
drop policy if exists own_insert on meeting_confirmations;
drop policy if exists own_delete on meeting_confirmations;
create policy read_all on meeting_confirmations for select to authenticated using (is_active_user());
create policy own_insert on meeting_confirmations for insert to authenticated with check (is_active_user() and (person_id = auth.uid() or is_admin()));
create policy own_delete on meeting_confirmations for delete to authenticated using (person_id = auth.uid() or is_admin());
grant select, insert, delete on meeting_confirmations to authenticated;
drop trigger if exists z_audit on meeting_confirmations;
create trigger z_audit after insert or update or delete on meeting_confirmations for each row execute function write_audit();

-- confirming takes back "I can't make it", and the other way round (one answer per person per meeting)
create or replace function meeting_answer_swap() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'meeting_confirmations' then
    delete from meeting_apologies where meeting_id = new.meeting_id and person_id = new.person_id;
  else
    delete from meeting_confirmations where meeting_id = new.meeting_id and person_id = new.person_id;
  end if;
  return new;
end $$;
drop trigger if exists b_answer_swap on meeting_confirmations;
create trigger b_answer_swap before insert on meeting_confirmations for each row execute function meeting_answer_swap();
drop trigger if exists b_answer_swap on meeting_apologies;
create trigger b_answer_swap before insert on meeting_apologies for each row execute function meeting_answer_swap();

create or replace view v_meeting_confirmations with (security_invoker = true) as
select c.id, c.meeting_id, c.person_id, person_name(c.person_id) as person_name, c.confirmed_at,
       c.confirmed_by, person_name(c.confirmed_by) as confirmed_by_name
  from meeting_confirmations c;
grant select on v_meeting_confirmations to authenticated;

-- Update for the live project (6 Dec 2026): SUP-12 suppliers in the app (no near-duplicate names) and SHP-09 deleting a box
-- needs the super admin's approval (only the super admin can delete a box; others ask, with a reason).
-- Run AFTER 2026-12-06_supplier_checks.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'function vendor_key(text) already exists', it has already been applied: nothing to do.
-- Nothing already entered changes.

-- SUP-12: suppliers in the app. Admins and the India team add suppliers (from a Suppliers page or straight from New purchase);
-- only admins edit them or switch them off (a supplier is never deleted: its purchases keep it). A name that matches an
-- existing supplier's name or one of its other names (ignoring case, spaces and punctuation) is refused.
-- SHP-09: a box (shipment) can't be deleted straight away. Anyone who edits asks for it to be deleted, with a reason; the
-- request goes to the super admin as a to-do, who approves (the box is deleted; its purchase lines stay, unboxed) or
-- rejects it. Only the super admin can delete a box (the database refuses anyone else). A box just created by New purchase
-- that failed to save its lines is still removed straight away (it is empty and only a few minutes old).

-- ---------------------------------------------------------------- SUP-12: suppliers
create function vendor_key(p text) returns text language sql immutable as $$ select lower(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')) $$;

create function vendor_no_duplicate() returns trigger language plpgsql security definer set search_path = public as $$
declare hit text;
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  if new.name = '' then raise exception 'Enter the supplier''s name.' using errcode = 'P0001'; end if;
  select v.name into hit from vendors v
   where v.id <> coalesce(new.id, -1)
     and (vendor_key(v.name) = vendor_key(new.name) or vendor_key(new.name) = any (select vendor_key(a) from unnest(v.aliases) a))
   limit 1;
  if hit is not null then raise exception 'Already created: %', hit using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger a_vendor_no_duplicate before insert or update of name on vendors for each row execute function vendor_no_duplicate();

-- ---------------------------------------------------------------- SHP-09: only the super admin deletes a box
drop policy staff_write on shipments;
create policy staff_insert on shipments for insert to authenticated with check (is_staff());
create policy staff_update on shipments for update to authenticated using (is_staff()) with check (is_staff());
create policy super_admin_delete on shipments for delete to authenticated using (is_super_admin());

-- New purchase removes the box it has just created when the lines could not be saved (empty, the same person, minutes old)
create function discard_new_shipment(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from shipments s where s.id = p_id and s.created_by = auth.uid() and s.created_at > now() - interval '10 minutes'
     and not exists (select 1 from shipment_items i where i.shipment_id = s.id)
     and not exists (select 1 from purchase_lines pl where pl.shipment_id = s.id);
end $$;
grant execute on function discard_new_shipment(bigint) to authenticated;

create table shipment_deletion_requests (
  id             bigint generated always as identity primary key,
  shipment_id    bigint references shipments (id) on delete set null,
  box_label      text not null,
  reason         text not null check (btrim(reason) <> ''),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by   uuid references profiles (id) default auth.uid(),
  requested_at   timestamptz not null default now(),
  decided_by     uuid references profiles (id),
  decided_at     timestamptz,
  decision_note  text,
  case_id        bigint references cases (id) on delete set null,
  snapshot       jsonb                                  -- the box and its contents, kept when it is deleted
);
create unique index shipment_deletion_one_pending on shipment_deletion_requests (shipment_id) where status = 'pending';
alter table shipment_deletion_requests enable row level security;
create policy read_all on shipment_deletion_requests for select to authenticated using (is_active_user());
grant select on shipment_deletion_requests to authenticated;          -- changed only through the functions below
create trigger z_audit after insert or update or delete on shipment_deletion_requests for each row execute function write_audit();

insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('shipment_deletion', 'Approve deleting a box', false, 'person', false)
on conflict (rule) do nothing;

create view v_shipment_deletion_requests with (security_invoker = true) as
select r.*, person_name(r.requested_by) as requested_by_name, person_name(r.decided_by) as decided_by_name
  from shipment_deletion_requests r;
grant select on v_shipment_deletion_requests to authenticated;

create function box_title(s shipments) returns text language sql immutable as $$
  select coalesce(s.amazon_shipment_id || coalesce(' box ' || s.box_no, ''), 'Box ' || s.box_no, 'Box #' || s.id)
$$;

-- SHP-09 AC2: the super admin decides. Approve: the box is deleted (contents kept in the request); its purchase lines stay, unboxed.
create function decide_shipment_deletion(p_request bigint, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r shipment_deletion_requests; s shipments; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not is_super_admin() then raise exception 'Only the super admin can approve or reject deleting a box.' using errcode = 'P0001'; end if;
  select * into r from shipment_deletion_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'This request has already been dealt with.' using errcode = 'P0001'; end if;
  if p_approve then
    select * into s from shipments where id = r.shipment_id;
    update shipment_deletion_requests set snapshot = jsonb_build_object('box', to_jsonb(s),
        'contents', (select coalesce(jsonb_agg(jsonb_build_object('purchase_line_id', i.purchase_line_id, 'product', p.name, 'invoice_no', pl.invoice_no,
                                                                  'qty', i.qty, 'short_qty', i.short_qty, 'defective_qty', i.defective_qty)), '[]')
                       from shipment_items i join purchase_lines pl on pl.id = i.purchase_line_id join products p on p.id = pl.product_id
                      where i.shipment_id = s.id))
     where id = r.id;
    delete from shipments where id = r.shipment_id;
  end if;
  update shipment_deletion_requests set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = note
   where id = r.id;
  update cases set status = 'resolved', resolution = 'fix', resolution_note = case when p_approve then 'Deletion approved' else 'Deletion rejected' end || coalesce(': ' || note, ''),
                   resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
   where id = r.case_id and status <> 'resolved';
  if r.case_id is not null then
    insert into case_events (case_id, by, kind, note)
    values (r.case_id, auth.uid(), 'resolved', case when p_approve then 'Deletion approved' else 'Deletion rejected' end || coalesce(': ' || note, ''));
  end if;
end $$;

-- SHP-09 AC1: anyone who edits asks for a box to be deleted, with a reason; it becomes a to-do for the super admin.
-- The super admin's own request is approved straight away.
create function request_shipment_deletion(p_shipment bigint, p_reason text) returns bigint
language plpgsql security definer set search_path = public as $$
declare s shipments; rid bigint; cid bigint; boss uuid; why text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not is_staff() then raise exception 'You can''t delete boxes.' using errcode = 'P0001'; end if;
  if why is null then raise exception 'Give a reason for deleting this box.' using errcode = 'P0001'; end if;
  select * into s from shipments where id = p_shipment;
  if not found then raise exception 'This box no longer exists.' using errcode = 'P0001'; end if;
  if exists (select 1 from shipment_deletion_requests where shipment_id = s.id and status = 'pending') then
    raise exception 'Deleting this box has already been asked for; it is waiting for the super admin.' using errcode = 'P0001';
  end if;
  insert into shipment_deletion_requests (shipment_id, box_label, reason, requested_by) values (s.id, box_title(s), why, auth.uid()) returning id into rid;
  if is_super_admin() then
    perform decide_shipment_deletion(rid, true, 'Deleted by the super admin');
    return rid;
  end if;
  boss := coalesce((select id from profiles where role::text = 'super_admin' and active order by created_at limit 1), default_case_admin());
  insert into cases (rule, entity_type, entity_id, title, staff_ok, assigned_to, due_on)
  values ('shipment_deletion', 'shipments', s.id, format('Approve deleting %s: %s', box_title(s), why), false, boss,
          add_working_days(london_today(), setting_num('case_due_working_days', 3)::int))
  returning id into cid;
  insert into case_events (case_id, by, kind, to_user, note) values (cid, auth.uid(), 'created', boss, 'Asked by ' || coalesce(person_name(auth.uid()), 'someone') || ': ' || why);
  update shipment_deletion_requests set case_id = cid where id = rid;
  return rid;
end $$;

-- SHP-09 AC3: the person who asked (or an admin) can withdraw the request while it is waiting
create function cancel_shipment_deletion(p_request bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r shipment_deletion_requests;
begin
  select * into r from shipment_deletion_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'This request has already been dealt with.' using errcode = 'P0001'; end if;
  if r.requested_by is distinct from auth.uid() and not is_admin() then
    raise exception 'Only the person who asked, or an admin, can withdraw this request.' using errcode = 'P0001';
  end if;
  update shipment_deletion_requests set status = 'cancelled', decided_by = auth.uid(), decided_at = now() where id = r.id;
  update cases set status = 'resolved', resolution = 'fix', resolution_note = 'Request withdrawn', resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
   where id = r.case_id and status <> 'resolved';
  if r.case_id is not null then insert into case_events (case_id, by, kind, note) values (r.case_id, auth.uid(), 'resolved', 'Request withdrawn'); end if;
end $$;

grant execute on function request_shipment_deletion(bigint, text), decide_shipment_deletion(bigint, boolean, text), cancel_shipment_deletion(bigint) to authenticated;

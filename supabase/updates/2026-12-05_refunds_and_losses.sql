-- Update for the live project (5 Dec 2026): LOS-05..07 "Refunds & losses": each loss's source (linked), its value at
-- landed cost in £ and ₹, reimbursements and net; box shortage cases closed "Not recovered" or "Amazon reimbursed £x"
-- create the loss (and the reimbursement).
-- Run AFTER 2026-12-04_removal_orders.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'relation "v_loss_reimbursements" already exists', it has already been applied: nothing to do.
-- Losses already recorded keep their figures; nothing else changes.

-- LOS-05..LOS-07: "Refunds & losses": one register. Each loss has a reason (admin list), a source (shipment shortage, customer
-- return, Amazon removal, disposal, manual) that opens the source record, a value (units × landed cost in £, and in ₹ when
-- the cost was in ₹; "Value needed" when there is no landed cost, until it is entered by hand), and reimbursements against
-- it (gross − reimbursed = net; units still open). A box shortage case closed "Not recovered" or "Amazon reimbursed £x"
-- creates the loss (and the reimbursement). Losses recorded before keep their figures ("recovered" counts as reimbursed).

-- ---------------------------------------------------------------- the register, with values and reimbursements
drop view v_losses;
create view v_losses with (security_invoker = true) as
select l.*, p.name as product_name, p.cae_code, c.name as company_name, person_name(l.created_by) as recorded_by_name,
       s.amazon_shipment_id, s.box_no, return_label('loss_reason', l.reason) as reason_label,
       round(l.qty * l.unit_cost_inr, 2) as goods_inr,
       round(l.qty * l.unit_cost_gbp, 2) + l.refund_gbp as gross_gbp,
       l.recovered_gbp + coalesce(rb.gbp, 0) as reimbursed_gbp,
       coalesce(rb.inr, 0) as reimbursed_inr,
       round(l.qty * l.unit_cost_gbp, 2) + l.refund_gbp - l.recovered_gbp - coalesce(rb.gbp, 0) as net_gbp,
       case when l.unit_cost_inr is null and coalesce(rb.inr, 0) = 0 then null else round(l.qty * coalesce(l.unit_cost_inr, 0), 2) - coalesce(rb.inr, 0) end as net_inr,
       least(coalesce(rb.units, 0), l.qty)::integer as units_reimbursed,
       greatest(l.qty - coalesce(rb.units, 0), 0)::integer as units_open,
       (l.unit_cost_gbp = 0 and not l.value_by_hand) as value_missing,
       -- LOS-05 AC1: where it came from
       case when l.removal_line_id is not null then '/returns/removals/' || (select order_id from removal_lines where id = l.removal_line_id)
            when l.return_id is not null then '/returns/' || l.return_id
            when l.shipment_item_id is not null then '/shipments/' || (select shipment_id from shipment_items where id = l.shipment_item_id)
            when l.shipment_id is not null then '/shipments/' || l.shipment_id end as source_link,
       case when l.removal_line_id is not null then (select 'removal order ' || o.removal_order_id from removal_lines rl join removal_orders o on o.id = rl.order_id where rl.id = l.removal_line_id)
            when l.return_id is not null then (select return_title(r) from returns r where r.id = l.return_id)
            when l.shipment_item_id is not null then (select coalesce(sh.amazon_shipment_id, 'box ' || sh.box_no, 'box #' || sh.id) from shipment_items i join shipments sh on sh.id = i.shipment_id where i.id = l.shipment_item_id)
            when l.shipment_id is not null then coalesce(s.amazon_shipment_id, 'box ' || s.box_no, 'box #' || s.id) end as source_label
  from losses l join products p on p.id = l.product_id join companies c on c.code = l.company_code
  left join shipments s on s.id = l.shipment_id
  left join lateral (select sum(amount) filter (where currency = 'GBP') as gbp, sum(amount) filter (where currency = 'INR') as inr, sum(units) as units
                       from loss_reimbursements where loss_id = l.id) rb on true;
grant select on v_losses to authenticated;

create view v_loss_reimbursements with (security_invoker = true) as
select r.*, person_name(r.recorded_by) as recorded_by_name from loss_reimbursements r;
grant select on v_loss_reimbursements to authenticated;

-- ---------------------------------------------------------------- LOS-05 AC3: box shortages
alter table shipment_items drop constraint shipment_items_outcome_check;
alter table shipment_items add constraint shipment_items_outcome_check
  check (outcome in ('units_found', 'replacement_sent', 'supplier_credit_note', 'amazon_reimbursed', 'not_recovered'));

-- a loss for a box line's missing units, at that purchase line's landed cost
create function make_shortage_loss(p_item bigint, p_case bigint, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare i shipment_items; pl record; q integer; lid bigint;
begin
  select * into i from shipment_items where id = p_item;
  select v.product_id, v.company_code, v.currency, v.landed_per_unit_gbp, v.landed_per_unit_inr into pl from v_purchase_lines v where v.id = i.purchase_line_id;
  q := case when i.short_qty > 0 then i.short_qty else i.defective_qty end;
  if coalesce(q, 0) <= 0 then return null; end if;
  insert into losses (occurred_on, reason, source, company_code, platform, product_id, qty, unit_cost_gbp, unit_cost_inr, shipment_id, shipment_item_id, case_id, reference, notes, created_by)
  values (london_today(), 'shipment_shortage', 'shipment_shortage', pl.company_code,
          case when (select destination from shipments where id = i.shipment_id) = 'amazon' then 'AMAZON' else null end,
          pl.product_id, q, round(coalesce(pl.landed_per_unit_gbp, 0), 4), case when pl.currency = 'INR' then round(pl.landed_per_unit_inr, 4) end,
          i.shipment_id, i.id, p_case, (select coalesce(amazon_shipment_id, 'box ' || box_no) from shipments where id = i.shipment_id),
          nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into lid;
  return lid;
end $$;

-- SHP-08 AC5 + LOS-05 AC3: the outcome closes the case; "Not recovered" is a loss; "Amazon reimbursed £x" is a loss and a reimbursement
drop function resolve_shortage(bigint, text, numeric, text);
create function resolve_shortage(p_case bigint, p_outcome text, p_gbp numeric, p_note text, p_ref text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c cases := case_for_actor(p_case); label text; lid bigint; ref text := nullif(btrim(coalesce(p_ref, '')), '');
begin
  if c.entity_type <> 'shipment_items' then raise exception 'This is not a shortage case.' using errcode = 'P0001'; end if;
  if c.status = 'resolved' then raise exception 'This case is already resolved.' using errcode = 'P0001'; end if;
  label := case p_outcome when 'units_found' then 'Units found' when 'replacement_sent' then 'Replacement sent'
                          when 'supplier_credit_note' then 'Supplier credit note' when 'amazon_reimbursed' then 'Amazon reimbursed'
                          when 'not_recovered' then 'Not recovered' end;
  if label is null then raise exception 'Choose what happened.' using errcode = 'P0001'; end if;
  if p_outcome = 'amazon_reimbursed' and coalesce(p_gbp, 0) <= 0 then
    raise exception 'Enter the £ amount Amazon reimbursed.' using errcode = 'P0001';
  end if;
  -- close the case first, so clearing the flag below does not also mark it "Resolved by fix"
  update cases set status = 'resolved', resolution = 'outcome', outcome = p_outcome, outcome_gbp = p_gbp, external_ref = coalesce(ref, external_ref),
                   resolution_note = nullif(btrim(coalesce(p_note, '')), ''), resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
   where id = p_case;
  insert into case_events (case_id, by, kind, note) values (p_case, auth.uid(), 'outcome',
    label || coalesce(' £' || to_char(p_gbp, 'FM999,990.00'), '') || coalesce(' (' || ref || ')', '') || coalesce(': ' || nullif(btrim(coalesce(p_note, '')), ''), ''));
  update shipment_items set outcome = p_outcome, outcome_gbp = p_gbp, outcome_note = nullif(btrim(coalesce(p_note, '')), ''),
                            outcome_by = auth.uid(), outcome_at = now()
   where id = c.entity_id;
  if p_outcome in ('not_recovered', 'amazon_reimbursed') then
    lid := make_shortage_loss(c.entity_id, p_case, p_note);
    if p_outcome = 'amazon_reimbursed' and lid is not null then
      insert into loss_reimbursements (loss_id, paid_on, amount, currency, units, reference, case_id)
      values (lid, london_today(), p_gbp, 'GBP', (select qty from losses where id = lid), ref, p_case);
    end if;
  end if;
end $$;
grant execute on function resolve_shortage(bigint, text, numeric, text, text) to authenticated;

create or replace function resolve_cases(p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare x jsonb; c cases; n integer := 0;
begin
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Tick at least one case.' using errcode = 'P0001'; end if;
  for x in select * from jsonb_array_elements(p_items) loop
    c := case_for_actor((x ->> 'case')::bigint);
    if c.entity_type = 'shipment_items' and coalesce(x ->> 'outcome', '') <> '' then
      perform resolve_shortage(c.id, x ->> 'outcome', nullif(x ->> 'gbp', '')::numeric, x ->> 'note', x ->> 'ref');
    elsif c.entity_type = 'returns' and coalesce(x ->> 'outcome', '') <> '' then
      perform resolve_return_case(c.id, x ->> 'outcome', nullif(x ->> 'gbp', '')::numeric, x ->> 'ref', x ->> 'note');
    else
      perform resolve_case(c.id, x ->> 'note');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

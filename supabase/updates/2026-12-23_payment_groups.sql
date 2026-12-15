-- =====================================================================================================================
-- CIMS update, 23 Dec 2026: one payment shown linked to all the boxes it paid (PAY-12).
-- Paste the whole file into Supabase -> SQL Editor -> New query and press Run, once. No data is changed.
-- =====================================================================================================================
-- 23 Dec 2026: PAY-12 one payment that paid several boxes is shown as one, linked to each of its boxes.
-- v_box_payment_details gets each box's name and date sent (appended: the view keeps its columns), so a box's page and
-- Reconciliation can list every box of the payment, with a link and what it paid on each.
create or replace view v_box_payment_details with (security_invoker = true) as
with per_box as (
  select a.payment_id, a.shipment_id, sum(a.amount) as on_this_box
    from payment_allocations a where a.shipment_id is not null group by 1, 2
)
select b.shipment_id, b.payment_id, b.on_this_box,
       p.amount as payment_amount, p.currency, p.amount_gbp, p.fx_rate, p.paid_on, p.method, p.reference, p.notes,
       p.company_code, p.vendor_id, v.name as vendor_name, p.paid_from_company, p.paid_from, p.period_month,
       (select string_agg(box_title(s), ', ' order by s.created_on, s.id) from per_box o join shipments s on s.id = o.shipment_id
         where o.payment_id = b.payment_id and o.shipment_id <> b.shipment_id) as other_boxes,
       (select count(*) from per_box o where o.payment_id = b.payment_id)::int as boxes_paid,
       box_title(sh) as box_label, sh.created_on as box_sent_on
  from per_box b
  join payments p on p.id = b.payment_id
  join vendors v on v.id = p.vendor_id
  join shipments sh on sh.id = b.shipment_id
 where can_view_money();
grant select on v_box_payment_details to authenticated;

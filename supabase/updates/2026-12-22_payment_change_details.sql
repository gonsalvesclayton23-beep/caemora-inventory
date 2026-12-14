-- =====================================================================================================================
-- CIMS update, 22 Dec 2026: change a payment and the boxes it pays (PAY-10); how each box was paid (PAY-11).
-- Paste the whole file into Supabase -> SQL Editor -> New query and press Run, once. No data is changed.
-- =====================================================================================================================
-- 22 Dec 2026: PAY-10 change a payment (amount, details) and the boxes it pays; PAY-11 how a box was paid.
-- * PAY-10: Clayton recorded ₹67,922 against one box when one Wise transfer of ₹1,99,508 paid three boxes. An admin can now
--   change a payment: its amount, £, date, method, reference, notes and which boxes it pays. The payment's links are taken
--   off and made again over the ticked boxes, oldest first, as on Pay supplier; anything over stays not matched. A payment
--   in a settled month needs a reason (and is flagged), as any change there.
-- * PAY-11: each box lists the payments that paid it: date, how (Wise …), reference, how much of it went on this box, the
--   whole payment and the other boxes it paid.

create or replace function update_payment(p_id bigint, p jsonb) returns numeric
language plpgsql security definer set search_path = public as $$
declare pay payments; left_amt numeric; k record; take numeric; linked numeric := 0;
        boxes bigint[] := array(select (x ->> 'shipment_id')::bigint from jsonb_array_elements(coalesce(p -> 'items', '[]')) x where x ? 'shipment_id');
        lines bigint[] := array(select (x ->> 'line_id')::bigint from jsonb_array_elements(coalesce(p -> 'items', '[]')) x where x ? 'line_id');
        new_amount numeric := (p ->> 'amount')::numeric;
        new_paid_on date := nullif(p ->> 'paid_on', '')::date;
begin
  if not is_admin() then raise exception 'Only an admin can change a payment.' using errcode = 'P0001'; end if;
  select * into pay from payments where id = p_id;
  if pay.id is null then raise exception 'Payment not found.' using errcode = 'P0001'; end if;
  if coalesce(new_amount, 0) <= 0 then raise exception 'Enter the amount paid.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'method', '') is not null and not exists (select 1 from payment_methods where lower(btrim(name)) = lower(btrim(p ->> 'method'))) then
    raise exception 'Choose how it was paid from the list (or add the method first).' using errcode = 'P0001';
  end if;
  perform set_config('app.edit_reason', coalesce(p ->> 'reason', ''), true);   -- needed only in a settled month

  delete from payment_allocations where payment_id = pay.id;
  update payments set amount = new_amount,
         amount_gbp = nullif(p ->> 'amount_gbp', '')::numeric,
         paid_on = new_paid_on,
         period_month = coalesce(date_trunc('month', new_paid_on)::date, period_month),   -- filed in the month it was paid
         method = nullif(p ->> 'method', ''),
         reference = nullif(p ->> 'reference', ''),
         notes = nullif(p ->> 'notes', ''),
         confirmed = true
   where id = pay.id;

  left_amt := new_amount;
  for k in
    select x.line_id, x.shipment_id, x.left_to_pay, x.invoice_key from payable_portions_core x
     where x.vendor_id = pay.vendor_id and x.company_code = pay.company_code and x.currency = pay.currency and x.left_to_pay > 0
       and (x.shipment_id = any (boxes) or (x.shipment_id is null and x.line_id = any (lines)))
     order by coalesce(x.box_sent_on, x.invoice_date, x.period_month), x.shipment_id nulls last, x.line_id
  loop
    exit when left_amt <= 0.005;
    take := least(left_amt, k.left_to_pay);
    insert into payment_allocations (payment_id, vendor_id, company_code, currency, invoice_key, amount, purchase_line_id, shipment_id)
    values (pay.id, pay.vendor_id, pay.company_code, pay.currency, k.invoice_key, take, k.line_id, k.shipment_id);
    left_amt := left_amt - take; linked := linked + take;
  end loop;
  return linked;
end $$;
revoke all on function update_payment(bigint, jsonb) from public, anon;
grant execute on function update_payment(bigint, jsonb) to authenticated;

-- PAY-11: the payments behind each box, with what each paid on it and what else the same payment paid
create view v_box_payment_details with (security_invoker = true) as
with per_box as (
  select a.payment_id, a.shipment_id, sum(a.amount) as on_this_box
    from payment_allocations a where a.shipment_id is not null group by 1, 2
)
select b.shipment_id, b.payment_id, b.on_this_box,
       p.amount as payment_amount, p.currency, p.amount_gbp, p.fx_rate, p.paid_on, p.method, p.reference, p.notes,
       p.company_code, p.vendor_id, v.name as vendor_name, p.paid_from_company, p.paid_from, p.period_month,
       (select string_agg(box_title(s), ', ' order by s.created_on, s.id) from per_box o join shipments s on s.id = o.shipment_id
         where o.payment_id = b.payment_id and o.shipment_id <> b.shipment_id) as other_boxes,
       (select count(*) from per_box o where o.payment_id = b.payment_id)::int as boxes_paid
  from per_box b
  join payments p on p.id = b.payment_id
  join vendors v on v.id = p.vendor_id
 where can_view_money();
grant select on v_box_payment_details to authenticated;

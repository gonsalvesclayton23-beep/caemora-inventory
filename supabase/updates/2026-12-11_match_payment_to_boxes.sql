-- Update for the live project (11 Dec 2026): REC-11 payments added on Reconciliation are taken off the month's boxes.
-- Run AFTER 2026-12-09_pay_by_box.sql. Paste into Supabase → SQL Editor → New query and Run, once (running it again is harmless).
-- Nothing already entered changes: older payments show as "Not matched" until you press "Match to boxes" on Reconciliation.

-- REC-11: a payment added on Reconciliation (or one already "on account") is matched to that month's unpaid boxes for its
--         supplier, company and currency, oldest box first (products not boxed yet after the boxes), so "Left to pay" on each
--         box goes down when money is paid. Anything over what the month's boxes come to stays "not matched to a box".

create or replace function link_payment(p_payment_id bigint) returns numeric
language plpgsql security definer set search_path = public as $$
declare p payments; left_amt numeric; k record; take numeric; linked numeric := 0;
begin
  if not is_admin() then raise exception 'Only an admin can match payments to boxes.' using errcode = 'P0001'; end if;
  select * into p from payments where id = p_payment_id;
  if p.id is null then raise exception 'Payment not found.' using errcode = 'P0001'; end if;
  select p.amount - coalesce(sum(amount), 0) into left_amt from payment_allocations where payment_id = p.id;
  for k in
    select x.line_id, x.shipment_id, x.left_to_pay, x.invoice_key from payable_portions_core x
     where x.vendor_id = p.vendor_id and x.company_code = p.company_code and x.currency = p.currency
       and x.period_month = p.period_month and x.left_to_pay > 0
     order by x.shipment_id is null, coalesce(x.box_sent_on, x.invoice_date, x.period_month), x.shipment_id, x.line_id
  loop
    exit when left_amt <= 0.005;
    take := least(left_amt, k.left_to_pay);
    insert into payment_allocations (payment_id, vendor_id, company_code, currency, invoice_key, amount, purchase_line_id, shipment_id)
    values (p.id, p.vendor_id, p.company_code, p.currency, k.invoice_key, take, k.line_id, k.shipment_id);
    left_amt := left_amt - take; linked := linked + take;
  end loop;
  return linked;
end $$;
revoke all on function link_payment(bigint) from public, anon;
grant execute on function link_payment(bigint) to authenticated;

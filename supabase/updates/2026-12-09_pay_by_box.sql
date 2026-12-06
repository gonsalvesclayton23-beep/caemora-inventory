-- Update for the live project (9 Dec 2026): PAY-05 pay suppliers by box; PAY-06 list of payment methods.
-- Run AFTER 2026-12-08_payments_fx_approvals.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'relation "payment_methods" already exists', it has already been applied: nothing to do.
-- Payments already linked to whole invoices are spread over those invoices' boxes, oldest box first; totals don't change.

-- PAY-05: pay by box. Pay supplier lists each box (shipment) with what is in it for that supplier and company: per product the
--         units, goods (price × units), courier (courier × units) and total; plus what is not in a box yet. Tick one box or
--         several (or unboxed products) and pay; the payment is linked to exactly those, oldest first. Each box shows Paid,
--         Part paid or Unpaid (Pay supplier, Purchases, the box's page). Invoices (PAY-01) and Reconciliation keep working.
--         A payment is now linked to each purchase line's share in a box ("portion"), so box, invoice and line totals agree.
-- PAY-06: "Paid with" is chosen from a list of payment methods (Wise, Trustly, credit card, …) that admins can add to.

-- ================================================================ PAY-06: payment methods
create table payment_methods (
  id          bigint generated always as identity primary key,
  name        text not null check (btrim(name) <> ''),
  active      boolean not null default true,
  sort_order  int not null default 100,
  created_by  uuid references auth.users (id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create unique index payment_methods_name_key on payment_methods (lower(btrim(name)));
alter table payment_methods enable row level security;
create policy read_all on payment_methods for select to authenticated using (is_active_user());
create policy admin_insert on payment_methods for insert to authenticated with check (is_admin());
create policy admin_update on payment_methods for update to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update on payment_methods to authenticated;
create trigger z_audit after insert or update or delete on payment_methods for each row execute function write_audit();

insert into payment_methods (name, sort_order) values
  ('Wise', 10), ('International bank transfer', 20), ('Credit card', 30), ('Debit card', 40), ('Trustly', 50), ('Bank transfer', 60), ('Other', 90)
on conflict do nothing;
-- methods already written on payments stay choosable
insert into payment_methods (name, sort_order)
select distinct btrim(method), 80 from payments where nullif(btrim(method), '') is not null
on conflict do nothing;

-- ================================================================ PAY-05: payments are linked to each purchase line's share in a box
alter table payment_allocations
  add column purchase_line_id bigint references purchase_lines (id) on delete cascade,
  add column shipment_id      bigint references shipments (id) on delete set null;   -- a deleted box: its share counts as unboxed
alter table payment_allocations drop constraint payment_allocations_payment_id_invoice_key_key;
create index on payment_allocations (purchase_line_id, shipment_id);

-- ================================================================ PAY-05: what can be paid for: each line's share in a box, or not yet boxed
-- the core (no access check; used inside the payment functions only) and the view everyone with money access reads
create view payable_portions_core as
with boxed as (
  select purchase_line_id, sum(qty)::int as qty from shipment_items group by 1
), portions as (
  select si.purchase_line_id as line_id, si.shipment_id, si.qty as units from shipment_items si
  union all
  select pl.id, null::bigint, pl.qty - coalesce(b.qty, 0) from purchase_lines pl left join boxed b on b.purchase_line_id = pl.id
   where pl.qty > coalesce(b.qty, 0)
)
select p.line_id, p.shipment_id, pl.vendor_id, pl.company_code, pl.currency, invoice_key(pl.invoice_no, pl.period_month) as invoice_key,
       pl.invoice_no, pl.invoice_date, pl.period_month, pl.product_id, pr.name as product_name,
       p.units, coalesce(pl.unit_price, 0) as unit_price, pl.courier_per_unit,
       round(p.units * coalesce(pl.unit_price, 0), 2) as goods, round(p.units * pl.courier_per_unit, 2) as courier,
       round(p.units * (coalesce(pl.unit_price, 0) + pl.courier_per_unit), 2) as value,
       coalesce(a.paid, 0) as paid,
       round(p.units * (coalesce(pl.unit_price, 0) + pl.courier_per_unit), 2) - coalesce(a.paid, 0) as left_to_pay,
       coalesce(pl.fx_inr_per_gbp, fx.inr_per_gbp) as rate_at_entry,
       s.created_on as box_sent_on, s.status as box_status, case when s.id is not null then box_title(s) end as box_label
  from portions p
  join purchase_lines pl on pl.id = p.line_id
  join products pr on pr.id = pl.product_id
  left join shipments s on s.id = p.shipment_id
  left join v_fx fx on fx.month = pl.period_month
  left join lateral (select sum(x.amount) as paid from payment_allocations x
                      where x.purchase_line_id = p.line_id and x.shipment_id is not distinct from p.shipment_id) a on true;
revoke all on payable_portions_core from authenticated, anon;

-- runs with the owner's rights so it can read the core; only those who see money get any rows
create view v_payable_portions as
select * from payable_portions_core where can_view_money();
grant select on v_payable_portions to authenticated;

-- PAY-05 AC3: each box's payment status (all suppliers and companies in it)
create view v_box_payments with (security_invoker = true) as
select shipment_id, vendor_id, company_code, currency, sum(units)::int as units, sum(goods) as goods, sum(courier) as courier,
       sum(value) as value, sum(paid) as paid, sum(left_to_pay) as left_to_pay,
       case when sum(left_to_pay) <= 0.005 then 'paid' when sum(paid) > 0 then 'part' else 'unpaid' end as pay_status
  from v_payable_portions where shipment_id is not null
 group by 1, 2, 3, 4;
grant select on v_box_payments to authenticated;

-- ================================================================ PAY-05: allocations are per portion

-- earlier links to a whole invoice are spread over that invoice's portions, oldest box first
do $$
declare a payment_allocations; left_amt numeric; p record; take numeric;
begin
  for a in select * from payment_allocations where purchase_line_id is null order by id loop
    delete from payment_allocations where id = a.id;
    left_amt := a.amount;
    for p in select * from payable_portions_core x where x.vendor_id = a.vendor_id and x.company_code = a.company_code and x.currency = a.currency and x.invoice_key = a.invoice_key and x.left_to_pay > 0
              order by coalesce(x.box_sent_on, x.invoice_date, x.period_month), x.shipment_id nulls last, x.line_id loop
      exit when left_amt <= 0;
      take := least(left_amt, p.left_to_pay);
      insert into payment_allocations (payment_id, vendor_id, company_code, currency, invoice_key, amount, purchase_line_id, shipment_id)
      values (a.payment_id, a.vendor_id, a.company_code, a.currency, a.invoice_key, take, p.line_id, p.shipment_id);
      left_amt := left_amt - take;
    end loop;
  end loop;
end $$;
alter table payment_allocations alter column purchase_line_id set not null;

-- a portion is never paid twice over, and belongs to the payment's supplier and currency
create or replace function check_allocation() returns trigger language plpgsql security definer set search_path = public as $$
declare p payments; linked numeric; pl purchase_lines;
begin
  select * into p from payments where id = new.payment_id;
  if p.vendor_id <> new.vendor_id or p.currency <> new.currency then
    raise exception 'A payment can only pay invoices of its own supplier and currency.' using errcode = 'P0001';
  end if;
  select coalesce(sum(amount), 0) into linked from payment_allocations where payment_id = new.payment_id and id <> coalesce(new.id, -1);
  if linked + new.amount > p.amount + 0.005 then
    raise exception 'The invoices linked (%) are more than the payment (%).', linked + new.amount, p.amount using errcode = 'P0001';
  end if;
  if new.purchase_line_id is not null then
    select * into pl from purchase_lines where id = new.purchase_line_id;
    if pl.vendor_id <> new.vendor_id or pl.currency <> new.currency then
      raise exception 'That purchase is from another supplier or in another currency.' using errcode = 'P0001';
    end if;
    new.company_code := pl.company_code;
    new.invoice_key := invoice_key(pl.invoice_no, pl.period_month);
  end if;
  return new;
end $$;

-- PAY-05 AC2: record a payment and link it to the ticked boxes (and products not yet boxed) or invoices, oldest first,
-- up to what is left on each; anything over stays "on account"
create or replace function record_payment(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; left_amt numeric; k record; take numeric;
        v_vendor bigint := (p ->> 'vendor_id')::bigint; v_company text := p ->> 'company_code'; v_cur currency_code := coalesce(p ->> 'currency', 'INR')::currency_code;
        boxes bigint[] := array(select (x ->> 'shipment_id')::bigint from jsonb_array_elements(coalesce(p -> 'items', '[]')) x where x ? 'shipment_id');
        lines bigint[] := array(select (x ->> 'line_id')::bigint from jsonb_array_elements(coalesce(p -> 'items', '[]')) x where x ? 'line_id');
        invs text[] := array(select jsonb_array_elements_text(coalesce(p -> 'invoices', '[]')));
begin
  if not is_admin() then raise exception 'Only an admin can record payments.' using errcode = 'P0001'; end if;
  if coalesce((p ->> 'amount')::numeric, 0) <= 0 then raise exception 'Enter the amount paid.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'method', '') is not null and not exists (select 1 from payment_methods where lower(btrim(name)) = lower(btrim(p ->> 'method'))) then
    raise exception 'Choose how it was paid from the list (or add the method first).' using errcode = 'P0001';
  end if;
  insert into payments (period_month, company_code, vendor_id, kind, amount, currency, amount_gbp, paid_on, method,
                        paid_from_company, paid_from, reference, notes, warnings_seen)
  values ((p ->> 'period_month')::date, v_company, v_vendor, coalesce(p ->> 'kind', 'other')::payment_kind,
          (p ->> 'amount')::numeric, v_cur, nullif(p ->> 'amount_gbp', '')::numeric,
          nullif(p ->> 'paid_on', '')::date, nullif(p ->> 'method', ''), nullif(p ->> 'paid_from_company', ''), nullif(p ->> 'paid_from', ''),
          nullif(p ->> 'reference', ''), nullif(p ->> 'notes', ''), p -> 'warnings_seen')
  returning id, amount into pid, left_amt;
  for k in
    select x.line_id, x.shipment_id, x.left_to_pay, x.invoice_key from payable_portions_core x
     where x.vendor_id = v_vendor and x.company_code = v_company and x.currency = v_cur and x.left_to_pay > 0
       and (x.shipment_id = any (boxes) or (x.shipment_id is null and x.line_id = any (lines)) or x.invoice_key = any (invs))
     order by case when cardinality(invs) > 0 then coalesce(x.invoice_date, x.period_month) end,   -- paying invoices: oldest invoice first
              case when cardinality(invs) > 0 then x.invoice_key end,
              coalesce(x.box_sent_on, x.invoice_date, x.period_month), x.shipment_id nulls last, x.line_id   -- paying boxes: oldest box first
  loop
    exit when left_amt <= 0;
    take := least(left_amt, k.left_to_pay);
    insert into payment_allocations (payment_id, vendor_id, company_code, currency, invoice_key, amount, purchase_line_id, shipment_id)
    values (pid, v_vendor, v_company, v_cur, k.invoice_key, take, k.line_id, k.shipment_id);
    left_amt := left_amt - take;
  end loop;
  return pid;
end $$;

-- PAY-05 AC4: what each payment paid for (boxes, or products not yet boxed)
create view v_payment_paid_for with (security_invoker = true) as
select a.payment_id,
       string_agg(distinct coalesce(box_title(s), 'not boxed: ' || pr.name), ', ') as paid_for,
       sum(a.amount) as linked
  from payment_allocations a
  join purchase_lines pl on pl.id = a.purchase_line_id
  join products pr on pr.id = pl.product_id
  left join shipments s on s.id = a.shipment_id
 where can_view_money()
 group by a.payment_id;
grant select on v_payment_paid_for to authenticated;

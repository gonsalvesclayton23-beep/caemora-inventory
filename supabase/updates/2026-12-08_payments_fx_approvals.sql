-- Update for the live project (8 Dec 2026): PRD-12 price changes need the super admin's approval; PAY-01..04 payments
-- linked to supplier invoices (Pay supplier); FX-01 "Rate has dropped" warning.
-- Run AFTER 2026-12-07_supplier_catalogue.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'relation "price_change_requests" already exists', it has already been applied: nothing to do.
-- Nothing already entered changes (existing payments are not linked to invoices; invoices before 1 Jan 2027 are marked as such).

-- PRD-12: a change to a product's agreed courier rate (Products catalogue) or to the product or courier cost on a Product
--         margins line waits for the super admin's approval. Setting a first rate, or a new margin line, needs none.
-- PAY-01..04: payments made from the UK are linked to the supplier's invoices (what the India team entered): each invoice
--         shows paid / part paid / unpaid; the Pay supplier screen shows, before paying, what went up (red) or down (green)
--         against the last purchase, edits made after entry, courier per kg above usual, missing courier invoices, short or
--         defective units, and the invoice's cost in £ at the rate it was entered on against today's rate. It only informs.
-- FX-01:  when today's ₹/£ rate is more than fx_drop_alert_pct below the rate a product's margin was worked out on, a
--         "Rate has dropped" warning is raised (Dashboard and Issues).

insert into settings (key, value, description) values
  ('fx_drop_alert_pct', '2', 'Warn when today''s ₹/£ rate is this % below the rate a product''s margin uses (FX-01)'),
  ('invoice_payments_from', '"2027-01-01"', 'Invoices from this date are listed as unpaid until a payment is linked to them (PAY-01)')
on conflict (key) do nothing;

-- ================================================================ PRD-12: price changes need the super admin
create table price_change_requests (
  id             bigint generated always as identity primary key,
  kind           text not null check (kind in ('rate_card', 'margin_cost')),
  entity_id      bigint not null,                      -- products.id (rate_card) or margin_products.id (margin_cost)
  label          text not null,                        -- the product's name
  old_values     jsonb not null,
  new_values     jsonb not null,
  summary        text not null,                        -- e.g. "Agreed courier ₹105 → ₹110"
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'superseded', 'withdrawn')),
  requested_by   uuid references profiles (id) default auth.uid(),
  requested_at   timestamptz not null default now(),
  decided_by     uuid references profiles (id),
  decided_at     timestamptz,
  decision_note  text,
  case_id        bigint references cases (id) on delete set null
);
create unique index price_change_one_pending on price_change_requests (kind, entity_id) where status = 'pending';
alter table price_change_requests enable row level security;
create policy read_all on price_change_requests for select to authenticated using (is_active_user());
grant select on price_change_requests to authenticated;              -- changed only through the functions below
create trigger z_audit after insert or update or delete on price_change_requests for each row execute function write_audit();

insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('price_change', 'Approve a price change', false, 'person', false)
on conflict (rule) do nothing;

create view v_price_change_requests with (security_invoker = true) as
select r.*, person_name(r.requested_by) as requested_by_name, person_name(r.decided_by) as decided_by_name
  from price_change_requests r;
grant select on v_price_change_requests to authenticated;

create function price_change_ok() returns boolean language sql stable as $$
  select coalesce(current_setting('app.price_change_ok', true), '') = 'on'
$$;

-- "Agreed courier ₹105 → ₹110; from Jan 2027 → Feb 2027"
create function price_change_summary(p_old jsonb, p_new jsonb) returns text language sql immutable as $$
  select string_agg(format('%s %s → %s',
           case k when 'agreed_courier_per_unit' then 'Agreed courier' when 'agreed_unit_price' then 'Agreed price'
                  when 'agreed_courier_from' then 'from' when 'product_cost' then 'Product cost' when 'courier_cost' then 'Courier cost'
                  when 'agreed_courier_currency' then 'courier currency' when 'agreed_price_currency' then 'price currency'
                  when 'product_cost_currency' then 'product cost currency' when 'courier_currency' then 'courier currency' else k end,
           coalesce(case when jsonb_typeof(p_old -> k) = 'number' then to_char((p_old ->> k)::numeric, 'FM999,999,990.####') else p_old ->> k end, 'none'),
           coalesce(case when jsonb_typeof(p_new -> k) = 'number' then to_char((p_new ->> k)::numeric, 'FM999,999,990.####') else p_new ->> k end, 'none')), '; ' order by k)
    from jsonb_object_keys(p_new) k
   where (p_old -> k) is distinct from (p_new -> k)
$$;

-- a held change: replaces any change still waiting for the same product, and becomes a to-do for the super admin
create function open_price_change(p_kind text, p_id bigint, p_label text, p_old jsonb, p_new jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare rid bigint; cid bigint; boss uuid; old_req price_change_requests; what text := price_change_summary(p_old, p_new);
begin
  for old_req in select * from price_change_requests where kind = p_kind and entity_id = p_id and status = 'pending' for update loop
    update price_change_requests set status = 'superseded', decided_at = now() where id = old_req.id;
    update cases set status = 'resolved', resolution = 'fix', resolution_note = 'Replaced by a newer change', resolved_at = now(), updated_at = now()
     where id = old_req.case_id and status <> 'resolved';
  end loop;
  insert into price_change_requests (kind, entity_id, label, old_values, new_values, summary, requested_by)
  values (p_kind, p_id, p_label, p_old, p_new, what, auth.uid()) returning id into rid;
  boss := coalesce((select id from profiles where role::text = 'super_admin' and active order by created_at limit 1), default_case_admin());
  insert into cases (rule, entity_type, entity_id, title, staff_ok, assigned_to, due_on)
  values ('price_change', case p_kind when 'rate_card' then 'products' else 'margin_products' end, p_id,
          format('Approve %s for %s: %s', case p_kind when 'rate_card' then 'a rate card change' else 'a margin cost change' end, p_label, what),
          false, boss, add_working_days(london_today(), setting_num('case_due_working_days', 3)::int))
  returning id into cid;
  insert into case_events (case_id, by, kind, to_user, note) values (cid, auth.uid(), 'created', boss, 'Asked by ' || coalesce(person_name(auth.uid()), 'someone') || ': ' || what);
  update price_change_requests set case_id = cid where id = rid;
  return rid;
end $$;

-- PRD-12 AC1: an admin's change to an agreed rate is held (the old rate stays) until the super admin approves it
create function hold_rate_card_change() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb;
begin
  if is_super_admin() or is_system() or price_change_ok() or is_importing() or auth.uid() is null then return new; end if;
  o := jsonb_build_object('agreed_courier_per_unit', old.agreed_courier_per_unit, 'agreed_courier_currency', old.agreed_courier_currency,
                          'agreed_courier_from', old.agreed_courier_from, 'agreed_unit_price', old.agreed_unit_price, 'agreed_price_currency', old.agreed_price_currency);
  n := jsonb_build_object('agreed_courier_per_unit', new.agreed_courier_per_unit, 'agreed_courier_currency', new.agreed_courier_currency,
                          'agreed_courier_from', new.agreed_courier_from, 'agreed_unit_price', new.agreed_unit_price, 'agreed_price_currency', new.agreed_price_currency);
  if o = n then return new; end if;
  if old.agreed_courier_per_unit is null and old.agreed_unit_price is null then return new; end if;   -- a first rate needs no approval
  perform open_price_change('rate_card', new.id, new.name, o, n);
  new.agreed_courier_per_unit := old.agreed_courier_per_unit; new.agreed_courier_currency := old.agreed_courier_currency;
  new.agreed_courier_from := old.agreed_courier_from; new.agreed_unit_price := old.agreed_unit_price; new.agreed_price_currency := old.agreed_price_currency;
  return new;
end $$;
create trigger products_rate_hold before update on products for each row execute function hold_rate_card_change();

-- PRD-12 AC2: the same for the product cost and courier cost on a Product margins line (a new line needs no approval)
create function hold_margin_cost_change() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb;
begin
  if is_super_admin() or is_system() or price_change_ok() or is_importing() or auth.uid() is null then return new; end if;
  o := jsonb_build_object('product_cost', old.product_cost, 'product_cost_currency', old.product_cost_currency,
                          'courier_cost', old.courier_cost, 'courier_currency', old.courier_currency);
  n := jsonb_build_object('product_cost', new.product_cost, 'product_cost_currency', new.product_cost_currency,
                          'courier_cost', new.courier_cost, 'courier_currency', new.courier_currency);
  if o = n then return new; end if;
  perform open_price_change('margin_cost', new.id, new.name, o, n);
  new.product_cost := old.product_cost; new.product_cost_currency := old.product_cost_currency;
  new.courier_cost := old.courier_cost; new.courier_currency := old.courier_currency;
  return new;
end $$;
create trigger a_margin_cost_hold before update on margin_products for each row execute function hold_margin_cost_change();

-- PRD-12 AC3: the super admin approves (the new figures are applied) or rejects (nothing changes)
create function decide_price_change(p_request bigint, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r price_change_requests; n jsonb; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not is_super_admin() then raise exception 'Only the super admin can approve or reject a price change.' using errcode = 'P0001'; end if;
  select * into r from price_change_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'This change has already been dealt with.' using errcode = 'P0001'; end if;
  n := r.new_values;
  if p_approve then
    perform set_config('app.price_change_ok', 'on', true);
    if r.kind = 'rate_card' then
      update products set agreed_courier_per_unit = (n ->> 'agreed_courier_per_unit')::numeric,
             agreed_courier_currency = (n ->> 'agreed_courier_currency')::currency_code, agreed_courier_from = (n ->> 'agreed_courier_from')::date,
             agreed_unit_price = (n ->> 'agreed_unit_price')::numeric, agreed_price_currency = (n ->> 'agreed_price_currency')::currency_code
       where id = r.entity_id;
    else
      update margin_products set product_cost = (n ->> 'product_cost')::numeric, product_cost_currency = (n ->> 'product_cost_currency')::currency_code,
             courier_cost = (n ->> 'courier_cost')::numeric, courier_currency = (n ->> 'courier_currency')::currency_code
       where id = r.entity_id;
    end if;
    perform set_config('app.price_change_ok', 'off', true);
  end if;
  update price_change_requests set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = note where id = r.id;
  update cases set status = 'resolved', resolution = 'fix', resolution_note = case when p_approve then 'Approved' else 'Rejected' end || coalesce(': ' || note, ''),
                   resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
   where id = r.case_id and status <> 'resolved';
  if r.case_id is not null then
    insert into case_events (case_id, by, kind, note) values (r.case_id, auth.uid(), 'resolved', case when p_approve then 'Approved' else 'Rejected' end || coalesce(': ' || note, ''));
  end if;
end $$;

-- the person who asked (or an admin) can withdraw it while it waits
create function withdraw_price_change(p_request bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r price_change_requests;
begin
  select * into r from price_change_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'This change has already been dealt with.' using errcode = 'P0001'; end if;
  if r.requested_by is distinct from auth.uid() and not is_admin() then
    raise exception 'Only the person who asked, or an admin, can withdraw this change.' using errcode = 'P0001';
  end if;
  update price_change_requests set status = 'withdrawn', decided_by = auth.uid(), decided_at = now() where id = r.id;
  update cases set status = 'resolved', resolution = 'fix', resolution_note = 'Withdrawn', resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
   where id = r.case_id and status <> 'resolved';
end $$;
grant execute on function decide_price_change(bigint, boolean, text), withdraw_price_change(bigint) to authenticated;

-- ================================================================ PAY-01: payments linked to invoices
create function invoice_key(p_invoice_no text, p_month date) returns text language sql immutable as $$
  select coalesce(nullif(btrim(p_invoice_no), ''), 'month:' || p_month::text)
$$;

alter table payments add column warnings_seen jsonb;   -- PAY-03: what the Pay supplier screen showed when it was recorded

create table payment_allocations (
  id            bigint generated always as identity primary key,
  payment_id    bigint not null references payments (id) on delete cascade,
  vendor_id     bigint not null references vendors (id),
  company_code  text not null references companies (code),
  currency      currency_code not null,
  invoice_key   text not null,
  amount        numeric(14, 2) not null check (amount > 0),
  unique (payment_id, invoice_key)
);
create index on payment_allocations (vendor_id, company_code, currency, invoice_key);
alter table payment_allocations enable row level security;
create policy money_read on payment_allocations for select to authenticated using (can_view_money());
create policy admin_write on payment_allocations for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on payment_allocations to authenticated;
create trigger z_audit after insert or update or delete on payment_allocations for each row execute function write_audit();

-- what is linked never exceeds the payment
create function check_allocation() returns trigger language plpgsql security definer set search_path = public as $$
declare p payments; linked numeric;
begin
  select * into p from payments where id = new.payment_id;
  if p.vendor_id <> new.vendor_id or p.currency <> new.currency then
    raise exception 'A payment can only pay invoices of its own supplier and currency.' using errcode = 'P0001';
  end if;
  select coalesce(sum(amount), 0) into linked from payment_allocations where payment_id = new.payment_id and id <> coalesce(new.id, -1);
  if linked + new.amount > p.amount + 0.005 then
    raise exception 'The invoices linked (%) are more than the payment (%).', linked + new.amount, p.amount using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger a_check_allocation before insert or update on payment_allocations for each row execute function check_allocation();

-- PAY-01 AC1: each supplier invoice with what it cost, what is paid and what is left; and its cost in £ then and now (PAY-04)
create view v_supplier_invoices with (security_invoker = true) as
with today as (select inr_per_gbp from daily_fx_rates order by rate_date desc limit 1),
inv as (
  select pl.vendor_id, pl.company_code, pl.currency, invoice_key(pl.invoice_no, pl.period_month) as invoice_key,
         max(nullif(btrim(pl.invoice_no), '')) as invoice_no, min(pl.invoice_date) as invoice_date, min(pl.period_month) as period_month,
         count(*)::int as lines, sum(pl.qty)::int as units, sum(pl.line_total) as total, sum(pl.goods_total) as goods, sum(pl.courier_total) as courier,
         sum(pl.short_qty)::int as short_units, sum(pl.defective_qty)::int as defective_units,
         sum(pl.line_total_gbp) as gbp_at_entry
    from v_purchase_lines pl
   group by 1, 2, 3, 4
), paid as (
  select a.vendor_id, a.company_code, a.currency, a.invoice_key, sum(a.amount) as paid, max(p.paid_on) as last_paid_on
    from payment_allocations a join payments p on p.id = a.payment_id
   group by 1, 2, 3, 4
)
select i.*, v.name as vendor_name, v.kind as vendor_kind,
       coalesce(p.paid, 0) as paid, round(i.total - coalesce(p.paid, 0), 2) as left_to_pay, p.last_paid_on,
       case when i.total - coalesce(p.paid, 0) <= 0.005 then 'paid' when coalesce(p.paid, 0) > 0 then 'part' else 'unpaid' end as pay_status,
       coalesce(i.invoice_date, i.period_month) < coalesce((select (value #>> '{}')::date from settings where key = 'invoice_payments_from'), '2027-01-01') as before_linking,
       case when i.currency = 'INR' and i.gbp_at_entry > 0 then round(i.total / i.gbp_at_entry, 4) end as rate_at_entry,
       (select inr_per_gbp from today) as rate_today,
       case i.currency when 'INR' then round(i.total / nullif((select inr_per_gbp from today), 0), 2) else i.total end as gbp_today,
       (select string_agg(distinct box_title(s), ', ') from purchase_lines pl2 join shipment_items si on si.purchase_line_id = pl2.id join shipments s on s.id = si.shipment_id
         where pl2.vendor_id = i.vendor_id and pl2.company_code = i.company_code and pl2.currency = i.currency
           and invoice_key(pl2.invoice_no, pl2.period_month) = i.invoice_key) as boxes
  from inv i
  join vendors v on v.id = i.vendor_id
  left join paid p using (vendor_id, company_code, currency, invoice_key)
 where can_view_money();
grant select on v_supplier_invoices to authenticated;

-- PAY-03 AC1: per line, what to look at before paying
create view v_invoice_line_checks with (security_invoker = true) as
select pl.id as line_id, pl.vendor_id, pl.company_code, pl.currency, invoice_key(pl.invoice_no, pl.period_month) as invoice_key,
       pl.product_id, p.name as product_name, pl.qty, pl.unit_price, pl.courier_per_unit, pl.increase_reason,
       pl.short_qty, pl.defective_qty, pl.created_at,
       prev.unit_price as prev_price, prev.courier_per_unit as prev_courier, prev.invoice_no as prev_invoice, prev.period_month as prev_month,
       e.edits, e.last_edit,
       bx.worst_vs_usual_pct, bx.boxes_without_courier_invoice
  from purchase_lines pl
  join products p on p.id = pl.product_id
  left join lateral previous_line_cost(pl.vendor_id, pl.product_id, pl.currency, pl.period_month, pl.id) prev on pl.category = 'stock'
  left join lateral (
    select count(*)::int as edits,
           (array_agg(jsonb_build_object('by', person_name(a.changed_by), 'at', a.changed_at,
                       'price', jsonb_build_array(a.old_data -> 'unit_price', a.new_data -> 'unit_price'),
                       'courier', jsonb_build_array(a.old_data -> 'courier_per_unit', a.new_data -> 'courier_per_unit'),
                       'qty', jsonb_build_array(a.old_data -> 'qty', a.new_data -> 'qty')) order by a.changed_at desc))[1] as last_edit
      from audit_log a
     where a.table_name = 'purchase_lines' and a.row_key = pl.id::text and a.action = 'UPDATE'
       and ((a.old_data -> 'unit_price') is distinct from (a.new_data -> 'unit_price')
            or (a.old_data -> 'courier_per_unit') is distinct from (a.new_data -> 'courier_per_unit')
            or (a.old_data -> 'qty') is distinct from (a.new_data -> 'qty'))
  ) e on e.edits > 0
  left join lateral (
    select max(b.vs_usual_pct) as worst_vs_usual_pct,
           count(*) filter (where not exists (select 1 from courier_invoice_boxes cb where cb.shipment_id = si.shipment_id))::int as boxes_without_courier_invoice
      from shipment_items si left join v_supplier_boxes b on b.shipment_id = si.shipment_id and b.currency = pl.currency
     where si.purchase_line_id = pl.id
  ) bx on true
 where can_view_money();
grant select on v_invoice_line_checks to authenticated;

-- PAY-02: record a payment and link it to invoices, oldest first, up to what is left on each (the rest stays "on account")
create function record_payment(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare pid bigint; left_amt numeric; k record; take numeric;
begin
  if not is_admin() then raise exception 'Only an admin can record payments.' using errcode = 'P0001'; end if;
  if coalesce((p ->> 'amount')::numeric, 0) <= 0 then raise exception 'Enter the amount paid.' using errcode = 'P0001'; end if;
  insert into payments (period_month, company_code, vendor_id, kind, amount, currency, amount_gbp, paid_on, method,
                        paid_from_company, paid_from, reference, notes, warnings_seen)
  values ((p ->> 'period_month')::date, p ->> 'company_code', (p ->> 'vendor_id')::bigint, coalesce(p ->> 'kind', 'other')::payment_kind,
          (p ->> 'amount')::numeric, coalesce(p ->> 'currency', 'INR')::currency_code, nullif(p ->> 'amount_gbp', '')::numeric,
          nullif(p ->> 'paid_on', '')::date, nullif(p ->> 'method', ''), nullif(p ->> 'paid_from_company', ''), nullif(p ->> 'paid_from', ''),
          nullif(p ->> 'reference', ''), nullif(p ->> 'notes', ''), p -> 'warnings_seen')
  returning id, amount into pid, left_amt;
  for k in
    select i.invoice_key, i.left_to_pay from v_supplier_invoices i
     where i.vendor_id = (p ->> 'vendor_id')::bigint and i.company_code = p ->> 'company_code' and i.currency = coalesce(p ->> 'currency', 'INR')::currency_code
       and i.invoice_key in (select jsonb_array_elements_text(coalesce(p -> 'invoices', '[]')))
       and i.left_to_pay > 0
     order by coalesce(i.invoice_date, i.period_month), i.invoice_key
  loop
    exit when left_amt <= 0;
    take := least(left_amt, k.left_to_pay);
    insert into payment_allocations (payment_id, vendor_id, company_code, currency, invoice_key, amount)
    values (pid, (p ->> 'vendor_id')::bigint, p ->> 'company_code', coalesce(p ->> 'currency', 'INR')::currency_code, k.invoice_key, take);
    left_amt := left_amt - take;
  end loop;
  return pid;
end $$;
grant execute on function record_payment(jsonb) to authenticated;

-- PAY-04 AC2: the rate Wise gave against that day's ECB rate
create view v_payment_rates with (security_invoker = true) as
select p.id, p.vendor_id, p.company_code, p.paid_on, p.amount, p.currency, p.amount_gbp, p.fx_rate as wise_rate,
       d.inr_per_gbp as ecb_rate, d.rate_date as ecb_date,
       case when p.fx_rate > 0 and d.inr_per_gbp > 0 then round((p.fx_rate - d.inr_per_gbp) / d.inr_per_gbp * 100, 2) end as wise_vs_ecb_pct,
       (select coalesce(sum(a.amount), 0) from payment_allocations a where a.payment_id = p.id) as linked
  from payments p
  left join lateral (select * from daily_rate_for(p.paid_on)) d on p.paid_on is not null
 where can_view_money();
grant select on v_payment_rates to authenticated;

-- ================================================================ FX-01: the rate has dropped
create function refresh_fx_drop_flag() returns void
language plpgsql security definer set search_path = public as $$
declare today daily_fx_rates; pct numeric := setting_num('fx_drop_alert_pct', 2); n int; top numeric;
begin
  select * into today from daily_fx_rates order by rate_date desc limit 1;
  if not found then return; end if;
  select count(*), max(fx_rate) into n, top from margin_products
   where fx_rate > 0 and (fx_rate - today.inr_per_gbp) / fx_rate * 100 > pct
     and (product_cost_currency = 'INR' or courier_currency = 'INR');
  perform set_flag('fx_rate_drop', 'warning', 'daily_fx_rates', 1, null, null, n > 0,
    format('The ₹/£ rate has dropped to %s (%s): %s product margin%s worked out at a higher rate (up to %s, %s%% lower now). Their profit may be lower.',
           to_char(today.inr_per_gbp, 'FM990.00'), to_char(today.rate_date, 'DD Mon YYYY'), n, case when n = 1 then ' was' else 's were' end,
           to_char(top, 'FM990.00'), to_char(round((top - today.inr_per_gbp) / nullif(top, 0) * 100, 1), 'FM990.0')),
    jsonb_build_object('rate', today.inr_per_gbp, 'rate_date', today.rate_date, 'products', n, 'highest', top, 'threshold_pct', pct));
end $$;
grant execute on function refresh_fx_drop_flag() to authenticated;

create function fx_rates_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform refresh_fx_drop_flag(); return null; end $$;
create trigger y_fx_drop after insert or update on daily_fx_rates for each statement execute function fx_rates_changed();

create or replace function refresh_daily_checks() returns void language plpgsql security definer set search_path = public as $$
begin
  perform refresh_count_overdue();
  perform refresh_dispatch_flags();
  perform refresh_shipment_link_flags();
  perform refresh_return_flags();
  perform refresh_courier_invoice_flags();
  perform refresh_fx_drop_flag();
end $$;

insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('fx_rate_drop', 'Rate has dropped', false, 'person', false)
on conflict (rule) do nothing;

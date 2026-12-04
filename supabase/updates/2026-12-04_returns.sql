-- Update for the live project (4 Dec 2026): RET-01..RET-05 Returns (customer returns and Amazon removals), and the losses
-- register extended (reasons, sources, reimbursements).
-- Run AFTER 2026-12-01_issues.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'relation "return_lists" already exists', it has already been applied: nothing to do.
-- Losses already recorded keep every figure; they get a reason and a source to match their type.

-- RET-01..RET-05: Returns. Customer returns (eBay, Amazon FBM, Shopify, OnBuy, Etsy) and Amazon removal orders come back to
-- 2 Copperfield Crescent; each is received (split by condition), given an action, and anything that can't be sold again
-- becomes a loss. Problems become cases (FLG-03). Every list and number of days is an admin setting.
-- The losses table (LOS-01..04, 28 Nov 2026) is extended, not replaced: one register, "Refunds & losses" (LOS-05..07).

-- ---------------------------------------------------------------- the admin's lists and settings
create table return_lists (
  kind        text not null check (kind in ('condition', 'action', 'loss_reason', 'carrier', 'platform', 'return_reason')),
  code        text not null,
  label       text not null,
  sort_order  integer not null default 100,
  active      boolean not null default true,
  effect      text check (effect in ('stock', 'refurbish', 'fba', 'loss', 'none')),   -- actions: what choosing it does
  track_url   text,                                                                   -- carriers: the tracking page, {n} = number
  primary key (kind, code),
  constraint action_has_effect check ((kind = 'action') = (effect is not null))
);
insert into return_lists (kind, code, label, sort_order, effect, track_url) values
  ('condition', 'new_unopened', 'New/Unopened', 1, null, null),
  ('condition', 'opened_sellable', 'Opened/Sellable', 2, null, null),
  ('condition', 'opened_unsellable', 'Opened/Unsellable', 3, null, null),
  ('action', 'back_to_inventory', 'Back to inventory', 1, 'stock', null),
  ('action', 'refurbish', 'Refurbish for resale', 2, 'refurbish', null),
  ('action', 'send_to_fba', 'Send to Amazon FBA', 3, 'fba', null),
  ('action', 'dispose', 'Dispose', 4, 'loss', null),
  ('loss_reason', 'shipment_shortage', 'Shipment shortage', 1, null, null),
  ('loss_reason', 'damaged_return', 'Damaged return', 2, null, null),
  ('loss_reason', 'expired', 'Expired', 3, null, null),
  ('loss_reason', 'disposed_unsellable', 'Disposed (unsellable)', 4, null, null),
  ('loss_reason', 'liquidation', 'Liquidation', 5, null, null),
  ('loss_reason', 'hazmat', 'Hazmat', 6, null, null),
  ('loss_reason', 'lost_in_post', 'Lost in post', 7, null, null),
  ('loss_reason', 'wrong_item', 'Wrong item', 8, null, null),
  ('loss_reason', 'refunded_no_return', 'Refunded without return', 9, null, null),   -- the 28 Nov "refunded, not returned" type
  ('loss_reason', 'other', 'Other', 99, null, null),
  ('carrier', 'royal_mail', 'Royal Mail', 1, null, 'https://www.royalmail.com/track-your-item#/tracking-results/{n}'),
  ('carrier', 'evri', 'Evri', 2, null, 'https://www.evri.com/track/parcel/{n}'),
  ('carrier', 'dpd', 'DPD', 3, null, 'https://track.dpd.co.uk/parcels/{n}'),
  ('carrier', 'parcelforce', 'Parcelforce', 4, null, 'https://www.parcelforce.com/track-trace?trackNumber={n}'),
  ('carrier', 'ups', 'UPS', 5, null, 'https://www.ups.com/track?tracknum={n}'),
  ('carrier', 'other', 'Other', 99, null, null),
  ('platform', 'EBAY', 'eBay', 1, null, null),
  ('platform', 'AMAZON_FBM', 'Amazon FBM', 2, null, null),
  ('platform', 'SHOPIFY', 'Shopify', 3, null, null),
  ('platform', 'ONBUY', 'OnBuy', 4, null, null),
  ('platform', 'ETSY', 'Etsy', 5, null, null),
  ('return_reason', 'doesnt_fit', 'Doesn''t fit', 1, null, null),
  ('return_reason', 'defective', 'Item defective', 2, null, null),
  ('return_reason', 'wrong_item_ordered', 'Ordered the wrong item', 3, null, null),
  ('return_reason', 'not_as_described', 'Item didn''t match description', 4, null, null),
  ('return_reason', 'not_collected', 'Buyer didn''t pick up the package', 5, null, null),
  ('return_reason', 'other', 'Other', 99, null, null);
alter table return_lists enable row level security;
create policy read_all on return_lists for select to authenticated using (is_active_user());
create policy admin_write on return_lists for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on return_lists to authenticated;
create trigger z_audit after insert or update or delete on return_lists for each row execute function write_audit();

insert into settings (key, value, description) values
  ('returns_chase_days', '14', 'Returns: days in transit (since the tracking date) before a "Chase return" case'),
  ('frequent_returns_count', '3', 'Returns: this many customer returns of one product…'),
  ('frequent_returns_days', '30', '…within this many days raises a "Frequent returns" warning')
on conflict (key) do nothing;

create function return_label(p_kind text, p_code text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select label from return_lists where kind = p_kind and code = p_code), p_code)
$$;

-- ---------------------------------------------------------------- losses: one register (extends LOS-01..04)
alter table losses alter column type drop not null;
alter table losses
  add column reason          text,
  add column source          text check (source in ('shipment_shortage', 'customer_return', 'amazon_removal', 'disposal', 'manual')),
  add column return_id       bigint,
  add column return_part_id  bigint,
  add column shipment_item_id bigint references shipment_items (id) on delete set null,
  add column case_id         bigint references cases (id) on delete set null,
  add column unit_cost_inr   numeric(12, 4) check (unit_cost_inr >= 0),     -- shown separately when the landed cost was in ₹
  add column value_by_hand   boolean not null default false,               -- no landed cost: the value was entered by hand
  add column import_ref      text;
-- the losses already recorded get a reason and a source (a quiet fix: not a change anyone made)
alter table losses disable trigger user;
update losses set reason = case type when 'lost_in_transit' then 'lost_in_post' when 'damaged_return' then 'damaged_return'
                                     when 'refunded_no_return' then 'refunded_no_return' when 'expired' then 'expired' else 'other' end,
                  source = case when shipment_id is not null then 'shipment_shortage' else 'manual' end
 where reason is null;
alter table losses enable trigger user;
alter table losses alter column reason set not null, alter column source set not null, alter column source set default 'manual';
-- a loss saved with only a type (the 28 Nov Losses form) gets the matching reason
create function losses_reason() returns trigger language plpgsql as $$
begin
  if new.reason is null then
    new.reason := case new.type when 'lost_in_transit' then 'lost_in_post' when 'damaged_return' then 'damaged_return'
                                when 'refunded_no_return' then 'refunded_no_return' when 'expired' then 'expired' else 'other' end;
  end if;
  return new;
end $$;
create trigger a_losses_reason before insert or update on losses for each row execute function losses_reason();

-- LOS-06: money paid back against a loss (e.g. an Amazon reimbursement)
create table loss_reimbursements (
  id           bigint generated always as identity primary key,
  loss_id      bigint not null references losses (id) on delete cascade,
  paid_on      date not null,
  amount       numeric(12, 2) not null check (amount > 0),
  currency     text not null default 'GBP' check (currency in ('GBP', 'INR')),
  units        integer check (units > 0),          -- how many of the loss's units it covers
  reference    text,                               -- e.g. the Amazon reimbursement ID
  case_id      bigint references cases (id) on delete set null,
  recorded_by  uuid references profiles (id) default auth.uid(),
  recorded_at  timestamptz not null default now(),
  import_ref   text
);
alter table loss_reimbursements enable row level security;
create policy read_all on loss_reimbursements for select to authenticated using (is_active_user());
create policy staff_insert on loss_reimbursements for insert to authenticated with check (is_staff());
create policy staff_update on loss_reimbursements for update to authenticated using (is_staff()) with check (is_staff());
create policy admin_delete on loss_reimbursements for delete to authenticated using (is_admin());
grant select, insert, update, delete on loss_reimbursements to authenticated;
create trigger z_audit after insert or update or delete on loss_reimbursements for each row execute function write_audit();

-- ---------------------------------------------------------------- RET-01: the register
create table returns (
  id                bigint generated always as identity primary key,
  kind              text not null check (kind in ('customer', 'removal')),
  company_code      text not null references companies (code),
  platform          text,                         -- customer returns: from the platform list
  product_id        bigint references products (id),
  product_text      text,                         -- the product as typed or imported
  matched_by        text check (matched_by in ('fnsku', 'asin', 'name', 'chosen', 'none')),
  asin              text,
  fnsku             text,
  qty               integer not null check (qty > 0),          -- customer: units returned; removal: removal quantity
  dispatched_qty    integer check (dispatched_qty >= 0),       -- removal: what Amazon dispatched
  removal_order_id  text,
  removal_date      date,
  return_reason     text,
  buyer             text,
  order_ref         text,                         -- the platform's order or shipment ID
  carrier           text,
  tracking_no       text,
  tracking_date     date,
  refund_gbp        numeric(12, 2) check (refund_gbp >= 0),    -- refunded to the buyer
  received_on       date,
  received_qty      integer check (received_qty >= 0),
  received_by       uuid references profiles (id),             -- always the person signed in
  received_by_name  text,                         -- imported rows only (the name written in the sheet)
  not_received      boolean not null default false,            -- a "Chase return" case closed as not found
  short_outcome     text,                         -- how a shortage was settled (not_recovered / reimbursed)
  reimb_outcome     text,                         -- removals with disposals: reimbursed / not_reimbursed
  notes             text,
  import_ref        text,
  created_by        uuid references profiles (id) default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index returns_kind_idx on returns (kind, tracking_date desc);
create index returns_product_idx on returns (product_id);
alter table losses add constraint losses_return_fk foreign key (return_id) references returns (id) on delete set null;

create table return_parts (
  id               bigint generated always as identity primary key,
  return_id        bigint not null references returns (id) on delete cascade,
  condition        text not null,
  qty              integer not null check (qty > 0),
  action           text,
  action_on        date,
  action_by        uuid references profiles (id),
  action_remark    text,
  state            text not null default 'pending' check (state in ('pending', 'done', 'refurbishing', 'refurbished', 'to_fba', 'sent_fba')),
  fba_shipment_ref text,
  fba_sent_on      date,
  loss_id          bigint references losses (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index return_parts_return_idx on return_parts (return_id);
alter table losses add constraint losses_return_part_fk foreign key (return_part_id) references return_parts (id) on delete set null;

-- RET-01: the product is matched to the catalogue by FNSKU, then ASIN, then name. Never created here.
create function return_before() returns trigger language plpgsql security definer set search_path = public as $$
declare pid bigint;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_by := coalesce(auth.uid(), new.created_by); end if;
  if new.product_id is not null and (tg_op = 'INSERT' or new.product_id is distinct from old.product_id) then
    if new.matched_by is null or new.matched_by = 'none' then new.matched_by := 'chosen'; end if;
  elsif new.product_id is null then
    pid := null;
    if nullif(btrim(new.fnsku), '') is not null then
      select product_id into pid from listings where upper(fnsku) = upper(btrim(new.fnsku)) order by (company_code = new.company_code) desc, id limit 1;
      if pid is not null then new.matched_by := 'fnsku'; end if;
    end if;
    if pid is null and nullif(btrim(new.asin), '') is not null then
      select product_id into pid from listings where upper(asin) = upper(btrim(new.asin)) order by (company_code = new.company_code) desc, id limit 1;
      if pid is not null then new.matched_by := 'asin'; end if;
    end if;
    if pid is null and nullif(btrim(new.product_text), '') is not null then
      select id into pid from products where lower(btrim(name)) = lower(btrim(new.product_text)) order by active desc, id limit 1;
      if pid is not null then new.matched_by := 'name'; end if;
    end if;
    new.product_id := pid;
    if pid is null then new.matched_by := 'none'; end if;
  end if;
  return new;
end $$;
create trigger b_return before insert or update on returns for each row execute function return_before();

alter table returns enable row level security;
alter table return_parts enable row level security;
create policy read_all on returns for select to authenticated using (is_active_user());
create policy staff_insert on returns for insert to authenticated with check (is_staff());
create policy staff_update on returns for update to authenticated using (is_staff()) with check (is_staff());
create policy admin_delete on returns for delete to authenticated using (is_admin());
create policy read_all on return_parts for select to authenticated using (is_active_user());
grant select, insert, update, delete on returns to authenticated;
grant select on return_parts to authenticated;      -- parts are written by the functions below
create trigger z_audit after insert or update or delete on returns for each row execute function write_audit();
create trigger z_audit after insert or update or delete on return_parts for each row execute function write_audit();

-- what was expected back, and the status (In transit, Received, Actioned, Not received)
create function return_expected(r returns) returns integer language sql immutable as $$
  select case when r.kind = 'removal' then coalesce(r.dispatched_qty, r.qty) else r.qty end
$$;
create function return_status(r returns) returns text language sql stable security definer set search_path = public as $$
  select case when r.received_qty is null then case when r.not_received then 'not_received' else 'in_transit' end
              when not exists (select 1 from return_parts p where p.return_id = r.id) then case when r.received_qty = 0 then 'actioned' else 'received' end
              when exists (select 1 from return_parts p where p.return_id = r.id and p.action is null) then 'received'
              else 'actioned' end
$$;
-- "removal 261112U1E, Colgate…" or "eBay return VX628237048GB, Mercedes…"
create function return_title(r returns) returns text language sql stable security definer set search_path = public as $$
  select case when r.kind = 'removal' then 'removal ' || coalesce(r.removal_order_id, '#' || r.id)
              else return_label('platform', r.platform) || ' return ' || coalesce(r.tracking_no, r.order_ref, '#' || r.id) end
         || coalesce(', ' || coalesce((select name from products where id = r.product_id), r.product_text), '')
$$;

create view v_returns with (security_invoker = true) as
select r.*, return_status(r) as status, return_expected(r) as expected_qty,
       case when r.received_qty is null then null else greatest(return_expected(r) - r.received_qty, 0) end as short_qty,
       coalesce(p.name, r.product_text) as product_name, c.name as company_name,
       return_label('platform', r.platform) as platform_label, return_label('carrier', r.carrier) as carrier_label,
       (select track_url from return_lists where kind = 'carrier' and code = r.carrier) as track_url,
       coalesce(person_name(r.received_by), r.received_by_name) as received_by_display, person_name(r.created_by) as created_by_name,
       coalesce(r.tracking_date, r.removal_date, r.created_at::date) as return_date
  from returns r left join products p on p.id = r.product_id join companies c on c.code = r.company_code;
grant select on v_returns to authenticated;

create view v_return_parts with (security_invoker = true) as
select rp.*, return_label('condition', rp.condition) as condition_label, return_label('action', rp.action) as action_label,
       person_name(rp.action_by) as action_by_name
  from return_parts rp;
grant select on v_return_parts to authenticated;

-- RET-03 AC4: items to go back to Amazon FBA
create view v_returns_to_fba with (security_invoker = true) as
select rp.id as part_id, rp.return_id, rp.qty, rp.action_on, person_name(rp.action_by) as action_by_name, rp.action_remark,
       return_label('condition', rp.condition) as condition_label, r.company_code, r.kind, r.removal_order_id, r.fnsku, r.asin,
       coalesce(p.name, r.product_text) as product_name
  from return_parts rp join returns r on r.id = rp.return_id left join products p on p.id = r.product_id
 where rp.state = 'to_fba';
grant select on v_returns_to_fba to authenticated;

-- ---------------------------------------------------------------- stock: returned units go back to home stock (INV-06)
alter table stock_events drop constraint stock_events_kind_check;
alter table stock_events add constraint stock_events_kind_check check (kind in ('count', 'delivery', 'delivery_correction', 'return'));
alter table stock_events add column return_id bigint references returns (id) on delete set null,
                         add column return_part_id bigint references return_parts (id) on delete set null;

create or replace view v_inventory with (security_invoker = true) as
with last_count as (
  select distinct on (product_id) product_id, id, qty, session_id from stock_events where kind = 'count' order by product_id, id desc
), since as (
  select e.product_id, sum(e.qty)::integer as received
    from stock_events e left join last_count lc on lc.product_id = e.product_id
   where e.kind in ('delivery', 'delivery_correction', 'return') and (lc.id is null or e.id > lc.id)
   group by e.product_id
), last_buy as (
  select distinct on (product_id) product_id, vendor_name, unit_price, currency, invoice_date, period_month
    from v_purchase_lines where unit_price is not null order by product_id, period_month desc, id desc
), base as (
  select p.id as product_id, p.name, lc.qty as counted, cs.counted_on, cs.counted_by, coalesce(s.received, 0) as received_since,
         case when lc.id is null and s.received is null then null else coalesce(lc.qty, 0) + coalesce(s.received, 0) end as stock,
         coalesce(lc.session_id = (select max(id) from count_sessions), false) as in_last_count,
         ii.reorder_level, ii.reorder_qty, ii.on_order_ref, ii.on_order_date, ii.on_order_by,
         lb.vendor_name as last_supplier, lb.unit_price as last_price, lb.currency as last_price_currency,
         ii.owner_colleague_id
    from products p
    left join last_count lc on lc.product_id = p.id
    left join count_sessions cs on cs.id = lc.session_id
    left join since s on s.product_id = p.id
    left join inventory_items ii on ii.product_id = p.id
    left join last_buy lb on lb.product_id = p.id
   where p.active and p.category = 'stock'
)
select b.product_id, b.name, b.counted, b.counted_on, b.counted_by, b.received_since, b.stock, b.in_last_count,
       b.reorder_level, b.reorder_qty, b.on_order_ref, b.on_order_date, b.on_order_by, b.last_supplier, b.last_price, b.last_price_currency,
       person_name(b.counted_by) as counted_by_name, person_name(b.on_order_by) as on_order_by_name,
       case when b.counted is null then 'not_counted'
            when b.reorder_level is not null and b.stock <= b.reorder_level then case when b.on_order_ref is not null then 'on_order' else 'reorder' end
            else 'ok' end as status,
       b.owner_colleague_id as owner_id, colleague_name(b.owner_colleague_id) as owner_name
  from base b;

create or replace view v_stock_history with (security_invoker = true) as
select e.id, e.product_id, e.kind, e.qty as change, null::integer as old_qty, e.expected_before, e.event_date, e.created_at as at,
       person_name(e.created_by) as by_name, e.shipment_id,
       case when e.shipment_id is null then null else coalesce('box ' || s.box_no, s.amazon_shipment_id, 'box #' || s.id) end as box_label,
       e.return_id, case when e.return_id is null then null else (select case when r.kind = 'removal' then 'removal ' || coalesce(r.removal_order_id, '#' || r.id)
                                       else return_label('platform', r.platform) || ' return ' || coalesce(r.tracking_no, '#' || r.id) end
                                  from returns r where r.id = e.return_id) end as return_label
  from stock_events e left join shipments s on s.id = e.shipment_id
union all
select x.id + 1000000000, e.product_id, 'count_corrected', x.new_qty, x.old_qty, null, e.event_date, x.at, person_name(x.by), null, null, null, null
  from stock_event_edits x join stock_events e on e.id = x.event_id;
grant select on v_inventory, v_stock_history to authenticated;

-- ---------------------------------------------------------------- losses from returns
-- LOS-05 AC2: valued at the product's latest landed cost per unit, in £ (and in ₹ when that purchase was in ₹)
create function make_return_loss(r returns, p_part bigint, p_qty integer, p_reason text, p_case bigint, p_note text, p_on date)
returns bigint language plpgsql security definer set search_path = public as $$
declare lid bigint; gbp numeric; inr numeric;
begin
  if r.product_id is null then raise exception 'Match the product to the catalogue first.' using errcode = 'P0001'; end if;
  if p_qty <= 0 then return null; end if;
  select round(landed_per_unit_gbp, 4), case when currency = 'INR' then round(landed_per_unit_inr, 4) end into gbp, inr
    from v_purchase_lines where product_id = r.product_id and landed_per_unit_gbp is not null and unit_price is not null
   order by period_month desc, id desc limit 1;
  insert into losses (occurred_on, reason, source, company_code, platform, product_id, qty, unit_cost_gbp, unit_cost_inr, return_id, return_part_id,
                      case_id, reference, notes, created_by)
  values (coalesce(p_on, london_today()), p_reason, case r.kind when 'removal' then 'amazon_removal' else 'customer_return' end, r.company_code,
          case when r.kind = 'removal' then 'AMAZON' when r.platform in ('AMAZON_FBM', 'EBAY', 'SHOPIFY', 'ONBUY', 'ETSY', 'TIKTOK') then r.platform else 'OTHER' end,
          r.product_id, p_qty, coalesce(gbp, 0), inr, r.id, p_part, p_case,
          coalesce(r.removal_order_id, r.tracking_no, r.order_ref), p_note, auth.uid())
  returning id into lid;
  return lid;
end $$;

-- ---------------------------------------------------------------- flags and cases for returns (RET-04, RET-05)
insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('chase_return', 'Chase return', true, 'entered_by', true),
  ('removal_short', 'Raise Amazon case (removal)', true, 'entered_by', true),
  ('platform_case', 'Open platform case', true, 'entered_by', true),
  ('check_amazon_reimbursement', 'Check Amazon reimbursement', true, 'entered_by', true),
  ('product_not_in_catalogue', 'Product not in catalogue', false, 'entered_by', true),
  ('frequent_returns', 'Frequent returns', false, 'entered_by', true)
on conflict (rule) do nothing;

-- returns flags open cases too
create or replace function open_case_for_flag(f flags) returns void
language plpgsql security definer set search_path = public as $$
declare r case_rules; who uuid; cid bigint; everyone boolean;
begin
  if flag_on('no_cases') then return; end if;
  select * into r from case_rules where rule = f.rule;
  if not found or not r.creates_case then return; end if;
  if exists (select 1 from cases where flag_id = f.id and status <> 'resolved') then return; end if;
  if f.entity_type not in ('purchase_lines', 'shipments', 'shipment_items', 'payments', 'products', 'inventory', 'returns') then return; end if;
  everyone := r.assign_to = 'everyone' and r.staff_ok and entity_staff_ok(f.entity_type);
  who := case when everyone then null else case_assignee(r, f.entity_type, f.entity_id) end;
  insert into cases (flag_id, rule, entity_type, entity_id, title, staff_ok, assigned_to, shared, due_on)
  values (f.id, f.rule, f.entity_type, f.entity_id, f.message, r.staff_ok and entity_staff_ok(f.entity_type), who, everyone,
          add_working_days(london_today(), setting_num('case_due_working_days', 3)::int))
  returning id into cid;
  insert into case_events (case_id, by, kind, to_user, note)
  values (cid, auth.uid(), 'created', who, 'Raised by the "' || r.label || '" flag' || case when everyone then '; for everyone' else '' end);
end $$;

create or replace function entity_staff_ok(p_entity text) returns boolean language sql immutable as $$
  select p_entity in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory', 'dispatch', 'returns')
$$;
drop policy read_flags on flags;
create policy read_flags on flags for select to authenticated
  using (can_view_money() or (is_staff() and entity_type in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory', 'dispatch', 'returns')));

alter table cases drop constraint cases_outcome_check;
alter table cases add constraint cases_outcome_check
  check (outcome in ('units_found', 'replacement_sent', 'supplier_credit_note', 'amazon_reimbursed', 'not_recovered', 'reimbursed', 'not_reimbursed'));

-- RET-04 AC2: this many customer returns of one product within the days set (counted back from its latest return)
create function refresh_frequent_returns(p_product bigint) returns void
language plpgsql security definer set search_path = public as $$
declare n integer; d date; lim integer := setting_num('frequent_returns_count', 3)::int; days integer := setting_num('frequent_returns_days', 30)::int; nm text;
begin
  if p_product is null then return; end if;
  select max(coalesce(tracking_date, created_at::date)) into d from returns where product_id = p_product and kind = 'customer';
  select count(*) into n from returns where product_id = p_product and kind = 'customer' and coalesce(tracking_date, created_at::date) between d - days and d;
  select name into nm from products where id = p_product;
  perform set_flag('frequent_returns', 'warning', 'products', p_product, null, null, d is not null and n >= lim,
                   format('Frequent returns: %s (%s in %s days)', nm, n, days));
end $$;

-- RET-01 / RET-05: the flags of one return (or all of them), as of a day (the daily check passes today)
create function refresh_return_flags(p_return bigint default null, p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare r returns; t date := coalesce(p_today, london_today()); days integer := setting_num('returns_chase_days', 14)::int;
        m date; exp integer; disposed integer;
begin
  for r in select * from returns where (p_return is null or id = p_return) loop
    m := date_trunc('month', coalesce(r.tracking_date, r.removal_date, r.created_at::date))::date;
    exp := return_expected(r);
    perform set_flag('product_not_in_catalogue', 'warning', 'returns', r.id, m, r.company_code, r.product_id is null,
      'Product not in catalogue: ' || coalesce(nullif(btrim(r.product_text), ''), r.fnsku, r.asin, 'no product given'));
    perform set_flag('chase_return', 'warning', 'returns', r.id, m, r.company_code,
      r.received_qty is null and not r.not_received and r.tracking_date is not null and t > r.tracking_date + days,
      format('Chase return: %s, in transit since %s', return_title(r), to_char(r.tracking_date, 'FMDD Mon YYYY')));
    perform set_flag(case r.kind when 'removal' then 'removal_short' else 'platform_case' end, 'warning', 'returns', r.id, m, r.company_code,
      r.received_qty is not null and r.received_qty < exp and r.short_outcome is null,
      format('%s short, %s', exp - coalesce(r.received_qty, 0), return_title(r)));
    select coalesce(sum(p.qty), 0) into disposed from return_parts p join return_lists a on a.kind = 'action' and a.code = p.action
     where p.return_id = r.id and a.effect = 'loss';
    perform set_flag('check_amazon_reimbursement', 'warning', 'returns', r.id, m, r.company_code,
      r.kind = 'removal' and disposed > 0 and r.reimb_outcome is null,
      format('Check Amazon reimbursement: %s disposed, %s', disposed, return_title(r)));
  end loop;
end $$;

create function return_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_importing() then return null; end if;
  if tg_op = 'DELETE' then
    perform set_flag(x, 'warning', 'returns', old.id, null, null, false, '')
       from unnest(array['product_not_in_catalogue', 'chase_return', 'removal_short', 'platform_case', 'check_amazon_reimbursement']) x;
    perform refresh_frequent_returns(old.product_id);
    return null;
  end if;
  perform refresh_return_flags(new.id);
  perform refresh_frequent_returns(new.product_id);
  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then perform refresh_frequent_returns(old.product_id); end if;
  return null;
end $$;
create trigger y_return_flags after insert or update or delete on returns for each row execute function return_after();

-- ---------------------------------------------------------------- RET-02: receive (split by condition)
create function receive_return(p_return bigint, p_date date, p_qty integer, p_parts jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r returns; x jsonb; total integer := 0;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can receive returns.' using errcode = 'P0001'; end if;
  select * into r from returns where id = p_return for update;
  if not found then raise exception 'Return not found.' using errcode = 'P0001'; end if;
  if p_date is null then raise exception 'Enter the date received.' using errcode = 'P0001'; end if;
  if p_qty is null or p_qty < 0 then raise exception 'Enter the quantity received, 0 or more.' using errcode = 'P0001'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_parts, '[]')) loop
    if not exists (select 1 from return_lists where kind = 'condition' and code = x ->> 'condition') then
      raise exception 'Choose a condition for each part.' using errcode = 'P0001';
    end if;
    if coalesce((x ->> 'qty')::integer, 0) <= 0 then raise exception 'Each part needs a quantity of 1 or more.' using errcode = 'P0001'; end if;
    total := total + (x ->> 'qty')::integer;
  end loop;
  if total <> p_qty then raise exception 'The conditions must add up to the quantity received (%).', p_qty using errcode = 'P0001'; end if;
  if exists (select 1 from return_parts where return_id = p_return and action is not null) then
    raise exception 'Some of these items already have an action, so the receipt can''t be changed.' using errcode = 'P0001';
  end if;
  delete from return_parts where return_id = p_return;
  insert into return_parts (return_id, condition, qty)
  select p_return, e ->> 'condition', (e ->> 'qty')::integer from jsonb_array_elements(coalesce(p_parts, '[]')) e;
  update returns set received_on = p_date, received_qty = p_qty, received_by = auth.uid(), not_received = false where id = p_return;
end $$;

-- ---------------------------------------------------------------- RET-03: the action for each part
create function action_return_part(p_part bigint, p_action text, p_date date, p_remark text, p_loss_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare pt return_parts; r returns; eff text; st text := 'done'; lid bigint;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can choose the action.' using errcode = 'P0001'; end if;
  select * into pt from return_parts where id = p_part for update;
  if not found then raise exception 'Item not found.' using errcode = 'P0001'; end if;
  if pt.action is not null then raise exception 'This item already has an action.' using errcode = 'P0001'; end if;
  select effect into eff from return_lists where kind = 'action' and code = p_action and active;
  if eff is null then raise exception 'Choose an action.' using errcode = 'P0001'; end if;
  select * into r from returns where id = pt.return_id;
  if eff in ('stock', 'loss') and r.product_id is null then raise exception 'Match the product to the catalogue first.' using errcode = 'P0001'; end if;
  if eff = 'stock' then
    insert into stock_events (product_id, kind, qty, event_date, return_id, return_part_id) values (r.product_id, 'return', pt.qty, coalesce(p_date, london_today()), r.id, pt.id);
    perform refresh_reorder_flag(r.product_id);
  elsif eff = 'refurbish' then st := 'refurbishing';
  elsif eff = 'fba' then st := 'to_fba';
  elsif eff = 'loss' then
    if p_loss_reason is not null and not exists (select 1 from return_lists where kind = 'loss_reason' and code = p_loss_reason) then
      raise exception 'Choose a loss reason.' using errcode = 'P0001';
    end if;
    lid := make_return_loss(r, pt.id, pt.qty, coalesce(p_loss_reason, 'disposed_unsellable'), null, nullif(btrim(coalesce(p_remark, '')), ''), coalesce(p_date, london_today()));
  end if;
  update return_parts set action = p_action, action_on = coalesce(p_date, london_today()), action_by = auth.uid(),
                          action_remark = nullif(btrim(coalesce(p_remark, '')), ''), state = st, loss_id = lid
   where id = p_part;
  perform refresh_return_flags(r.id);
end $$;

-- RET-03 AC3: refurbished: into home stock
create function mark_refurbished(p_part bigint, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare pt return_parts; r returns;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can do this.' using errcode = 'P0001'; end if;
  select * into pt from return_parts where id = p_part for update;
  if not found or pt.state <> 'refurbishing' then raise exception 'This item isn''t being refurbished.' using errcode = 'P0001'; end if;
  select * into r from returns where id = pt.return_id;
  insert into stock_events (product_id, kind, qty, event_date, return_id, return_part_id) values (r.product_id, 'return', pt.qty, coalesce(p_date, london_today()), r.id, pt.id);
  perform refresh_reorder_flag(r.product_id);
  update return_parts set state = 'refurbished' where id = p_part;
end $$;

-- RET-03 AC4: sent to Amazon FBA (the FBA shipment it went in)
create function mark_sent_fba(p_part bigint, p_ref text, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare pt return_parts;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can do this.' using errcode = 'P0001'; end if;
  select * into pt from return_parts where id = p_part for update;
  if not found or pt.state <> 'to_fba' then raise exception 'This item isn''t waiting to go to FBA.' using errcode = 'P0001'; end if;
  if nullif(btrim(coalesce(p_ref, '')), '') is null then raise exception 'Enter the FBA shipment ID.' using errcode = 'P0001'; end if;
  update return_parts set state = 'sent_fba', fba_shipment_ref = btrim(p_ref), fba_sent_on = coalesce(p_date, london_today()) where id = p_part;
end $$;

-- ---------------------------------------------------------------- RET-05 AC3: closing a return's case with an outcome
create function resolve_return_case(p_case bigint, p_outcome text, p_gbp numeric, p_ref text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c cases := case_for_actor(p_case); r returns; missing integer; lid bigint; label text; note text := nullif(btrim(coalesce(p_note, '')), '');
        ref text := nullif(btrim(coalesce(p_ref, '')), '');
begin
  if c.entity_type <> 'returns' then raise exception 'This is not a returns case.' using errcode = 'P0001'; end if;
  if c.status = 'resolved' then raise exception 'This case is already resolved.' using errcode = 'P0001'; end if;
  select * into r from returns where id = c.entity_id for update;
  if p_outcome = 'reimbursed' and coalesce(p_gbp, 0) <= 0 then raise exception 'Enter the £ amount reimbursed.' using errcode = 'P0001'; end if;
  if c.rule = 'check_amazon_reimbursement' then
    if p_outcome not in ('reimbursed', 'not_reimbursed') then raise exception 'Choose Reimbursed or Not reimbursed.' using errcode = 'P0001'; end if;
  elsif c.rule in ('chase_return', 'removal_short', 'platform_case') then
    if p_outcome not in ('not_recovered', 'reimbursed') then raise exception 'Choose Not recovered or Reimbursed.' using errcode = 'P0001'; end if;
  else
    raise exception 'This case closes with a note.' using errcode = 'P0001';
  end if;
  -- close the case first, so clearing its flag below does not also mark it "Resolved by fix"
  label := case p_outcome when 'not_recovered' then 'Not recovered' when 'reimbursed' then 'Reimbursed' else 'Not reimbursed' end;
  update cases set status = 'resolved', resolution = 'outcome', outcome = p_outcome, outcome_gbp = p_gbp, external_ref = coalesce(ref, external_ref),
                   resolution_note = note, resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
   where id = c.id;
  insert into case_events (case_id, by, kind, note) values (c.id, auth.uid(), 'outcome',
    label || coalesce(' £' || to_char(p_gbp, 'FM999,990.00'), '') || coalesce(' (' || ref || ')', '') || coalesce(': ' || note, ''));
  if c.rule = 'check_amazon_reimbursement' then
    if p_outcome = 'reimbursed' then
      select id into lid from losses where return_id = r.id and source in ('amazon_removal', 'customer_return') order by id limit 1;
      if lid is null then raise exception 'There is no disposal loss on this removal to reimburse.' using errcode = 'P0001'; end if;
      insert into loss_reimbursements (loss_id, paid_on, amount, currency, reference, case_id) values (lid, london_today(), p_gbp, 'GBP', ref, c.id);
    end if;
    update returns set reimb_outcome = p_outcome where id = r.id;
  else
    missing := case when c.rule = 'chase_return' then return_expected(r) else return_expected(r) - coalesce(r.received_qty, 0) end;
    lid := make_return_loss(r, null, missing, case when c.rule = 'removal_short' then 'shipment_shortage' else 'lost_in_post' end, c.id, note, london_today());
    if p_outcome = 'reimbursed' and lid is not null then
      insert into loss_reimbursements (loss_id, paid_on, amount, currency, units, reference, case_id) values (lid, london_today(), p_gbp, 'GBP', missing, ref, c.id);
    end if;
    if c.rule = 'chase_return' then update returns set not_received = true where id = r.id;
    else update returns set short_outcome = p_outcome where id = r.id; end if;
  end if;
end $$;

-- FLG-04 resolve_cases also takes returns cases (outcome, £, reference)
create or replace function resolve_cases(p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare x jsonb; c cases; n integer := 0;
begin
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Tick at least one case.' using errcode = 'P0001'; end if;
  for x in select * from jsonb_array_elements(p_items) loop
    c := case_for_actor((x ->> 'case')::bigint);
    if c.entity_type = 'shipment_items' and coalesce(x ->> 'outcome', '') <> '' then
      perform resolve_shortage(c.id, x ->> 'outcome', nullif(x ->> 'gbp', '')::numeric, x ->> 'note');
    elsif c.entity_type = 'returns' and coalesce(x ->> 'outcome', '') <> '' then
      perform resolve_return_case(c.id, x ->> 'outcome', nullif(x ->> 'gbp', '')::numeric, x ->> 'ref', x ->> 'note');
    else
      perform resolve_case(c.id, x ->> 'note');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- the case list links a returns case to its return
create or replace view v_cases with (security_invoker = true) as
select c.*, r.label as rule_label, case when c.shared then 'Everyone' else person_name(c.assigned_to) end as assigned_name,
       (c.status <> 'resolved' and c.due_on < london_today()) as overdue,
       case c.entity_type
         when 'purchase_lines' then '/purchases/' || c.entity_id
         when 'shipments' then '/shipments/' || c.entity_id
         when 'shipment_items' then '/shipments/' || (select i.shipment_id from shipment_items i where i.id = c.entity_id)
         when 'payments' then '/reconciliation'
         when 'products' then '/inventory/' || c.entity_id
         when 'inventory' then '/inventory'
         when 'returns' then '/returns/' || c.entity_id
         else '/flags' end as link,
       g.key as group_key, g.label as group_label
  from cases c left join case_rules r on r.rule = c.rule
  left join lateral case_group(c.entity_type, c.entity_id) g on true;
create or replace view v_my_cases with (security_invoker = true) as
select * from v_cases where status <> 'resolved' and (assigned_to = auth.uid() or (shared and is_staff()));
grant select on v_cases, v_my_cases to authenticated;

-- the daily check also chases returns in transit too long
create or replace function refresh_daily_checks() returns void language plpgsql security definer set search_path = public as $$
begin
  perform refresh_count_overdue();
  perform refresh_dispatch_flags();
  perform refresh_shipment_link_flags();
  perform refresh_return_flags();
end $$;

grant execute on function receive_return(bigint, date, integer, jsonb), action_return_part(bigint, text, date, text, text), mark_refurbished(bigint, date),
  mark_sent_fba(bigint, text, date), resolve_return_case(bigint, text, numeric, text, text), refresh_return_flags(bigint, date), return_label(text, text)
  to authenticated;

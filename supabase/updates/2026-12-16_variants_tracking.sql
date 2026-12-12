-- CIMS update, 16 Dec 2026: product variants (packs, PRD-22) and a to-do for boxes with no tracking number (PUR-15).
-- Paste all of this into Supabase -> SQL Editor -> New query and Run once.

-- PRD-22: a product sold as packs (Pack of 2, 3 … ) keeps each pack as its own catalogue product (own CAE ID, ASIN/FNSKU,
-- margin line and stock) linked to the single product it is made from.
alter table products add column variant_of bigint references products (id),
                     add column pack_size integer check (pack_size between 2 and 100);
alter table products add constraint products_variant_both check ((variant_of is null) = (pack_size is null));
create unique index products_variant_pack_uq on products (variant_of, pack_size) where variant_of is not null;
comment on column products.variant_of is 'PRD-22: the single product this pack is made from';
comment on column products.pack_size is 'PRD-22: how many of the single product are in this pack';

create function product_variant_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare base products;
begin
  if new.variant_of is null then return new; end if;
  if new.variant_of = new.id then raise exception 'A product can''t be a variant of itself.' using errcode = 'P0001'; end if;
  select * into base from products where id = new.variant_of;
  if base.variant_of is not null then
    raise exception '% is itself a pack: choose the single product (no variant of a variant).', base.name using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and exists (select 1 from products where variant_of = new.id) then
    raise exception '% has its own variants, so it can''t be a pack of another product.', new.name using errcode = 'P0001';
  end if;
  if exists (select 1 from products where variant_of = new.variant_of and pack_size = new.pack_size and id <> coalesce(new.id, -1)) then
    raise exception '% already has a pack of %.', base.name, new.pack_size using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger a1_product_variant before insert or update of variant_of, pack_size on products
  for each row execute function product_variant_check();

-- PUR-15: a box on its way with no tracking number is flagged as a to-do for whoever entered it.
insert into case_rules (rule, label, creates_case, assign_to, staff_ok)
values ('missing_tracking', 'No tracking number', true, 'entered_by', true)
on conflict (rule) do nothing;

create or replace function refresh_shipment_flags(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  s     record;
  days  numeric := setting_num('in_transit_days', 21);
  dup   bigint;
  t     text := 'shipments';
begin
  select * into s from shipments where id = p_id;
  if not found then
    update flags set status = 'resolved', resolved_at = now(), resolution_note = 'Shipment deleted'
     where entity_type = t and entity_id = p_id and status <> 'resolved' and rule <> 'settled_month_edit';
    return;
  end if;

  perform set_flag('long_in_transit', 'warning', t, s.id, s.period_month, s.company_code,
    s.status = 'in_transit' and coalesce(s.created_on, s.created_at::date) < current_date - days::int,
    format('Shipment %s has been in transit since %s',
           coalesce(s.amazon_shipment_id, s.tracking_no, s.box_no, '#' || s.id),
           to_char(coalesce(s.created_on, s.created_at::date), 'DD Mon YY')));

  select id into dup from shipments
   where id <> s.id and tracking_no is not null and upper(tracking_no) not in ('NA', 'N/A', 'TBA', '')
     and tracking_no = s.tracking_no
   limit 1;
  perform set_flag('duplicate_tracking', 'warning', t, s.id, s.period_month, s.company_code,
    dup is not null, format('Tracking no %s is also used by shipment #%s', s.tracking_no, dup));

  -- PUR-15: no tracking number on a box that is on its way
  perform set_flag('missing_tracking', 'warning', t, s.id, s.period_month, s.company_code,
    s.status = 'in_transit' and nullif(upper(btrim(coalesce(s.tracking_no, ''))), '') is null
      or (s.status = 'in_transit' and upper(btrim(s.tracking_no)) in ('NA', 'N/A', 'TBA')),
    format('Box %s has no tracking number: add it when the supplier sends the label',
           coalesce(s.box_no, s.amazon_shipment_id, '#' || s.id)));
end $$;

-- existing boxes are checked once: they get the flag but no to-do (no flood on day one, as with earlier checks)
do $$
begin
  perform set_config('app.no_cases', 'on', true);
  perform refresh_shipment_flags(id) from shipments where status = 'in_transit';
  perform set_config('app.no_cases', '', true);
end $$;

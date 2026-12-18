-- =====================================================================================================================
-- CIMS update, 18 Dec 2026: FBA box status from Amazon Seller Central (SHP-06), Caemora (CMR) first.
-- Paste the whole file into Supabase -> SQL Editor -> New query and press Run, once. Nothing existing is changed: it adds
-- two tables the server fills from Amazon, a column on box contents for the units Amazon received, and two warnings.
-- The Amazon keys are NOT here: they live only in Vercel (SPAPI_CLIENT_ID, SPAPI_CLIENT_SECRET, SPAPI_REFRESH_TOKEN_CMR).
-- =====================================================================================================================
-- SHP-06 (18 Dec 2026): each FBA box's status and units received come from Amazon Seller Central (Selling Partner API,
-- Fulfillment Inbound). Only the server writes these (with the service key); everyone who can see a box reads them.
-- One Seller Central account per company: a company is "connected" when its key (SPAPI_REFRESH_TOKEN_<CODE>) is in
-- Vercel. Caemora (CMR) first; ARC and Goenche (GOE) later, with no change here.

-- what Amazon last said about the FBA shipment a box belongs to
create table if not exists amazon_inbound (
  shipment_id        bigint primary key references shipments (id) on delete cascade,
  amazon_shipment_id text not null,
  company_code       text references companies (code),
  amazon_status      text not null
                     check (amazon_status in ('WORKING', 'READY_TO_SHIP', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED', 'CHECKED_IN',
                                              'RECEIVING', 'CLOSED', 'CANCELLED', 'DELETED', 'ERROR', 'NOT_FOUND')),
  fulfilment_centre  text,
  units_shipped      integer,
  units_received     integer,
  items              jsonb not null default '[]',   -- [{sku, fnsku, shipped, received}]
  checked_at         timestamptz not null default now(),
  status_changed_at  timestamptz not null default now(),
  received_by_amazon boolean not null default false  -- AC2: this box's receipt was filled in from Amazon
);
alter table amazon_inbound enable row level security;
drop policy if exists read_all on amazon_inbound;
create policy read_all on amazon_inbound for select to authenticated using (is_active_user());
revoke insert, update, delete, truncate on amazon_inbound from anon, authenticated;
grant select on amazon_inbound to authenticated;

-- AC4: when each company's Seller Central account last answered
create table if not exists amazon_connections (
  id            bigint generated always as identity unique,
  company_code  text primary key references companies (code),
  first_tried_at timestamptz not null default now(),
  last_tried_at timestamptz not null default now(),
  last_ok_at    timestamptz,
  last_error    text
);
alter table amazon_connections enable row level security;
drop policy if exists read_all on amazon_connections;
create policy read_all on amazon_connections for select to authenticated using (is_active_user());
revoke insert, update, delete, truncate on amazon_connections from anon, authenticated;
grant select on amazon_connections to authenticated;

-- AC2: the units Amazon said it received for this product in this box ("from Amazon")
alter table shipment_items add column if not exists amazon_received integer;

-- the FNSKUs and SKUs a box's product is known by for its company (its listing, any listing, other SKUs)
create or replace function item_amazon_keys(p_item bigint) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct k) filter (where k is not null and k <> ''), '{}')
    from (
      select upper(btrim(x)) k
        from shipment_items i join purchase_lines pl on pl.id = i.purchase_line_id
        cross join lateral (
          select l.fnsku x from listings l where l.id = pl.listing_id
          union all select l.sku from listings l where l.id = pl.listing_id
          union all select l.fnsku from listings l where l.product_id = pl.product_id and l.company_code = pl.company_code
          union all select l.sku from listings l where l.product_id = pl.product_id and l.company_code = pl.company_code
          union all select ps.sku from product_skus ps where ps.product_id = pl.product_id
        ) keys
       where i.id = p_item
    ) t;
$$;
revoke execute on function item_amazon_keys(bigint) from public, anon, authenticated;

-- The server's Amazon refresh for one company. p_rows: [{amazon_shipment_id, status, fulfilment_centre,
-- items: [{sku, fnsku, shipped, received}]}]; p_error: why Amazon couldn't be reached (null when it answered).
-- Returns how many boxes were updated.
create or replace function store_amazon_inbound(p_company text, p_rows jsonb, p_error text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
  conn      amazon_connections;
  x         jsonb;
  fba       text;
  st        text;
  box       record;
  first_box bigint;
  amz_items jsonb;
  amz_total integer;
  amz_recv  integer;
  cims_total integer;
  problems  text[];
  it        record;
  a         jsonb;
  left_over integer;
  take      integer;
  n         integer := 0;
begin
  -- a settled month doesn't stop Amazon recording a receipt (SHP-03)
  perform set_config('app.bypass_lock', 'on', true);

  insert into amazon_connections as c (company_code, last_tried_at, last_ok_at, last_error)
  values (p_company, now(), case when p_error is null then now() end, p_error)
  on conflict (company_code) do update
     set last_tried_at = now(),
         last_ok_at = case when p_error is null then now() else c.last_ok_at end,
         last_error = p_error
  returning * into conn;

  -- AC4: an info flag once the account hasn't answered for 24 hours; it clears itself when it answers again
  perform set_flag('amazon_unreachable', 'info', 'amazon_connections', conn.id, null, p_company,
    p_error is not null and coalesce(conn.last_ok_at, conn.first_tried_at) < now() - interval '24 hours',
    format('Amazon Seller Central (%s) has not answered since %s: boxes show their last update; receive by hand if needed. %s',
           p_company, to_char(coalesce(conn.last_ok_at, conn.first_tried_at) at time zone 'Europe/London', 'DD Mon YYYY HH24:MI'),
           coalesce(p_error, '')));
  if p_error is not null then return 0; end if;

  for x in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    fba := upper(btrim(x ->> 'amazon_shipment_id'));
    st := upper(coalesce(nullif(x ->> 'status', ''), 'NOT_FOUND'));
    amz_items := coalesce(x -> 'items', '[]');
    select coalesce(sum((i ->> 'shipped')::int), 0), coalesce(sum((i ->> 'received')::int), 0)
      into amz_total, amz_recv from jsonb_array_elements(amz_items) i;

    first_box := null;
    for box in select * from shipments where upper(btrim(amazon_shipment_id)) = fba and company_code = p_company order by id loop
      first_box := coalesce(first_box, box.id);
      insert into amazon_inbound as t (shipment_id, amazon_shipment_id, company_code, amazon_status, fulfilment_centre,
                                       units_shipped, units_received, items, checked_at, status_changed_at)
      values (box.id, fba, p_company, st, x ->> 'fulfilment_centre',
              case when jsonb_array_length(amz_items) > 0 then amz_total end,
              case when jsonb_array_length(amz_items) > 0 then amz_recv end, amz_items, now(), now())
      on conflict (shipment_id) do update
         set amazon_shipment_id = excluded.amazon_shipment_id, company_code = excluded.company_code,
             amazon_status = excluded.amazon_status, fulfilment_centre = coalesce(excluded.fulfilment_centre, t.fulfilment_centre),
             units_shipped = coalesce(excluded.units_shipped, t.units_shipped),
             units_received = coalesce(excluded.units_received, t.units_received),
             items = case when jsonb_array_length(excluded.items) > 0 then excluded.items else t.items end,
             checked_at = now(),
             status_changed_at = case when t.amazon_status is distinct from excluded.amazon_status then now() else t.status_changed_at end;
      n := n + 1;
    end loop;
    if first_box is null or jsonb_array_length(amz_items) = 0 then continue; end if;

    -- AC3: the units in CIMS (all boxes of this FBA shipment) against what Amazon says was shipped, product by product
    problems := '{}';
    select coalesce(sum(i.qty), 0) into cims_total
      from shipment_items i join shipments s on s.id = i.shipment_id
     where upper(btrim(s.amazon_shipment_id)) = fba and s.company_code = p_company;
    if cims_total <> amz_total then
      problems := problems || format('%s units in CIMS, %s on Amazon', cims_total, amz_total);
    end if;
    for it in
      select p.name, sum(i.qty) qty, item_amazon_keys(min(i.id)) keys
        from shipment_items i join shipments s on s.id = i.shipment_id
        join purchase_lines pl on pl.id = i.purchase_line_id join products p on p.id = pl.product_id
       where upper(btrim(s.amazon_shipment_id)) = fba and s.company_code = p_company
       group by p.id, p.name
    loop
      select coalesce(sum((a2 ->> 'shipped')::int), -1) into take from jsonb_array_elements(amz_items) a2
       where upper(btrim(a2 ->> 'fnsku')) = any (it.keys) or upper(btrim(a2 ->> 'sku')) = any (it.keys);
      if take = -1 then problems := problems || format('%s is not on the Amazon shipment (check its FNSKU or SKU)', it.name);
      elsif take <> it.qty then problems := problems || format('%s: %s in CIMS, %s on Amazon', it.name, it.qty, take);
      end if;
    end loop;
    perform set_flag('amazon_units_mismatch', 'warning', 'shipments', first_box, box.period_month, p_company,
      cardinality(problems) > 0,
      format('Units sent don''t match Amazon for %s: %s', fba, array_to_string(problems, '; ')),
      jsonb_build_object('amazon_shipment_id', fba));

    -- AC2: Amazon has closed the shipment and everything matches: fill in the receipt of boxes still on their way
    if st <> 'CLOSED' or cardinality(problems) > 0 then continue; end if;
    for a in select * from jsonb_array_elements(amz_items) loop
      left_over := coalesce((a ->> 'received')::int, 0);
      for it in
        select i.id, i.qty from shipment_items i join shipments s on s.id = i.shipment_id
         where upper(btrim(s.amazon_shipment_id)) = fba and s.company_code = p_company and s.status = 'in_transit'
           and (upper(btrim(a ->> 'fnsku')) = any (item_amazon_keys(i.id)) or upper(btrim(a ->> 'sku')) = any (item_amazon_keys(i.id)))
         order by s.id, i.id
      loop
        take := least(it.qty, greatest(left_over, 0));
        left_over := left_over - take;
        update shipment_items set amazon_received = take, short_qty = it.qty - take,
                                  defective_qty = least(defective_qty, take)
         where id = it.id;
      end loop;
    end loop;
    for box in select * from shipments where upper(btrim(amazon_shipment_id)) = fba and company_code = p_company
                                         and status = 'in_transit' order by id loop
      update shipments
         set status = case when exists (select 1 from shipment_items where shipment_id = box.id and short_qty + defective_qty > 0)
                           then 'received_partial'::shipment_status else 'received'::shipment_status end,
             received_on = current_date, received_by = 'Amazon'
       where id = box.id;
      update amazon_inbound set received_by_amazon = true where shipment_id = box.id;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function store_amazon_inbound(text, jsonb, text) from public, anon, authenticated;
grant execute on function store_amazon_inbound(text, jsonb, text) to service_role;
grant select on shipments, shipment_items, amazon_inbound, amazon_connections to service_role;

-- a box whose FBA ID changes is looked up afresh
create or replace function amazon_id_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if upper(btrim(coalesce(new.amazon_shipment_id, ''))) is distinct from upper(btrim(coalesce(old.amazon_shipment_id, ''))) then
    delete from amazon_inbound where shipment_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists y_amazon_id_changed on shipments;
create trigger y_amazon_id_changed after update of amazon_shipment_id on shipments
  for each row execute function amazon_id_changed();

-- SHP-17 AC5: once a box has its Amazon shipment ID, only the super admin can change or remove it (anyone who edits
-- boxes can add it when it is blank)
create or replace function amazon_id_lock() returns trigger language plpgsql set search_path = public as $$
begin
  if nullif(btrim(coalesce(old.amazon_shipment_id, '')), '') is not null
     and upper(btrim(coalesce(new.amazon_shipment_id, ''))) is distinct from upper(btrim(old.amazon_shipment_id))
     and not is_super_admin() and not is_system() and not is_importing() then
    raise exception 'Only the super admin can change the Amazon shipment ID once it is entered (it is %).', old.amazon_shipment_id
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists a1_amazon_id_lock on shipments;
create trigger a1_amazon_id_lock before update of amazon_shipment_id on shipments
  for each row execute function amazon_id_lock();

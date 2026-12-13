-- CIMS update, 21 Dec 2026: product categories and parent / variant CAE IDs (PRD-23..PRD-26).
-- Paste all of this into Supabase -> SQL Editor -> New query and Run, once.

-- 21 Dec 2026: PRD-23..PRD-26 product categories and the parent / variant structure of the catalogue.
-- * PRD-23: every product has a category, from a list the super admin keeps (41 to begin with).
-- * PRD-24: a variant (pack size, quantity or other variation) keeps its parent product's CAE ID with a letter after it:
--   CAE-00001 is the parent, CAE-00001-A, CAE-00001-B … its variants, in the order they are added. Letters are never reused,
--   even for a discontinued or removed variant; neither ID ever changes; a product can't move to another parent.
-- * PRD-25: a purchase is always of the parent product (the single unit); variants are what is sold.
-- * The packs made under PRD-22 (their own CAE-000NN) become variants of their single product, lettered by pack size:
--   this is the one time their IDs change (their old numbers are not reused).

-- ---------------------------------------------------------------- PRD-23 categories
create table product_categories (
  id          bigint generated always as identity primary key,
  label       text not null constraint product_categories_label_check check (btrim(label) <> ''),
  sort_order  integer not null default 1000,
  active      boolean not null default true,
  created_by  uuid references profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create unique index product_categories_label_uq on product_categories (lower(btrim(label)));
alter table product_categories enable row level security;
create policy read_all on product_categories for select to authenticated using (is_active_user());
create policy super_admin_insert on product_categories for insert to authenticated with check (is_super_admin());
create policy super_admin_update on product_categories for update to authenticated using (is_super_admin()) with check (is_super_admin());
grant select, insert, update on product_categories to authenticated;
create trigger z_audit after insert or update or delete on product_categories for each row execute function write_audit();

insert into product_categories (label, sort_order)
select label, n * 10 from unnest(array[
  'Electronics', 'Computers & Accessories', 'Mobile Phones & Accessories', 'Home & Kitchen', 'Home & Garden', 'Garden & Outdoor',
  'DIY & Tools', 'Beauty & Cosmetics', 'Health & Personal Care', 'Dental & Oral Care', 'Pet Supplies', 'Pest Control', 'Baby Products',
  'Toys & Games', 'Sports & Fitness', 'Clothing & Apparel', 'Shoes & Footwear', 'Bags & Accessories', 'Jewellery & Watches',
  'Books & Stationery', 'Office Products', 'Grocery & Food', 'Automotive & Vehicle Accessories', 'Lighting & Electrical', 'Appliances',
  'Musical Instruments', 'Industrial & Scientific', 'Business & Industrial Supplies', 'Luggage & Travel Accessories',
  'Video Games & Consoles', 'Software', 'Cameras & Photography', 'Collectibles', 'Antiques & Art', 'Coins & Currency',
  'Furniture & Furnishings', 'Kitchenware & Dining', 'Storage & Organisation', 'Craft & Hobbies', 'Safety & Security',
  'Other / Miscellaneous']) with ordinality as t(label, n)
on conflict do nothing;

alter table products add column product_category_id bigint references product_categories (id),
                     add column variant_label text,
                     add column variant_seq integer,
                     add column next_variant_seq integer not null default 0,
                     add column barcode text;
comment on column products.product_category_id is 'PRD-23: the product''s category (a variant has its parent''s)';
comment on column products.variant_label is 'PRD-24: what makes this variant different, e.g. Pack of 2, Single unit, Blue';
comment on column products.variant_seq is 'PRD-24: 1 = A, 2 = B … within the parent; never reused';
comment on column products.next_variant_seq is 'PRD-24: the last variant letter given under this parent (so letters are never reused)';
create index products_category_idx on products (product_category_id);

-- ---------------------------------------------------------------- PRD-24 variants
-- 1 = A … 26 = Z, 27 = AA, 28 = AB …
create function variant_letters(p_n integer) returns text language plpgsql immutable as $$
declare n integer := p_n; s text := '';
begin
  if n is null or n < 1 then return null; end if;
  while n > 0 loop
    s := chr(65 + ((n - 1) % 26)) || s;
    n := (n - 1) / 26;
  end loop;
  return s;
end $$;

alter table products drop constraint products_variant_both;
alter table products drop constraint if exists products_pack_size_check;
drop index products_variant_pack_uq;

-- the PRD-22 packs: label "Pack of N", lettered under their single product by pack size; quiet (no audit, no checks)
alter table products disable trigger user;
update products set variant_label = 'Pack of ' || pack_size where variant_of is not null and variant_label is null;
with seq as (select id, variant_of, row_number() over (partition by variant_of order by pack_size, id) as k from products where variant_of is not null)
update products p set variant_seq = s.k, cae_code = (select b.cae_code from products b where b.id = s.variant_of) || '-' || variant_letters(s.k::int)
  from seq s where s.id = p.id;
update products b set next_variant_seq = (select max(variant_seq) from products v where v.variant_of = b.id)
 where exists (select 1 from products v where v.variant_of = b.id);
alter table products enable trigger user;
alter table margin_products disable trigger user;
update margin_products m set cae_code = p.cae_code from products p where m.product_id = p.id and m.cae_code is distinct from p.cae_code;
alter table margin_products enable trigger user;

alter table products add constraint products_variant_label check ((variant_of is null) = (variant_label is null)),
                     add constraint products_variant_seq check ((variant_of is null) = (variant_seq is null)),
                     add constraint products_pack_size_check check (pack_size is null or pack_size between 1 and 1000),
                     add constraint products_variant_pack check (variant_of is not null or pack_size is null);
create unique index products_variant_seq_uq on products (variant_of, variant_seq) where variant_of is not null;
create unique index products_variant_label_uq on products (variant_of, lower(btrim(variant_label))) where variant_of is not null;

-- the CAE ID: a parent takes the next number; a variant takes its parent's ID and the next letter. Neither ever changes, and
-- a product never moves to another parent (or becomes / stops being a variant).
create or replace function product_cae_code() returns trigger language plpgsql security definer set search_path = public as $$
declare base products;
begin
  if tg_op = 'INSERT' then
    if new.variant_of is null then
      new.cae_code := cae_code(nextval('margin_cae_seq'));      -- whatever was passed in
      new.variant_seq := null;
    else
      select * into base from products where id = new.variant_of for update;   -- one letter at a time per parent
      if not found then raise exception 'The parent product was not found.' using errcode = 'P0001'; end if;
      update products set next_variant_seq = next_variant_seq + 1 where id = base.id returning next_variant_seq into new.variant_seq;
      new.cae_code := base.cae_code || '-' || variant_letters(new.variant_seq);
    end if;
    new.next_variant_seq := 0;
  elsif not is_system() then
    if new.cae_code is distinct from old.cae_code then raise exception 'The CAE ID can''t be changed.' using errcode = 'P0001'; end if;
    if new.variant_of is distinct from old.variant_of then
      raise exception 'A product can''t move to another parent product (or become or stop being a variant): add it as a new variant instead.' using errcode = 'P0001';
    end if;
    if new.variant_seq is distinct from old.variant_seq or new.next_variant_seq < old.next_variant_seq then
      raise exception 'The CAE ID can''t be changed.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger a_product_cae_code on products;
create trigger a_product_cae_code before insert or update of cae_code, variant_of, variant_seq, next_variant_seq on products
  for each row execute function product_cae_code();

-- a variant is of a parent product (not of another variant); it has its parent's category and parent name
create or replace function product_variant_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare base products;
begin
  if new.variant_of is null then return new; end if;
  if new.variant_of = new.id then raise exception 'A product can''t be a variant of itself.' using errcode = 'P0001'; end if;
  select * into base from products where id = new.variant_of;
  if base.variant_of is not null then
    raise exception '% is itself a variant: choose its parent product (no variant of a variant).', base.name using errcode = 'P0001';
  end if;
  if exists (select 1 from products where variant_of = new.variant_of and lower(btrim(variant_label)) = lower(btrim(new.variant_label)) and id <> coalesce(new.id, -1)) then
    raise exception '% already has a variant "%".', base.name, btrim(new.variant_label) using errcode = 'P0001';
  end if;
  new.variant_label := btrim(new.variant_label);
  new.product_category_id := base.product_category_id;
  new.parent_name := base.parent_name;
  return new;
end $$;
drop trigger a1_product_variant on products;
create trigger a1_product_variant before insert or update of variant_of, variant_label, product_category_id, parent_name on products
  for each row execute function product_variant_check();

-- a parent's category or parent name changes for its variants too
create function product_variants_follow() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update products set product_category_id = new.product_category_id, parent_name = new.parent_name
   where variant_of = new.id and (product_category_id, parent_name) is distinct from (new.product_category_id, new.parent_name);
  return null;
end $$;
create trigger y_product_variants_follow after update of product_category_id, parent_name on products
  for each row when (new.variant_of is null) execute function product_variants_follow();

-- ---------------------------------------------------------------- PRD-25 purchases are of the parent (single unit)
create function purchase_line_parent_only() returns trigger language plpgsql set search_path = public as $$
begin
  if new.product_id is not null and (tg_op = 'INSERT' or new.product_id is distinct from old.product_id)
     and exists (select 1 from products where id = new.product_id and variant_of is not null) then
    raise exception 'Buy the parent product (the single unit), not a variant: variants are made up from it.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger a3_parent_only before insert or update of product_id on purchase_lines for each row execute function purchase_line_parent_only();

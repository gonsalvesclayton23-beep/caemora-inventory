-- =====================================================================================================================
-- CIMS SAMPLE CATALOGUE: LOAD (test data only, 21 Dec 2026; remove with delete-sample-catalogue.sql, or simply replace
-- the whole catalogue with the Excel import)
-- Paste the whole file into the Supabase SQL editor and press Run (choose "Run and enable RLS" if asked), after
-- 2026-12-21_categories_variants.sql. Safe to run
-- again: it stops if the sample catalogue is already loaded. No temporary tables (the Supabase editor may run each
-- statement on its own connection).
--
-- So the categories and variants (PRD-23..PRD-26) can be seen filled:
--   Categories   every active parent product with no category gets one, guessed from its name and parent (brand);
--                anything not recognised goes in "Other / Miscellaneous"
--   Variants     the first 10 parent products (CAE ID order) get "Pack of 2" and "Pack of 3" (2x and 3x the cost and
--                courier); the first 2 also get "Gift wrapped" (same cost), a variant that isn't a pack. They are
--                lettered CAE-000NN-A, -B, -C as usual
--   Not touched  names, costs, listings, purchases, stock, margins; products that already have a category or variants
--
-- Every product it changes or adds is listed in the table sample_catalogue, so the delete file undoes exactly these.
-- No audit entries are written while loading.
-- =====================================================================================================================
begin;

-- (if an earlier run stopped part way, running it again finishes it: categories only go to products without one)
do $$ declare loaded boolean := false;
begin
  if to_regclass('public.sample_catalogue') is not null then
    execute 'select exists (select 1 from sample_catalogue where kind = ''variant'')' into loaded;
  end if;
  if loaded then
    raise exception 'The sample catalogue is already loaded. Run delete-sample-catalogue.sql first if you want to load it again.';
  end if;
  if to_regclass('public.product_categories') is null then
    raise exception 'Run supabase/updates/2026-12-21_categories_variants.sql first.';
  end if;
end $$;

create table if not exists sample_catalogue (product_id bigint not null, kind text not null check (kind in ('category', 'variant', 'parent')),
                               category_id bigint, primary key (product_id, kind));
-- a table left by an earlier version of this file, which stopped part way, is brought to this shape
alter table sample_catalogue add column if not exists category_id bigint;
alter table sample_catalogue drop constraint if exists sample_catalogue_kind_check;
alter table sample_catalogue add constraint sample_catalogue_kind_check check (kind in ('category', 'variant', 'parent'));
alter table sample_catalogue drop constraint sample_catalogue_pkey;
alter table sample_catalogue add primary key (product_id, kind);   -- the category given, for 'category' rows
alter table sample_catalogue enable row level security;   -- not readable through the app

alter table products disable trigger z_audit;

-- ---------------------------------------------------------------- 1. a category for every active parent without one
with rules(pattern, label, rank) as (values
  ('tooth|colgate|dental|paradontax|parodontax|floss|oral|mouthwash|sensodyne', 'Dental & Oral Care', 1),
  ('pen\M|pens\M|pencil|uni-?ball|pentonic|cello|reynolds|stamp|trodat|marker|highlighter|notebook|stationery', 'Books & Stationery', 2),
  ('cream|scrub|soap|garnier|maybelline|kajal|pond|lotion|face|skin|hair colou?r|shampoo|sheet mask|lipstick|serum', 'Beauty & Cosmetics', 3),
  ('vicks|balm|eno\M|inhaler|tablet|capsule|sachet|pain|ointment|ketoskin', 'Health & Personal Care', 4),
  ('charger|cable|usb|headphone|earphone|bluetooth|speaker|battery|adapter', 'Electronics', 5),
  ('kitchen|spoon|knife|pan\M|cup\M|mug\M|plate', 'Kitchenware & Dining', 6),
  ('toy|puzzle|game\M|doll', 'Toys & Games', 7),
  ('tea\M|coffee powder|masala|spice|snack|biscuit|noodle', 'Grocery & Food', 8)
),
pick as (
  select distinct on (p.id) p.id, c.id as category_id
    from products p
    join rules r on (coalesce(p.name, '') || ' ' || coalesce(p.parent_name, '')) ~* r.pattern
    join product_categories c on c.label = r.label
   where p.active and p.variant_of is null and p.product_category_id is null
   order by p.id, r.rank
),
other as (
  select p.id, (select id from product_categories where label = 'Other / Miscellaneous') as category_id
    from products p
   where p.active and p.variant_of is null and p.product_category_id is null and p.id not in (select id from pick)
),
done as (
  update products p set product_category_id = x.category_id
    from (select * from pick union all select * from other) x
   where p.id = x.id
  returning p.id, p.product_category_id
)
insert into sample_catalogue (product_id, kind, category_id) select id, 'category', product_category_id from done;

-- ---------------------------------------------------------------- 2. sample variants under 10 parent products
do $$
declare r record; v record; new_id bigint;
begin
  for r in select p.*, row_number() over (order by p.cae_code) as n
             from products p
            where p.active and p.variant_of is null and p.category = 'stock' and p.next_variant_seq = 0
              and not exists (select 1 from products k where k.variant_of = p.id)
            order by p.cae_code limit 10 loop
    for v in select * from (values ('Pack of 2', 2, 1), ('Pack of 3', 3, 2), ('Gift wrapped', null, 3)) as t(label, pack, ord)
              where pack is not null or r.n <= 2 order by ord loop
      insert into products (name, parent_name, category, variant_of, variant_label, pack_size,
                            agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, notes)
      values (r.name || ' - ' || v.label, r.parent_name, r.category, r.id, v.label, v.pack,
              round(r.agreed_unit_price * coalesce(v.pack, 1), 4), r.agreed_price_currency,
              round(r.agreed_courier_per_unit * coalesce(v.pack, 1), 4), r.agreed_courier_currency, 'Sample variant (test data)')
      returning id into new_id;
      insert into sample_catalogue (product_id, kind) values (new_id, 'variant');
    end loop;
  end loop;
end $$;

alter table products enable trigger z_audit;

select kind, count(*) from sample_catalogue group by kind order by kind;
commit;

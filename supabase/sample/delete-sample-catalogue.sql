-- =====================================================================================================================
-- CIMS SAMPLE CATALOGUE: DELETE (21 Dec 2026)
-- Undoes exactly what load-sample-catalogue.sql did (the products are listed in sample_catalogue):
--   * the sample variants are removed, with any listings or other SKUs added to them since; their parents' letters
--     start again from A (the sample letters were never real IDs)
--   * the categories it gave are cleared (products whose category was changed by hand since keep the new one)
-- A sample variant that has since been bought, sold, counted or put on a margin line can't be removed: the delete stops
-- and changes nothing. Paste the whole file into the Supabase SQL editor and press Run.
-- =====================================================================================================================
begin;

do $$ begin
  if to_regclass('public.sample_catalogue') is null then
    raise exception 'No sample catalogue is loaded (the table sample_catalogue does not exist). Nothing to delete.';
  end if;
end $$;

alter table products disable trigger z_audit;
alter table listings disable trigger z_audit;

-- the sample variants' parents, kept before the variants go (no temporary tables: the Supabase editor may run each
-- statement on its own connection)
insert into sample_catalogue (product_id, kind)
select distinct p.variant_of, 'parent' from products p join sample_catalogue s on s.product_id = p.id and s.kind = 'variant'
on conflict do nothing;

delete from listings where product_id in (select product_id from sample_catalogue where kind = 'variant');
delete from product_skus where product_id in (select product_id from sample_catalogue where kind = 'variant');
delete from products where id in (select product_id from sample_catalogue where kind = 'variant');

-- letters start again from A where the parent has no other variants (otherwise after its last real one)
update products b set next_variant_seq = coalesce((select max(variant_seq) from products v where v.variant_of = b.id), 0)
 where b.id in (select product_id from sample_catalogue where kind = 'parent');

-- categories given by the load, unless changed since (the parent's variants follow it)
update products p set product_category_id = null
  from sample_catalogue s
 where s.product_id = p.id and s.kind = 'category'
   and p.product_category_id = s.category_id;

alter table products enable trigger z_audit;
alter table listings enable trigger z_audit;

drop table sample_catalogue;
commit;

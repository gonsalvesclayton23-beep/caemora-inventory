-- =====================================================================================================================
-- CIMS update, 18 Dec 2026: once a box has its Amazon shipment ID, only the super admin can change it (SHP-17).
-- Run AFTER 2026-12-24_amazon_inbound.sql. Paste the whole file into Supabase -> SQL Editor -> New query and press Run,
-- once. Nothing existing is changed. Running it again does no harm.
-- =====================================================================================================================
-- SHP-17 AC5 (18 Dec 2026): once a box has its Amazon shipment ID, only the super admin can change or remove it
-- (anyone who edits boxes can add it when it is blank). Safe to run more than once.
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

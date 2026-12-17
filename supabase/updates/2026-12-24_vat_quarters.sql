-- =====================================================================================================================
-- CIMS update, 24 Dec 2026: VAT by quarter under Sales (SAL-04..SAL-07): each company's VAT quarters and VAT paid.
-- Paste the whole file into Supabase -> SQL Editor -> New query and press Run, once. No data is changed.
-- =====================================================================================================================
-- 24 Dec 2026: SAL-04..SAL-07 VAT by quarter under Sales.
-- SAL-06: each company's VAT quarters (HMRC sets one of three: 3 = Mar/Jun/Sep/Dec, the default; 1 = Jan/Apr/Jul/Oct;
-- 2 = Feb/May/Aug/Nov), changed by an admin. SAL-05: a quarter's VAT recorded as paid (date, amount, reference); who
-- recorded it and when are set by the database. VAT due itself is worked out on the screen from the sales typed in.

alter table companies add column if not exists vat_quarter_end smallint not null default 3;
do $$ begin
  alter table companies add constraint companies_vat_quarter_end check (vat_quarter_end in (1, 2, 3));
exception when duplicate_object then null; end $$;

create or replace function set_vat_quarters(p_code text, p_end smallint) returns void
language plpgsql set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only an admin can change VAT quarters.' using errcode = 'P0001'; end if;
  if p_end not in (1, 2, 3) then raise exception 'Choose one of the three sets of quarters.' using errcode = 'P0001'; end if;
  update companies set vat_quarter_end = p_end where code = p_code;
  if not found then raise exception 'Unknown company %.', p_code using errcode = 'P0001'; end if;
end $$;
grant execute on function set_vat_quarters(text, smallint) to authenticated;

create table if not exists vat_payments (
  id            bigint generated always as identity primary key,
  company_code  text not null references companies (code),
  quarter_end   date not null check (quarter_end = (date_trunc('month', quarter_end) + interval '1 month - 1 day')::date),
  amount_gbp    numeric(14, 2) not null check (amount_gbp > 0),
  paid_on       date not null,
  reference     text,
  recorded_by   uuid references profiles (id) default auth.uid(),
  recorded_at   timestamptz not null default now(),
  unique (company_code, quarter_end)
);

-- who recorded it and when come from the database; a payment can't be dated in the future or before its quarter ended
create or replace function vat_payment_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.recorded_by := coalesce(auth.uid(), new.recorded_by);
  new.recorded_at := now();
  new.reference := nullif(btrim(coalesce(new.reference, '')), '');
  if new.paid_on > current_date then raise exception 'The date paid can''t be in the future.' using errcode = 'P0001'; end if;
  if new.paid_on <= new.quarter_end then raise exception 'VAT for a quarter is paid after the quarter ends.' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists b_vat_payment_touch on vat_payments;
create trigger b_vat_payment_touch before insert or update on vat_payments for each row execute function vat_payment_touch();

alter table vat_payments enable row level security;
drop policy if exists money_read on vat_payments;
create policy money_read on vat_payments for select to authenticated using (can_view_money());
drop policy if exists admin_write on vat_payments;
create policy admin_write on vat_payments for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on vat_payments to authenticated;
drop trigger if exists z_audit on vat_payments;
create trigger z_audit after insert or update or delete on vat_payments for each row execute function write_audit();

create or replace view v_vat_payments with (security_invoker = true) as
select v.*, person_name(v.recorded_by) as recorded_by_name from vat_payments v;
grant select on v_vat_payments to authenticated;

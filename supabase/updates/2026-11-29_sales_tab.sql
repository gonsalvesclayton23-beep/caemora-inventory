-- Update for the live project (29 Nov 2026): SAL-01 sales are entered and changed by the super admin only.
-- Run AFTER 2026-11-29_dispatch_units.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'policy "admin_write" for table "company_sales" does not exist', it has already been applied: nothing to do.
-- No figures change; everyone can still see them.

-- SAL-01: sales are entered and changed by the super admin only; everyone who can sign in reads them (unchanged).
drop policy admin_write on company_sales;
create policy super_admin_write on company_sales for all to authenticated using (is_super_admin()) with check (is_super_admin());

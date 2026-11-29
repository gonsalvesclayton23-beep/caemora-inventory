-- SAL-01: sales are entered and changed by the super admin only; everyone who can sign in reads them (unchanged).
drop policy admin_write on company_sales;
create policy super_admin_write on company_sales for all to authenticated using (is_super_admin()) with check (is_super_admin());

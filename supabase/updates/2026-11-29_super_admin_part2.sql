-- Update for the live project (29 Nov 2026), PART 2 of 2: ROLE-01 super admin rules, and Clayton becomes the super admin.
-- Run AFTER part 1, as a separate query. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says "function guard_super_admin() already exists", it has already been applied: nothing to do.
-- If it says "No login with the email …", nothing was changed: create that login first, then run this again.

-- ROLE-01: the super admin, above admin. They can do everything an admin can; only they change logins (activate,
-- roles, names) and override the monthly ₹/£ rate. There is exactly one super admin, who can't be demoted or
-- deactivated from the app (a direct database fix in Supabase still can, if it is ever needed).
-- Role checks compare text, so this runs in the same transaction as nothing else needing the new value.

create or replace function is_super_admin() returns boolean language sql stable as $$ select coalesce(app_role()::text = 'super_admin', false) $$;
create or replace function is_admin()       returns boolean language sql stable as $$ select coalesce(app_role()::text in ('super_admin', 'admin'), false) $$;
create or replace function is_staff()       returns boolean language sql stable as $$ select coalesce(app_role()::text in ('super_admin', 'admin', 'data_entry'), false) $$;
create or replace function can_view_money() returns boolean language sql stable as $$ select coalesce(app_role()::text in ('super_admin', 'admin', 'viewer'), false) $$;
create or replace function can_dispatch() returns boolean language sql stable as $$
  select coalesce(app_role()::text in ('super_admin', 'admin', 'data_entry', 'dispatch'), false)
$$;
grant execute on function is_super_admin() to authenticated;

-- cases: the super admin can be given any case, like an admin
create or replace function can_take_case(p_user uuid, p_staff_ok boolean) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = p_user and active
                   and (role::text in ('super_admin', 'admin') or (p_staff_ok and role::text = 'data_entry')))
$$;
create or replace function default_case_admin() returns uuid language sql stable security definer set search_path = public as $$
  select id from profiles where role::text in ('super_admin', 'admin') and active order by created_at, id limit 1
$$;

-- only the super admin changes logins; admins still see the list
drop policy admin_update on profiles;
create policy super_admin_update on profiles for update to authenticated using (is_super_admin()) with check (is_super_admin());

create function guard_super_admin() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.role::text = 'super_admin' and (new.role::text <> 'super_admin' or not new.active) and not is_system() then
    raise exception 'The super admin can''t be demoted or deactivated.';
  end if;
  if new.role::text = 'super_admin' and (tg_op = 'INSERT' or old.role::text <> 'super_admin')
     and exists (select 1 from profiles where role::text = 'super_admin' and id <> new.id) then
    raise exception 'There can only be one super admin.';
  end if;
  return new;
end $$;
create trigger b_guard_super_admin before insert or update of role, active on profiles
  for each row execute function guard_super_admin();

-- only the super admin overrides the monthly ₹/£ rate (rates worked out from payments are still written by the system)
drop policy admin_write on fx_rates;
create policy super_admin_write on fx_rates for all to authenticated using (is_super_admin()) with check (is_super_admin());

-- Clayton is the one super admin (his choice, 29 Nov 2026)
do $$
begin
  if not exists (select 1 from profiles where lower(email) = 'gonsalvesclayton23@gmail.com') then
    raise exception 'No login with the email gonsalvesclayton23@gmail.com. Nothing was changed: create the login first, then run this again.';
  end if;
  update profiles set role = 'super_admin', active = true where lower(email) = 'gonsalvesclayton23@gmail.com';
end $$;

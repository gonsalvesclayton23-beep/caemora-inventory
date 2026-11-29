-- Update for the live project (29 Nov 2026), PART 1 of 2: ROLE-01 adds the "super admin" role.
-- Run AFTER 2026-11-29_speed.sql. Paste into Supabase → SQL Editor → New query and Run.
-- Then run PART 2 (2026-11-29_super_admin_part2.sql) as a separate query: Supabase can't use a new role in the same run that adds it.
-- Safe to run twice.

-- ROLE-01: the super admin role. On its own because a new role can't be used in the same transaction that adds it.
alter type user_role add value if not exists 'super_admin' before 'admin';

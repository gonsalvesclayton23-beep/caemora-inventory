-- ROLE-01: the super admin role. On its own because a new role can't be used in the same transaction that adds it.
alter type user_role add value if not exists 'super_admin' before 'admin';

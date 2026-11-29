// ROLE-01: the roles, in order of rank. Safe to use on screen and on the server.
export type Role = 'super_admin' | 'admin' | 'data_entry' | 'viewer' | 'dispatch';
export const ROLE_LABEL: Record<Role, string> = { super_admin: 'Super admin', admin: 'Admin', data_entry: 'Data entry', viewer: 'Viewer', dispatch: 'Dispatch' };

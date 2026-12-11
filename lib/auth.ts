import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

import type { Role } from './roles';
export { ROLE_LABEL, type Role } from './roles';
export interface Profile { id: string; full_name: string; role: Role; active: boolean; email: string | null; error: string | null }

/** The signed-in user's profile, or a redirect to /login. Cached per request. */
export const getProfile = cache(async (): Promise<Profile> => {
  const supabase = await createClient();
  // NFR-10: getClaims checks the login locally when the project's signing keys allow it (no trip to Supabase Auth);
  // otherwise it asks Supabase, as getUser did. The middleware has already refreshed the session.
  const { data: auth } = await supabase.auth.getClaims();
  const claims = auth?.claims as { sub?: string; email?: string } | undefined;
  if (!claims?.sub) redirect('/login');
  const id = claims.sub, email = claims.email ?? null;
  const { data, error } = await supabase.from('profiles').select('id, full_name, role, active').eq('id', id).maybeSingle();
  return {
    error: error ? error.message : data ? null : 'No profile found for this login.',
    id,
    full_name: data?.full_name ?? email ?? 'User',
    role: (data?.role ?? 'data_entry') as Role,
    active: data?.active ?? false,
    email,
  };
});

export const canViewMoney = (p: Profile) => p.role === 'super_admin' || p.role === 'admin' || p.role === 'viewer';
/** The super admin has every admin right (ROLE-01 AC1). */
export const isAdmin = (p: Profile) => p.role === 'super_admin' || p.role === 'admin';
/** ROLE-01: only the super admin changes logins and overrides the monthly ₹/£ rate. */
/** Admins and the India team enter data; viewers and Dispatch logins read (Dispatch enters only the daily dispatch figure). */
export const isStaff = (p: Profile) => p.role === 'super_admin' || p.role === 'admin' || p.role === 'data_entry';
export const isSuperAdmin = (p: Profile) => p.role === 'super_admin';

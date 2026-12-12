import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { freshSession } from '@/lib/sessionCookie';

/**
 * Refreshes the auth cookie on every request and sends signed-out visitors to /login.
 * NFR-07: one check only (getClaims verifies the login locally when the project's signing keys allow it). The Dispatch
 * check (DSP-01) is done in the app layout, which reads the profile anyway; the path is passed on in x-pathname.
 */
export async function updateSession(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-pathname', request.nextUrl.pathname);
  // NFR-11: while the login is good for more than a minute, let the page through without asking Supabase (a trip to
  // London from India). The London server still checks the login for every page, and the database checks every read.
  if (freshSession(request.cookies.getAll()) && !request.nextUrl.pathname.startsWith('/login'))
    return NextResponse.next({ request: { headers } });
  let response = NextResponse.next({ request: { headers } });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        const next = new Headers(request.headers);
        next.set('x-pathname', request.nextUrl.pathname);
        response = NextResponse.next({ request: { headers: next } });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims?.sub;
  // the daily rate job (UI-04) checks its own secret instead of a login
  if (request.nextUrl.pathname.startsWith('/api/cron/')) return NextResponse.next({ request });
  const isLogin = request.nextUrl.pathname.startsWith('/login');
  if (!signedIn && !isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  return response;
}

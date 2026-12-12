// NFR-11: read the Supabase login cookie without asking Supabase, so the sign-in check in front of every page needs no
// trip to London while the login is still good. This only decides whether to let the request through to the London
// server: the server checks the login properly (getProfile) and the database checks every read and write (RLS).

type Cookie = { name: string; value: string };
const AUTH = /^sb-[^.]+-auth-token(?:\.(\d+))?$/;

function fromBase64Url(s: string): string {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** True when the login cookie holds an access token that is good for more than `marginSec` seconds more. */
export function freshSession(cookies: Cookie[], nowSec = Math.floor(Date.now() / 1000), marginSec = 60): boolean {
  try {
    const parts = cookies.map((c) => ({ c, m: AUTH.exec(c.name) })).filter((x) => x.m)
      .sort((a, b) => Number(a.m![1] ?? -1) - Number(b.m![1] ?? -1));
    if (!parts.length) return false;
    // a whole cookie and chunks should not both exist; if they do, the chunks are the current one
    const chunks = parts.filter((x) => x.m![1] != null);
    let raw = (chunks.length ? chunks : parts.slice(0, 1)).map((x) => x.c.value).join('');
    if (raw.startsWith('base64-')) raw = fromBase64Url(raw.slice(7));
    const token = (JSON.parse(raw) as { access_token?: string }).access_token;
    const payload = token?.split('.')[1];
    if (!payload) return false;
    const { exp, sub } = JSON.parse(fromBase64Url(payload)) as { exp?: number; sub?: string };
    return !!sub && typeof exp === 'number' && exp - nowSec > marginSec;
  } catch {
    return false;
  }
}

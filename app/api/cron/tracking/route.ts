import { NextResponse } from 'next/server';
import { adminClient, syncTracking } from '@/lib/tracking-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * SHP-15 AC2: every 4 hours (vercel.json) the boxes on their way get the carrier's latest status from 17TRACK.
 * Only Vercel can call it (it sends CRON_SECRET); storing needs the Supabase service key, which never leaves the server.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  }
  const admin = adminClient();
  const r = await syncTracking(admin, 'due');
  return NextResponse.json(r, { status: r.error ? 500 : 200 });
}

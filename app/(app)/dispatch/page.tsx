import { getProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { DispatchForm } from './DispatchForm';
import { DispatchPanel } from '@/components/DispatchPanel';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Daily dispatch' };

/** DSP-01/DSP-04: enter the day's merchant fulfilled orders and units once the labels are taken; the chart with its period
 *  switch; the last 30 entries, with who entered or corrected them. */
export default async function DispatchPage() {
  const me = await getProfile();
  const supabase = await createClient();
  await supabase.rpc('refresh_daily_checks_if_due', {});
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  // every day entered (a custom period can go back to the start); a few hundred rows a year
  const { data } = await supabase.from('v_daily_dispatch').select('*').order('day', { ascending: false }).limit(5000);
  const rows = (data ?? []) as any[];
  const existing = Object.fromEntries(rows.map((r) => [r.day, { orders: r.orders, units: r.units, note: r.note }]));
  const canEnter = me.role !== 'viewer';
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Daily dispatch</h1>
      <p className="text-sm text-slate-500">Merchant fulfilled orders (the orders we pack and post ourselves, not Amazon FBA) dispatched each day, for all accounts and platforms together, and the units in them. Enter the totals once the day&apos;s labels have been taken.</p>
      {canEnter && <DispatchForm today={today} existing={existing} />}
      {/* DSP-05: the chart, totals and the past dispatches all follow the chosen period (Custom included) */}
      <div className="card"><h2 className="mb-2 font-medium">Merchant fulfilled orders dispatched</h2><DispatchPanel rows={rows} today={today} showEntries /></div>
    </div>
  );
}

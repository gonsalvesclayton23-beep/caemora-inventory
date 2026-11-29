import { getProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel } from '@/lib/format';
import { UK_TZ } from '@/lib/tz';
import { DispatchForm } from './DispatchForm';
import { DispatchPanel } from '@/components/DispatchPanel';
import { periodRange } from '@/lib/dispatch';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Daily dispatch' };

/** DSP-01/DSP-04: enter the day's merchant fulfilled orders and units once the labels are taken; the chart with its period
 *  switch; the last 30 entries, with who entered or corrected them. */
export default async function DispatchPage() {
  const me = await getProfile();
  const supabase = await createClient();
  await supabase.rpc('refresh_daily_checks_if_due', {});
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const { data } = await supabase.from('v_daily_dispatch').select('*').gte('day', periodRange('12m', today).prevFrom).order('day', { ascending: false }).limit(1000);
  const rows = (data ?? []) as any[];
  const existing = Object.fromEntries(rows.map((r) => [r.day, { orders: r.orders, units: r.units, note: r.note }]));
  const canEnter = me.role !== 'viewer';
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Daily dispatch</h1>
      <p className="text-sm text-slate-500">Merchant fulfilled orders (the orders we pack and post ourselves, not Amazon FBA) dispatched each day, for all accounts and platforms together, and the units in them. Enter the totals once the day&apos;s labels have been taken.</p>
      {canEnter && <DispatchForm today={today} existing={existing} />}
      <div className="card"><h2 className="mb-2 font-medium">Merchant fulfilled orders dispatched</h2><DispatchPanel rows={rows} today={today} /></div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Day</th><th className="num">Orders</th><th className="num">Units</th><th>Note</th><th>Entered by</th><th>Corrected</th></tr></thead>
          <tbody>
            {rows.slice(0, 30).map((r) => (
              <tr key={r.id}><td className="whitespace-nowrap">{dateLabel(r.day)}</td><td className="num font-medium">{r.orders}</td><td className="num">{r.units ?? '—'}</td><td className="text-sm">{r.note ?? ''}</td>
                <td className="text-xs">{r.entered_by_name ?? '—'}</td><td className="text-xs">{r.updated_by_name ? `${r.updated_by_name}, ${new Date(r.updated_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: UK_TZ })}` : ''}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="py-6 text-center text-slate-500">Nothing entered yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

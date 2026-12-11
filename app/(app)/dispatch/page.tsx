import { getProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { DispatchForm, type ExistingDay } from './DispatchForm';
import { DispatchPanel } from '@/components/DispatchPanel';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Daily dispatch' };

/** DSP-01/DSP-04/DSP-06: enter the day's merchant fulfilled orders and units per company once the labels are taken; the chart with its period
 *  switch; the last 30 entries, with who entered or corrected them. */
export default async function DispatchPage() {
  const me = await getProfile();
  const supabase = await createClient();
  await supabase.rpc('refresh_daily_checks_if_due', {});
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  // every day entered (a custom period can go back to the start); a few hundred rows a year
  // DSP-06/DSP-07: each company's figures too (7 a day at most)
  const [{ data }, { data: co }] = await Promise.all([
    supabase.from('v_daily_dispatch').select('*').order('day', { ascending: false }).limit(5000),
    supabase.from('v_daily_dispatch_companies').select('day, company_code, orders, units').order('day', { ascending: false }).limit(20000),
  ]);
  const rows = (data ?? []) as any[];
  const byCompany = (co ?? []).map((r: any) => ({ day: String(r.day).slice(0, 10), company_code: r.company_code, orders: Number(r.orders), units: Number(r.units) }));
  const existing: Record<string, ExistingDay> = Object.fromEntries(rows.map((r) => [r.day, { orders: r.orders, units: r.units, note: r.note, companies: {} }]));
  for (const c of byCompany) if (existing[c.day]) existing[c.day].companies[c.company_code] = { orders: c.orders, units: c.units };
  const canEnter = me.role !== 'viewer';
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Daily dispatch</h1>
      <p className="text-sm text-slate-500">Merchant fulfilled orders (the orders we pack and post ourselves, not Amazon FBA) dispatched each day, and the units in them, entered for each company (all its accounts and platforms together) once the day&apos;s labels have been taken. The day&apos;s total is the companies added up.</p>
      {canEnter && <DispatchForm today={today} existing={existing} />}
      {/* DSP-05: the chart, totals and the past dispatches all follow the chosen period (Custom included) */}
      <div className="card"><h2 className="mb-2 font-medium">Merchant fulfilled orders dispatched</h2><DispatchPanel rows={rows} today={today} showEntries byCompany={byCompany} /></div>
    </div>
  );
}

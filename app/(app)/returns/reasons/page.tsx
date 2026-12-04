import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { reasonsReport } from '@/lib/returns';
import { UK_TZ } from '@/lib/tz';
import { returnLists } from '../data';
import { ReturnsNav } from '../nav';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Return reasons' };

/** RET-04 AC1: why customer returns come back, for a date range: per reason, per product and per platform. */
export default async function ReasonsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const me = await getProfile();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 89);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? '') ? sp.from! : d.toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? '') ? sp.to! : today;
  const [lists, supabase] = await Promise.all([returnLists(), createClient()]);
  const { data } = await supabase.from('v_returns').select('return_reason, product_name, platform, qty, tracking_date').eq('kind', 'customer')
    .gte('tracking_date', from).lte('tracking_date', to).limit(10000);
  const r = reasonsReport((data ?? []) as any[], from, to);
  const Table = ({ title, rows, label }: { title: string; rows: { key: string; returns: number; units: number }[]; label?: (k: string) => string }) => (
    <div className="card overflow-x-auto">
      <h2 className="mb-2 font-medium">{title}</h2>
      <table className="table"><thead><tr><th>{title.replace('By ', '')}</th><th className="num">Returns</th><th className="num">Units</th></tr></thead>
        <tbody>{rows.map((x) => <tr key={x.key}><td>{label ? label(x.key) : x.key}</td><td className="num">{x.returns}</td><td className="num">{x.units}</td></tr>)}
          {!rows.length && <tr><td colSpan={3} className="text-slate-500">No returns in these dates.</td></tr>}</tbody></table>
    </div>
  );
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Returns</h1>
      <ReturnsNav here="/returns/reasons" admin={isAdmin(me)} />
      <form className="flex flex-wrap items-end gap-2">
        <label><span className="label text-xs">From</span><input type="date" name="from" defaultValue={from} max={today} className="input w-40" /></label>
        <label><span className="label text-xs">To</span><input type="date" name="to" defaultValue={to} max={today} className="input w-40" /></label>
        <button className="btn">Show</button>
        <span className="pb-2 text-sm text-slate-500">{r.total} customer return{r.total === 1 ? '' : 's'} (by the date sent back)</span>
      </form>
      <div className="grid gap-4 lg:grid-cols-3">
        <Table title="By reason" rows={r.byReason} />
        <Table title="By product" rows={r.byProduct} />
        <Table title="By platform" rows={r.byPlatform} label={(k) => lists.label('platform', k)} />
      </div>
    </div>
  );
}

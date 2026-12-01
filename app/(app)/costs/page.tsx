import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { yearlyCosts, type CostRow } from '@/lib/costs';
import { UK_TZ } from '@/lib/tz';
import { CostPanel } from '@/components/CostPanel';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Operating costs' };
const gbp = (n: number) => `£${Math.round(n).toLocaleString('en-GB')}`;

/** OPX-01..OPX-03: what it costs to run the business each month (salaries and every other cost), for admins and the super admin. */
export default async function CostsPage() {
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const [{ companies }, supabase] = await Promise.all([referenceData(), createClient()]);
  const [{ data: costs }, { data: sales }] = await Promise.all([
    supabase.from('v_operating_costs').select('month, category, category_label, colleague_id, colleague_name, company_code, amount_gbp, amount_inr').order('month').limit(20000),
    supabase.from('company_sales').select('company_code, month, amount_gbp').limit(5000),
  ]);
  const rows = (costs ?? []) as CostRow[];
  const names = Object.fromEntries(companies.map((c) => [c.code, c.name]));
  const years = yearlyCosts(rows, (sales ?? []) as any[]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Operating costs</h1>
        <div className="flex gap-2"><Link href="/costs/enter" className="btn">Enter costs</Link><Link href="/costs/colleagues" className="btn-ghost border border-slate-300 dark:border-slate-700">Colleagues</Link></div>
      </div>
      <p className="text-sm text-slate-500">Salaries and every other running cost, in £ or ₹ (switch beside the periods; converted at the day&apos;s rate of the date paid). Seen only by admins and the super admin. % of sales uses the Sales tab.</p>
      <section className="card"><CostPanel rows={rows} sales={(sales ?? []) as any[]} today={today} companies={names} /></section>
      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Yearly totals (January to December)</h2>
        {!years.length ? <p className="text-sm text-slate-500">No costs entered yet.</p> : (
          <table className="table">
            <thead><tr><th>Year</th><th className="num">Total</th><th className="num">Total in ₹</th><th className="num">Salaries</th><th className="num">Other</th><th className="num">Caemora Group sales</th><th className="num">% of sales</th></tr></thead>
            <tbody>{years.map((y) => (
              <tr key={y.year}><td>{y.year}{y.year === Number(today.slice(0, 4)) && <div className="text-xs text-slate-500">so far</div>}</td><td className="num font-semibold">{gbp(y.total)}</td><td className="num">₹{Math.round(y.totalInr).toLocaleString('en-IN')}</td>
                <td className="num">{gbp(y.salaries)}</td><td className="num">{gbp(y.other)}</td><td className="num">{y.sales ? gbp(y.sales) : '—'}</td><td className="num">{y.pctOfSales == null ? '—' : `${y.pctOfSales}%`}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}

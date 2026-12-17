import Link from 'next/link';
import { canViewMoney, getProfile, isSuperAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { GROUP_COMPANIES, GROUP_NAME, yearlyTotals } from '@/lib/sales';
import { UK_TZ } from '@/lib/tz';
import { SalesPanel } from '@/components/SalesPanel';
import { SalesTabs } from './SalesTabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sales' };

const gbp = (n: number) => `£${Math.round(n).toLocaleString('en-GB')}`;

/** SAL-01..SAL-03: sales for everyone. Caemora Group (all seven companies) on top, then each company; period switch,
 *  comparisons, line chart and yearly totals. Only the super admin enters figures. */
export default async function SalesPage() {
  const me = await getProfile();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const [{ companies }, supabase] = await Promise.all([referenceData(), createClient()]);
  const { data } = await supabase.from('company_sales').select('company_code, month, amount_gbp').order('month').limit(5000);
  const rows = (data ?? []) as { company_code: string; month: string; amount_gbp: number }[];
  const names = Object.fromEntries(GROUP_COMPANIES.map((c) => [c, companies.find((x) => x.code === c)?.name ?? c]));
  const years = yearlyTotals(rows, today);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Sales</h1>
        {isSuperAdmin(me) && <Link href="/sales/enter" className="btn">Enter sales</Link>}
      </div>
      <SalesTabs active="sales" money={canViewMoney(me)} />
      <p className="text-sm text-slate-500">
        Monthly sales in £ including VAT, across Amazon, eBay and every other platform. <strong>{GROUP_NAME}</strong> is all seven companies together
        ({GROUP_COMPANIES.map((c) => names[c]).join(', ')}); Caemora Ltd is one of them. Figures are entered by the super admin.
      </p>
      <section className="card"><SalesPanel rows={rows} today={today} names={names} /></section>
      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Yearly totals (January to December)</h2>
        {!years.length ? <p className="text-sm text-slate-500">No sales entered yet.</p> : (
          <table className="table">
            <thead><tr><th>Year</th><th className="num">{GROUP_NAME}</th>{GROUP_COMPANIES.map((c) => <th key={c} className="num">{names[c]}</th>)}</tr></thead>
            <tbody>
              {years.map((y) => (
                <tr key={y.year}>
                  <td>{y.year}{y.year === Number(today.slice(0, 4)) && <div className="text-xs text-slate-500">so far</div>}</td>
                  <td className="num font-semibold">{gbp(y.group)}{y.entered < y.expected && <div className="text-xs font-normal text-amber-600">{y.entered} of {y.expected} entered</div>}</td>
                  {GROUP_COMPANIES.map((c) => <td key={c} className="num">{y.companies[c] == null ? '—' : gbp(y.companies[c]!)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isSuperAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { GROUP_COMPANIES, last12Months } from '@/lib/sales';
import { UK_TZ } from '@/lib/tz';
import { SalesForm } from './SalesForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Enter sales' };

/** DSH-04/SAL-01: the super admin types each company's monthly sales (£, including VAT, all platforms together),
 *  for all seven companies. The last 24 months, or any earlier calendar year. */
export default async function EnterSalesPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const me = await getProfile();
  if (!isSuperAdmin(me)) redirect('/sales');
  const { year } = await searchParams;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const thisYear = Number(today.slice(0, 4));
  const y = Number(year);
  const earlier = Number.isInteger(y) && y >= 2015 && y < thisYear - 1 ? y : null;
  // the last 24 months, newest first; or January to December of an earlier year
  const prevYear = `${thisYear - 1}${today.slice(4)}`;
  const months = earlier
    ? Array.from({ length: 12 }, (_, i) => `${earlier}-${String(12 - i).padStart(2, '0')}-01`)
    : [...last12Months(prevYear), ...last12Months(today)].reverse();
  const { companies: all } = await referenceData();
  const companies = GROUP_COMPANIES.map((code) => ({ code, name: all.find((c) => c.code === code)?.name ?? code }));
  const supabase = await createClient();
  const { data } = await supabase.from('company_sales').select('company_code, month, amount_gbp').gte('month', months.at(-1)!).lte('month', months[0]);
  const values = Object.fromEntries((data ?? []).map((r: any) => [`${r.company_code}|${r.month}`, Number(r.amount_gbp)]));
  const years = Array.from({ length: thisYear - 1 - 2020 }, (_, i) => thisYear - 2 - i);

  return (
    <div className="space-y-4">
      <Link href="/sales" className="text-sm text-slate-500 hover:underline">← Sales</Link>
      <h1 className="text-2xl font-semibold">Enter sales</h1>
      <p className="text-sm text-slate-500">
        Each company&apos;s total sales for the month, in £ including VAT, across Amazon, eBay and every other platform it sells on.
        Leave a box empty if it is not known yet. Caemora Group is worked out from these. Every change is kept in the Audit log.
      </p>
      <nav className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Showing:</span>
        <Link href="/sales/enter" className={earlier ? 'text-indigo-600 hover:underline dark:text-indigo-400' : 'font-medium'}>Last 24 months</Link>
        {years.map((yr) => (
          <Link key={yr} href={`/sales/enter?year=${yr}`} className={earlier === yr ? 'font-medium' : 'text-indigo-600 hover:underline dark:text-indigo-400'}>{yr}</Link>
        ))}
      </nav>
      <SalesForm months={months} companies={companies} values={values} />
    </div>
  );
}

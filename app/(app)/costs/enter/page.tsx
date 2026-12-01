import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { UK_TZ } from '@/lib/tz';
import { AddCategory, CopyLastMonth, CostForm, DeleteCost, type CostDraft } from '../forms';
import { CostTrend } from '@/components/CostTrend';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Enter costs' };
const monthName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shift = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const money = (n: number, cur: string) => `${cur === 'INR' ? '₹' : '£'}${Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** OPX-02: a month's costs: add one, correct or remove one, or "Copy last month" for the regular ones. */
export default async function EnterCostsPage({ searchParams }: { searchParams: Promise<{ month?: string; edit?: string }> }) {
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/');
  const sp = await searchParams;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? '') ? `${sp.month}-01` : `${today.slice(0, 7)}-01`;
  const [{ companies }, supabase] = await Promise.all([referenceData(), createClient()]);
  const [{ data: rows }, { data: cats }, { data: people }, { data: trend }] = await Promise.all([
    supabase.from('v_operating_costs').select('*').eq('month', month).order('paid_on').order('id'),
    supabase.from('cost_categories').select('code, label').eq('active', true).order('sort_order').order('label'),
    supabase.from('colleagues').select('id, name, company_code, currency, active').order('active', { ascending: false }).order('name'),
    // OPX-04 AC2: the 12 months up to this one, for the chart
    supabase.from('v_operating_costs').select('month, category, category_label, colleague_id, colleague_name, company_code, amount_gbp, amount_inr')
      .gte('month', shift(month, -11)).lte('month', month).limit(10000),
  ]);
  const list = (rows ?? []) as any[];
  const editing = sp.edit ? list.find((r) => r.id === Number(sp.edit)) : null;
  const draft: CostDraft = editing
    ? { id: editing.id, paid_on: editing.paid_on, category: editing.category, colleague_id: editing.colleague_id, company_code: editing.company_code, description: editing.description, currency: editing.currency, amount: editing.amount, repeats_monthly: editing.repeats_monthly }
    : { paid_on: month.slice(0, 7) === today.slice(0, 7) ? today : month, category: '', colleague_id: null, company_code: '', description: null, currency: 'GBP', amount: '', repeats_monthly: false };
  const total = list.reduce((t, r) => t + Number(r.amount_gbp), 0);
  const totalInr = list.reduce((t, r) => t + Number(r.amount_inr), 0);   // OPX-04 AC1
  const m = month.slice(0, 7), prev = shift(month, -1).slice(0, 7), next = shift(month, 1).slice(0, 7);
  return (
    <div className="space-y-4">
      <Link href="/costs" className="text-sm text-slate-500 hover:underline">← Operating costs</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Enter costs: {monthName(month)}</h1>
        <nav className="flex gap-3 text-sm"><Link href={`/costs/enter?month=${prev}`} className="text-indigo-600 hover:underline dark:text-indigo-400">← {monthName(shift(month, -1))}</Link>
          <Link href={`/costs/enter?month=${next}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{monthName(shift(month, 1))} →</Link></nav>
      </div>
      <div className="card space-y-2">
        <CopyLastMonth month={month} label={monthName(month)} />
        <p className="text-xs text-slate-500">Copies last month&apos;s costs marked &quot;Repeats monthly&quot; (salaries, rent, subscriptions) into this month, on the same day. Colleagues who have left are skipped; nothing is copied twice. Then correct any amount that changed.</p>
      </div>
      <div className="card space-y-2">
        <h2 className="font-medium">{editing ? 'Correct a cost' : 'Add a cost'}</h2>
        <CostForm draft={draft} categories={(cats ?? []).map((c: any) => ({ value: c.code, label: c.label }))}
          colleagues={(people ?? []).filter((p: any) => p.active || p.id === draft.colleague_id).map((p: any) => ({ value: String(p.id), label: p.name, company: p.company_code, currency: p.currency }))}
          companies={companies.map((c) => ({ value: c.code, label: c.name }))} />
        {editing && <Link href={`/costs/enter?month=${m}`} className="text-sm text-slate-500 hover:underline">Cancel</Link>}
        {!people?.length && <p className="text-sm text-amber-600">No colleagues yet: add them on <Link href="/costs/colleagues" className="underline">Colleagues</Link> before entering salaries.</p>}
      </div>
      <div className="card overflow-x-auto">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-medium">{monthName(month)}: {list.length} cost{list.length === 1 ? '' : 's'}</h2><span className="font-semibold tabular-nums">Total £{total.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-slate-400">·</span> ₹{totalInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
        <table className="table">
          <thead><tr><th>Date paid</th><th>Category</th><th>Who / what</th><th>Company</th><th className="num">Amount</th><th className="num">£</th><th className="num">₹</th><th></th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} className={editing?.id === r.id ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''}>
                <td className="whitespace-nowrap">{new Date(`${r.paid_on}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</td>
                <td>{r.category_label}{r.repeats_monthly && <div className="text-xs text-slate-500">repeats monthly</div>}</td>
                <td>{r.colleague_name ?? r.description ?? '—'}{r.colleague_name && r.description && <div className="text-xs text-slate-500">{r.description}</div>}</td>
                <td className="text-xs">{r.company_name}</td>
                <td className="num">{money(r.amount, r.currency)}{r.currency === 'INR' && <div className="text-xs text-slate-500">at ₹{Number(r.inr_per_gbp).toFixed(2)} ({r.fx_basis === 'daily' ? `rate of ${r.fx_rate_date}` : 'month\'s rate'})</div>}</td>
                <td className="num font-medium">£{Number(r.amount_gbp).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td className="num">₹{Number(r.amount_inr).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td className="whitespace-nowrap text-right"><Link href={`/costs/enter?month=${m}&edit=${r.id}`} className="text-xs text-indigo-600 hover:underline dark:text-indigo-400">Correct</Link> · <DeleteCost id={r.id} /></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="py-6 text-center text-slate-500">Nothing entered for {monthName(month)} yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card"><CostTrend rows={(trend ?? []) as any[]} month={month} /></div>
      <div className="card"><AddCategory /></div>
    </div>
  );
}

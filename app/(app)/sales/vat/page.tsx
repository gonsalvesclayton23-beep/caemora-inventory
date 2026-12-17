import { canViewMoney, getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { GROUP_COMPANIES } from '@/lib/sales';
import { FLAT_RATE_LEAVE_LIMIT, QUARTER_SETS, VAT_REGISTRATION_LIMIT, VAT_TRACKED_FROM, keyDeadlines, quarters, rolling12, vatQuarters, type VatQuarter } from '@/lib/vat';
import { SalesTabs } from '../SalesTabs';
import { QuartersForm, UndoVatPaid, VatPaidForm } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'VAT' };

type Company = { code: string; name: string; default_vat_pct: number | string; vat_scheme: string | null; vat_quarter_end: 1 | 2 | 3 };
type Paid = { id: number; company_code: string; quarter_end: string; amount_gbp: number | string; paid_on: string; reference: string | null; recorded_at: string; recorded_by_name: string | null };

const gbp = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const gbp0 = (n: number) => `£${Math.round(n).toLocaleString('en-GB')}`;
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: UK_TZ });
const pill = 'whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium';

/** SAL-05 AC1: where a quarter stands, in words and colour. */
function Status({ q }: { q: VatQuarter }) {
  if (q.state === 'paid') return <span className={`${pill} bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300`}>✓ Paid {day(q.paid!.paid_on)}</span>;
  if (q.state === 'before') return <span className={`${pill} bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400`}>Not recorded here</span>;
  if (q.state === 'running') return <span className={`${pill} bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300`}>Quarter running</span>;
  if (q.state === 'overdue') return <span className={`${pill} bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300`}>Overdue by {-q.daysLeft} day{q.daysLeft === -1 ? '' : 's'}</span>;
  if (q.state === 'soon') return <span className={`${pill} bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300`}>{q.daysLeft === 0 ? 'Due today' : `Due in ${q.daysLeft} day${q.daysLeft === 1 ? '' : 's'}`}</span>;
  return <span className={`${pill} bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300`}>Due in {q.daysLeft} days</span>;
}

/** SAL-04..SAL-07: VAT by quarter for the VAT-registered companies (worked out from the sales typed in), the key
 *  deadlines, VAT recorded as paid, and a watch on the registration limits. */
export default async function VatPage() {
  const me = await getProfile();
  const money = canViewMoney(me);
  const admin = isAdmin(me);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  if (!money) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Sales</h1>
        <SalesTabs active="vat" money={false} />
        <p className="text-sm text-slate-500">VAT is shown to admins and viewers only.</p>
      </div>
    );
  }
  const supabase = await createClient();
  const [{ data: cos }, { data: sales }, { data: paidRows }] = await Promise.all([
    supabase.from('companies').select('code, name, default_vat_pct, vat_scheme, vat_quarter_end').in('code', [...GROUP_COMPANIES]).order('sort_order'),
    supabase.from('company_sales').select('company_code, month, amount_gbp').gte('month', `${Number(today.slice(0, 4)) - 3}-01-01`).order('month').limit(5000),
    supabase.from('v_vat_payments').select('id, company_code, quarter_end, amount_gbp, paid_on, reference, recorded_at, recorded_by_name').order('quarter_end'),
  ]);
  const companies = (cos ?? []) as Company[];
  const rows = (sales ?? []) as { company_code: string; month: string; amount_gbp: number | string }[];
  const paid = (paidRows ?? []) as Paid[];
  const registered = companies.filter((c) => Number(c.default_vat_pct) > 0);
  const perCompany = registered.map((c) => ({
    c,
    qs: vatQuarters(rows.filter((r) => r.company_code === c.code), Number(c.default_vat_pct), quarters(today, c.vat_quarter_end ?? 3, 5), today,
      paid.filter((p) => p.company_code === c.code)),
  }));
  const deadlines = keyDeadlines(perCompany.flatMap(({ c, qs }) => qs.map((q) => ({ company: c.name, q }))));
  const overdue = deadlines.filter((d) => d.q.state === 'overdue');
  // a registered company not on the Flat Rate has no limit to watch here
  const watch = companies.flatMap((c) => {
    const reg = Number(c.default_vat_pct) > 0, flat = reg && /flat/i.test(c.vat_scheme ?? '');
    if (reg && !flat) return [];
    return [{ c, flat, w: rolling12(rows.filter((r) => r.company_code === c.code), today, flat ? FLAT_RATE_LEAVE_LIMIT : VAT_REGISTRATION_LIMIT) }];
  });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Sales</h1>
      <SalesTabs active="vat" money />
      <p className="text-sm text-slate-500">
        VAT worked out from the monthly sales (£ including VAT) entered on the Sales tab, at each company&apos;s VAT rate. On the Flat Rate the VAT
        due is the rate × the quarter&apos;s sales including VAT. A guide to check against your accountant&apos;s figures, not the official return.
      </p>

      {/* SAL-05 AC1: the key deadlines: return and payment due one month and 7 days after each quarter ends */}
      <section className="card space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium">Key deadlines</h2>
          {overdue.length > 0 && <span className={`${pill} bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300`}>{overdue.length} overdue</span>}
        </div>
        {!registered.length ? <p className="text-sm text-slate-500">No company has a VAT rate set (Admin → Companies and Default VAT).</p>
          : !deadlines.length ? <p className="text-sm text-emerald-700 dark:text-emerald-400">✓ Nothing due: every quarter shown is recorded as paid.</p> : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {deadlines.map(({ company, q }) => (
                <li key={`${company}${q.end}`} className={`rounded-lg border-l-4 bg-slate-50 px-3 py-2 dark:bg-slate-900 ${q.state === 'overdue' ? 'border-red-500' : q.state === 'soon' ? 'border-amber-500' : q.state === 'running' ? 'border-slate-400' : 'border-indigo-500'}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-semibold tabular-nums">{day(q.due)}</span>
                    <Status q={q} />
                  </div>
                  <div className="text-sm font-medium">{company}</div>
                  <div className="text-sm text-slate-600 dark:text-slate-300">VAT return and payment for {q.label} · {gbp(q.vat)}{q.state === 'running' || q.entered < 3 ? ' so far' : ''}</div>
                </li>
              ))}
            </ul>
          )}
        <p className="text-xs text-slate-500">Both the return and the payment are due one month and 7 days after the quarter ends. Paying by Direct Debit, HMRC takes it 3 working days after that date.
          VAT paid is tracked here from {day(VAT_TRACKED_FROM)}: an earlier quarter with nothing recorded shows &quot;Not recorded here&quot; (admins can still mark it as paid).</p>
      </section>

      {/* SAL-04 AC2: each VAT-registered company's quarters */}
      {perCompany.map(({ c, qs }) => (
        <section key={c.code} className="card space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-medium">{c.name}</h2>
              <p className="text-sm text-slate-500">{Number(c.default_vat_pct)}%{c.vat_scheme ? ` ${c.vat_scheme}` : ''} · quarters end in {QUARTER_SETS[c.vat_quarter_end ?? 3]}</p>
            </div>
            {admin && <QuartersForm company={c.code} current={c.vat_quarter_end ?? 3} />}
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Quarter</th><th className="num">Sales incl. VAT</th><th className="num">VAT due</th><th>Due by</th><th>Status</th></tr></thead>
              <tbody>
                {qs.map((q) => {
                  const p = paid.find((x) => x.company_code === c.code && x.quarter_end.slice(0, 10) === q.end);
                  return (
                    <tr key={q.end}>
                      <td>
                        <div className="font-medium">{q.label}</div>
                        {q.entered < 3 && <div className="text-xs text-amber-600">{q.entered} of 3 months entered</div>}
                      </td>
                      <td className="num">{gbp(q.sales)}</td>
                      <td className="num font-semibold">{gbp(q.vat)}</td>
                      <td className="whitespace-nowrap">{day(q.due)}</td>
                      <td>
                        <Status q={q} />
                        {p && (
                          <div className="mt-1 text-xs text-slate-500">
                            {gbp(Number(p.amount_gbp))}{p.reference ? ` · ${p.reference}` : ''} · recorded by {p.recorded_by_name ?? 'someone'}, {stamp(p.recorded_at)}
                            {Math.abs(Number(p.amount_gbp) - q.vat) >= 0.01 && <span className="text-amber-600"> · differs from the VAT worked out by {gbp(Math.abs(Number(p.amount_gbp) - q.vat))}</span>}
                            {admin && <> · <UndoVatPaid id={p.id} /></>}
                          </div>
                        )}
                        {!p && admin && q.state !== 'running' && <div className="mt-1"><VatPaidForm company={c.code} quarterEnd={q.end} vat={q.vat} today={today} /></div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {/* SAL-07 AC1: the registration limits, over the last 12 complete months */}
      <section className="card space-y-3">
        <div>
          <h2 className="font-medium">Registration watch</h2>
          <p className="text-sm text-slate-500">
            Sales over the 12 complete months {watch[0] ? `${day(watch[0].w.from).slice(-8)} to ${day(watch[0].w.to).slice(-8)}` : ''}. A company not registered must register
            once this goes over {gbp0(VAT_REGISTRATION_LIMIT)}; a Flat Rate company must leave the scheme over {gbp0(FLAT_RATE_LEAVE_LIMIT)}. Amber from 80%.
          </p>
        </div>
        <ul className="space-y-2">
          {watch.map(({ c, flat, w }) => (
            <li key={c.code} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]">
              <div>
                <div className="truncate font-medium">{c.name}</div>
                <div className="text-xs text-slate-500">{flat ? 'Flat Rate' : 'Not registered'}{w.entered < 12 ? ` · ${w.entered} of 12 months entered` : ''}</div>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800">
                <div className={`h-2.5 rounded-full ${w.state === 'over' ? 'bg-red-500' : w.state === 'near' ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, Math.round(w.share * 100))}%` }} />
              </div>
              <div className="col-span-2 tabular-nums sm:col-span-1 sm:text-right">
                {gbp0(w.total)} <span className="text-slate-500">of {gbp0(w.limit)}</span>{' '}
                {w.state === 'over' && <span className={`${pill} bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300`}>{flat ? 'Over: talk to your accountant about leaving the Flat Rate' : 'Over: must register for VAT'}</span>}
                {w.state === 'near' && <span className={`${pill} bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300`}>Getting close</span>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

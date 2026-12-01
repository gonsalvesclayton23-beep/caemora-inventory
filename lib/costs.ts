// OPX-01..OPX-03: operating costs. Salaries per colleague and every other running cost, in £ (₹ converted in the database
// at the day's rate of the date paid). Periods are the same as on Sales; % of sales comes from the Sales tab's figures.
import { GROUP_COMPANIES, salesPeriod, type SalesPeriod, type SalesRow } from './sales';

export interface CostRow {
  month: string; category: string; category_label: string; colleague_id: number | null; colleague_name: string | null;
  company_code: string; amount_gbp: number | string; amount_inr?: number | string | null;
}

/** OPX-04: figures can be shown in £ or ₹ (₹ worked out in the database at the day's rate of the date paid). */
export type CostCurrency = 'GBP' | 'INR';
const gbpOf = (x: CostRow) => Number(x.amount_gbp);
const inrOf = (x: CostRow) => Number(x.amount_inr ?? 0);
const amountOf = (cur: CostCurrency) => (cur === 'INR' ? inrOf : gbpOf);

/** OPX-02 AC1/AC2: what a cost needs before it is saved (the database checks the same). */
export function validateCost(v: { paid_on: string; category: string; colleague: string; company: string; currency: string; amount: string }): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.paid_on ?? '')) return 'Enter the date paid';
  if (!v.category) return 'Choose a category';
  if (v.category === 'salaries' && !v.colleague) return 'Choose whose salary it is';
  if (!v.company) return 'Choose the company that pays it';
  if (v.currency !== 'GBP' && v.currency !== 'INR') return 'Choose £ or ₹';
  const raw = (v.amount ?? '').replace(/[£₹,\s]/g, '');
  if (raw === '' || !Number.isFinite(Number(raw)) || Number(raw) < 0) return 'Enter the amount, 0 or more';
  return null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (now: number | null, before: number | null) => (now != null && before != null && before > 0 ? Math.round(((now - before) / before) * 100) : null);
/** cost as a % of sales, one decimal; none when no sales are entered */
export const pctOfSales = (cost: number, sales: number) => (sales > 0 ? Math.round((cost * 1000) / sales) / 10 : null);

function sumIn(rows: CostRow[], months: string[] | null, amt: (x: CostRow) => number = gbpOf) {
  if (!months) return null;
  const set = new Set(months);
  const mine = rows.filter((x) => set.has(x.month.slice(0, 10)));
  return mine.length ? r2(mine.reduce((t, x) => t + amt(x), 0)) : null;
}
function salesIn(sales: SalesRow[], months: string[], companies: readonly string[]) {
  const set = new Set(months);
  return r2(sales.filter((x) => set.has(x.month.slice(0, 10)) && companies.includes(x.company_code)).reduce((t, x) => t + Number(x.amount_gbp), 0));
}

/** OPX-03 AC3: the chart's points: total, salaries, everything else, and the total the same month last year. Nothing entered = a gap. */
export function costSeries(rows: CostRow[], p: { months: string[] }, cur: CostCurrency = 'GBP') {
  const amt = amountOf(cur);
  const back = (m: string) => `${Number(m.slice(0, 4)) - 1}${m.slice(4, 10)}`;
  return p.months.map((month) => {
    const mine = rows.filter((x) => x.month.slice(0, 10) === month);
    const sal = mine.filter((x) => x.category === 'salaries'), oth = mine.filter((x) => x.category !== 'salaries');
    const add = (xs: CostRow[]) => r2(xs.reduce((t, x) => t + amt(x), 0));
    return { month, total: mine.length ? add(mine) : null, salaries: mine.length ? add(sal) : null, other: mine.length ? add(oth) : null,
      lastYearTotal: sumIn(rows, [back(month)], amt) };
  });
}

/** OPX-03 AC1/AC2: the period's total (salaries + other), against the period before and the same months last year, as a %
 *  of Caemora Group sales; and the breakdowns by category, colleague and company (each company against its own sales). */
export function costSummary(rows: CostRow[], sales: SalesRow[], period: SalesPeriod, today: string, cur: CostCurrency = 'GBP') {
  const amt = amountOf(cur);
  const earliest = rows.reduce<string | undefined>((m, x) => (!m || x.month.slice(0, 10) < m ? x.month.slice(0, 10) : m), undefined);
  const p = salesPeriod(period, today, earliest);
  const set = new Set(p.months);
  const mine = rows.filter((x) => set.has(x.month.slice(0, 10)));
  const total = r2(mine.reduce((t, x) => t + amt(x), 0));
  const totalGbp = r2(mine.reduce((t, x) => t + gbpOf(x), 0)), totalInr = r2(mine.reduce((t, x) => t + inrOf(x), 0));
  const salaries = r2(mine.filter((x) => x.category === 'salaries').reduce((t, x) => t + amt(x), 0));
  const prev = sumIn(rows, p.prev, amt), lastYear = sumIn(rows, p.lastYear, amt);
  const groupSales = salesIn(sales, p.months, GROUP_COMPANIES);
  const group = <K extends string>(key: (x: CostRow) => K | null) => {
    const m = new Map<K, { rows: CostRow[] }>();
    for (const x of mine) { const k = key(x); if (k == null) continue; (m.get(k) ?? m.set(k, { rows: [] }).get(k)!).rows.push(x); }
    return [...m.entries()].map(([k, v]) => ({ key: k, rows: v.rows, total: r2(v.rows.reduce((t, x) => t + amt(x), 0)), gbp: r2(v.rows.reduce((t, x) => t + gbpOf(x), 0)) }))
      .sort((a, b) => b.total - a.total);
  };
  return {
    period: p, total, salaries, other: r2(total - salaries), prev, lastYear, changePrev: pct(mine.length ? total : null, prev), changeLastYear: pct(mine.length ? total : null, lastYear),
    currency: cur, totalGbp, totalInr,
    // % of sales is always worked out in £ (sales are entered in £)
    sales: groupSales, pctOfSales: pctOfSales(totalGbp, groupSales), entries: mine.length,
    byCategory: group((x) => x.category).map((g) => ({ code: g.key, label: g.rows[0].category_label, total: g.total, share: total > 0 ? Math.round((g.total / total) * 1000) / 10 : 0 })),
    byColleague: group((x) => (x.colleague_id == null ? null : String(x.colleague_id))).map((g) => ({
      id: Number(g.key), name: g.rows[0].colleague_name ?? '', company: g.rows[0].company_code, total: g.total, months: new Set(g.rows.map((x) => x.month.slice(0, 10))).size })),
    byCompany: group((x) => x.company_code).map((g) => {
      const cs = salesIn(sales, p.months, [g.key]);
      return { code: g.key, total: g.total, sales: cs, pctOfSales: pctOfSales(g.gbp, cs) };
    }),
  };
}

/** OPX-03 AC4: calendar-year totals (January to December), newest first, with Caemora Group sales and the %. */
export function yearlyCosts(rows: CostRow[], sales: SalesRow[]) {
  const years = [...new Set(rows.map((x) => Number(x.month.slice(0, 4))))].sort((a, b) => b - a);
  return years.map((year) => {
    const mine = rows.filter((x) => Number(x.month.slice(0, 4)) === year);
    const total = r2(mine.reduce((t, x) => t + Number(x.amount_gbp), 0));
    const salaries = r2(mine.filter((x) => x.category === 'salaries').reduce((t, x) => t + Number(x.amount_gbp), 0));
    const yearSales = r2(sales.filter((x) => Number(x.month.slice(0, 4)) === year && (GROUP_COMPANIES as readonly string[]).includes(x.company_code))
      .reduce((t, x) => t + Number(x.amount_gbp), 0));
    return { year, total, salaries, other: r2(total - salaries), totalInr: r2(mine.reduce((t, x) => t + inrOf(x), 0)), sales: yearSales, pctOfSales: pctOfSales(total, yearSales) };
  });
}

// DSH-04: each company's sales for the last 12 months (£, including VAT, all platforms together).

/** The companies shown on the dashboard, in this order. */
export const SALES_COMPANIES = ['CMR', 'ARC', 'YD', 'GOE'] as const;

/** The 12 months ending with this one (UK date in, first-of-month dates out, oldest first). */
export function last12Months(today: string): string[] {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 12 + i, 1));
    return d.toISOString().slice(0, 10);
  });
}

export interface SalesRow { company_code: string; month: string; amount_gbp: number | string }

export function salesTiles(rows: SalesRow[], companies: { code: string; name: string }[], today: string, months = last12Months(today)) {
  return SALES_COMPANIES.map((code) => {
    const mine = new Map(rows.filter((r) => r.company_code === code).map((r) => [r.month.slice(0, 10), Number(r.amount_gbp)]));
    const series = months.map((month) => ({ month, amount: mine.has(month) ? mine.get(month)! : null }));
    const total = Math.round(series.reduce((t, s) => t + (s.amount ?? 0), 0) * 100) / 100;
    return { code, name: companies.find((c) => c.code === code)?.name ?? code, total, months: series, missing: series.filter((s) => s.amount == null).length };
  });
}

// ---------------------------------------------------------------- SAL-01..SAL-03: the Sales tab

/** SAL-02: Caemora Group is all seven companies together. It is not the same as Caemora Ltd (CMR), which is one of them. */
export const GROUP_NAME = 'Caemora Group';
export const GROUP_COMPANIES = ['CMR', 'ARC', 'YD', 'GOE', 'GOA', 'GEN', 'ALS'] as const;
export type GroupCompany = (typeof GROUP_COMPANIES)[number];

export type SalesPeriod = 'this_month' | 'last_month' | '3m' | '6m' | '12m' | 'this_year' | 'last_year' | 'all';
export const SALES_PERIODS: { key: SalesPeriod; label: string }[] = [
  { key: 'this_month', label: 'This month' },   // DSH-14
  { key: 'last_month', label: 'Last month' }, { key: '3m', label: 'Last 3 months' }, { key: '6m', label: 'Last 6 months' },
  { key: '12m', label: 'Last 12 months' }, { key: 'this_year', label: 'This year' }, { key: 'last_year', label: 'Last year' }, { key: 'all', label: 'All' },
];

const addMonth = (iso: string, n: number) => {
  const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 10);
};
const span = (from: string, to: string) => { const out: string[] = []; for (let m = from; m <= to; m = addMonth(m, 1)) out.push(m); return out; };
const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (now: number | null, before: number | null) => (now != null && before != null && before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** SAL-03 AC1: the months a period covers (complete months, ending last month, except This year and All, which run to this month),
 *  the period of the same length just before it, and the same months last year. A comparison that would repeat the other is left out. */
export function salesPeriod(period: SalesPeriod, today: string, earliest?: string) {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const year = Number(today.slice(0, 4));
  const back = (ms: string[]) => ms.map((m) => addMonth(m, -12));
  if (period === 'this_year') { const months = span(`${year}-01-01`, thisMonth); return { months, prev: null, lastYear: back(months) }; }
  if (period === 'last_year') { const months = span(`${year - 1}-01-01`, `${year - 1}-12-01`); return { months, prev: null, lastYear: back(months) }; }
  // DSH-14 AC2: this month so far, against last month and the same month last year
  if (period === 'this_month') return { months: [thisMonth], prev: [addMonth(thisMonth, -1)], lastYear: back([thisMonth]) };
  if (period === 'all') return { months: span(earliest && earliest < thisMonth ? earliest : thisMonth, thisMonth), prev: null, lastYear: null };
  const n = period === 'last_month' ? 1 : period === '3m' ? 3 : period === '6m' ? 6 : 12;
  const months = span(addMonth(thisMonth, -n), addMonth(thisMonth, -1));
  const prev = span(addMonth(thisMonth, -2 * n), addMonth(thisMonth, -n - 1));
  return { months, prev: n === 12 ? null : prev, lastYear: back(months) };
}

type Rows = SalesRow[];
const amountOf = (rows: Rows) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(`${r.company_code}|${r.month.slice(0, 10)}`, Number(r.amount_gbp));
  return m;
};

/** SAL-02 AC1/AC2: the Group for one month: the total of the companies entered, and how many of the seven that is. */
export function groupMonth(rows: Rows, month: string) {
  const a = amountOf(rows);
  let total = 0, entered = 0;
  for (const c of GROUP_COMPANIES) { const v = a.get(`${c}|${month}`); if (v != null) { total += v; entered++; } }
  const of = GROUP_COMPANIES.length;
  return { month, total: entered ? round2(total) : null, entered, of, complete: entered === of, label: `${entered} of ${of} entered` };
}

/** SAL-03 AC3: the chart's points: the Group, each company, and the Group the same month last year. null = not entered (a gap). */
export function salesSeries(rows: Rows, p: { months: string[] }) {
  const a = amountOf(rows);
  return p.months.map((month) => {
    const g = groupMonth(rows, month);
    const companies = Object.fromEntries(GROUP_COMPANIES.map((c) => [c, a.get(`${c}|${month}`) ?? null])) as Record<GroupCompany, number | null>;
    return { month, group: g.total, entered: g.entered, lastYearGroup: groupMonth(rows, addMonth(month, -12)).total, companies };
  });
}

/** DSH-09: the dashboard's "Sales, last 12 months" covers exactly the Sales tab's "Last 12 months": the 12 complete months
 *  ending last month (the current month is still running, so it is left out of both). */
export const dashboardSalesMonths = (today: string) => salesPeriod('12m', today).months;

/** SAL-03 AC2: totals for the period, for the Group and each company, against the period before and the same months last year. */
export function periodSummary(rows: Rows, period: SalesPeriod, today: string) {
  const earliest = rows.reduce<string | undefined>((m, r) => (!m || r.month.slice(0, 10) < m ? r.month.slice(0, 10) : m), undefined);
  const p = salesPeriod(period, today, earliest);
  const a = amountOf(rows);
  const sum = (codes: readonly string[], months: string[] | null) => {
    if (!months) return { total: null as number | null, entered: 0 };
    let t = 0, n = 0;
    for (const c of codes) for (const m of months) { const v = a.get(`${c}|${m}`); if (v != null) { t += v; n++; } }
    return { total: n ? round2(t) : null, entered: n };
  };
  const figure = (codes: readonly string[]) => {
    const now = sum(codes, p.months), prev = sum(codes, p.prev), ly = sum(codes, p.lastYear);
    return { total: now.total ?? 0, entered: now.entered, expected: codes.length * p.months.length,
      prev: prev.total, lastYear: ly.total, changePrev: pct(now.total, prev.total), changeLastYear: pct(now.total, ly.total) };
  };
  return { period: p, group: figure(GROUP_COMPANIES), companies: GROUP_COMPANIES.map((code) => ({ code, ...figure([code]) })) };
}

/** SAL-03 AC4: calendar-year totals (January to December), newest first; this year counts the months so far. */
export function yearlyTotals(rows: Rows, today: string) {
  const thisYear = Number(today.slice(0, 4)), thisMonthNo = Number(today.slice(5, 7));
  const years = [...new Set(rows.map((r) => Number(r.month.slice(0, 4))))].sort((x, y) => y - x);
  return years.map((year) => {
    const mine = rows.filter((r) => Number(r.month.slice(0, 4)) === year);
    const companies = Object.fromEntries(GROUP_COMPANIES.map((c) => {
      const v = mine.filter((r) => r.company_code === c);
      return [c, v.length ? round2(v.reduce((t, r) => t + Number(r.amount_gbp), 0)) : null];
    })) as Record<GroupCompany, number | null>;
    const inGroup = mine.filter((r) => (GROUP_COMPANIES as readonly string[]).includes(r.company_code));
    return { year, group: round2(inGroup.reduce((t, r) => t + Number(r.amount_gbp), 0)), companies, entered: inGroup.length,
      expected: GROUP_COMPANIES.length * (year === thisYear ? thisMonthNo : 12) };
  });
}

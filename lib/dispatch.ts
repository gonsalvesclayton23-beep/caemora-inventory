// DSP-01..DSP-04: daily merchant fulfilled orders and units dispatched (one total a day, all accounts and platforms),
// the chart's periods and totals, and what a Dispatch login may open.

export function validateOrders(v: string): string | null {
  return /^[0-9]+$/.test((v ?? '').trim()) ? null : 'Enter the number of orders dispatched, 0 or more';
}

/** A Dispatch login can open only these pages (and nothing under other paths). */
export const DISPATCH_ALLOWED_PATHS = ['/', '/dispatch', '/sales', '/returns', '/losses', '/agenda', '/account'] as const;   // RET/LOS: Returns and Losses for every role   // SAL-01: Sales is for everyone   // AGD-01: Agenda too
export const dispatchMayOpen = (path: string) =>
  path === '/' || DISPATCH_ALLOWED_PATHS.some((p) => p !== '/' && (path === p || path.startsWith(`${p}/`)));

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** DSP-04 AC1/AC2: units are required, a whole number, and never fewer than orders (an order is at least one unit). */
export function validateUnits(units: string, orders: string): string | null {
  if (!/^[0-9]+$/.test((units ?? '').trim())) return 'Enter the number of units dispatched';
  if (/^[0-9]+$/.test((orders ?? '').trim()) && Number(units) < Number(orders)) return "Units can't be fewer than orders (each order is at least one unit)";
  return null;
}

export interface DispatchRow { day: string; orders: number; units?: number | null; note: string | null }
/** One point on the chart: a day, or a week (Monday to Sunday) for 6 and 12 months. null = nothing entered (a gap). */
export interface DispatchDay { day: string; orders: number | null; units: number | null; note: string | null }

export type DispatchPeriod = 'this_month' | '30d' | 'last_month' | '3m' | '6m' | '12m' | 'custom';
export interface CustomPeriod { from: string; to: string }
export const DISPATCH_PERIODS: { key: DispatchPeriod; label: string }[] = [
  { key: 'this_month', label: 'This month' },   // DSH-14
  { key: '30d', label: 'Last 30 days' }, { key: 'last_month', label: 'Last month' },
  { key: '3m', label: 'Last 3 months' }, { key: '6m', label: 'Last 6 months' }, { key: '12m', label: 'Last 12 months' },
  { key: 'custom', label: 'Custom' },   // DSP-05
];

/** DSP-05 AC1: a custom period needs both dates, To not before From and not after today. */
export function validateCustomPeriod(from: string, to: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? '')) return 'Choose both dates';
  if (to < from) return "To can't be before From";
  if (to > today) return "To can't be later than today";
  return null;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

function addMonths(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}
const monthStartOf = (iso: string) => `${iso.slice(0, 7)}-01`;

/** DSP-04 AC5: the days a period covers, and the period of the same length just before it (to compare with). */
export function periodRange(period: DispatchPeriod, today: string, custom?: CustomPeriod) {
  if (period === 'custom') {
    // DSP-05 AC3: compared with the same number of days just before; over about 3 months (92 days) it is weekly
    const from = custom?.from ?? addDays(today, -29), to = custom?.to ?? today;
    const n = daysBetween(from, to) + 1;
    return { from, to, bucket: (n > 92 ? 'week' : 'day') as 'day' | 'week', prevFrom: addDays(from, -n), prevTo: addDays(from, -1) };
  }
  if (period === 'last_month') {
    const from = addMonths(monthStartOf(today), -1);
    const prevFrom = addMonths(from, -1);
    return { from, to: addDays(monthStartOf(today), -1), bucket: 'day' as const, prevFrom, prevTo: addDays(from, -1) };
  }
  // DSH-14 AC1: the 1st of this month to today, compared with the same days of last month
  if (period === 'this_month') {
    const from = monthStartOf(today);
    return { from, to: today, bucket: 'day' as const, prevFrom: addMonths(from, -1), prevTo: addMonths(today, -1) };
  }
  if (period === '30d') return { from: addDays(today, -29), to: today, bucket: 'day' as const, prevFrom: addDays(today, -59), prevTo: addDays(today, -30) };
  const n = period === '3m' ? 3 : period === '6m' ? 6 : 12;
  const from = addDays(addMonths(today, -n), 1);
  return { from, to: today, bucket: (n === 3 ? 'day' : 'week') as 'day' | 'week', prevFrom: addDays(addMonths(today, -2 * n), 1), prevTo: addDays(from, -1) };
}

const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** DSP-02/DSP-04: the chart's points for a period (the last 30 days by default). A day with no entry is a gap, not 0;
 *  a day entered before units existed has a gap in the units line. 6 and 12 months show weekly totals of the days entered. */
export function dispatchSeries(rows: DispatchRow[], today: string, period: DispatchPeriod = '30d', custom?: CustomPeriod): DispatchDay[] {
  const by = new Map(rows.map((r) => [r.day.slice(0, 10), r]));
  const { from, to, bucket } = periodRange(period, today, custom);
  const num = (v: unknown) => (v == null ? null : Number(v));
  if (bucket === 'day') {
    const out: DispatchDay[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const r = by.get(day);
      out.push({ day, orders: r ? Number(r.orders) : null, units: r ? num(r.units) : null, note: r?.note ?? null });
    }
    return out;
  }
  const out: DispatchDay[] = [];
  const dow = (new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7;   // 0 = Monday
  for (let start = addDays(from, -dow); start <= to; start = addDays(start, 7)) {
    let orders: number | null = null, units: number | null = null;
    const notes: string[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(start, i);
      if (day < from || day > to) continue;
      const r = by.get(day);
      if (!r) continue;
      orders = (orders ?? 0) + Number(r.orders);
      if (r.units != null) units = (units ?? 0) + Number(r.units);
      if (r.note) notes.push(`${short(day)}: ${r.note}`);
    }
    out.push({ day: start, orders, units, note: notes.length ? notes.join('; ') : null });
  }
  return out;
}

export interface PeriodFigures { orders: number; units: number; unitsPerOrder: number | null; daysEntered: number }
function figures(rows: DispatchRow[], from: string, to: string): PeriodFigures {
  let orders = 0, units = 0, bothOrders = 0, bothUnits = 0, daysEntered = 0;
  for (const r of rows) {
    const d = r.day.slice(0, 10);
    if (d < from || d > to) continue;
    daysEntered++;
    orders += Number(r.orders);
    if (r.units != null) { units += Number(r.units); bothOrders += Number(r.orders); bothUnits += Number(r.units); }
  }
  return { orders, units, unitsPerOrder: bothOrders > 0 ? Math.round((bothUnits / bothOrders) * 100) / 100 : null, daysEntered };
}
const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** DSP-04 AC6: totals for the period (units per order from days with both figures), and the change on the period before. */
export function periodTotals(rows: DispatchRow[], today: string, period: DispatchPeriod, custom?: CustomPeriod) {
  const r = periodRange(period, today, custom);
  const now = figures(rows, r.from, r.to);
  const prev = figures(rows, r.prevFrom, r.prevTo);
  return { ...now, prev, range: r, change: { orders: pct(now.orders, prev.orders), units: pct(now.units, prev.units) } };
}

/** DSP-03: dispatch days before today (from the tracking start) with nothing entered. Same rule as refresh_dispatch_flags(). */
export function missingDispatchDays(today: string, dispatchDays: number[], entered: string[], from: string): string[] {
  const out: string[] = [];
  for (let d = from; d < today; d = addDays(d, 1)) {
    if (dispatchDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay()) && !entered.includes(d)) out.push(d);
  }
  return out;
}

// ---------------------------------------------------------------- DSP-06/DSP-07: per company
/** DSP-06: the companies dispatch is entered for, in the usual order, with the short names used on screen. */
export const DISPATCH_COMPANIES = ['CMR', 'ARC', 'YD', 'GOE', 'GOA', 'GEN', 'ALS'] as const;
export const DISPATCH_COMPANY_NAMES: Record<string, string> = {
  CMR: 'Caemora', ARC: 'ARC', YD: 'Youdent', GOE: 'Goenche', GOA: 'Goasales', GEN: 'Gentech', ALS: 'Al Store',
};
const coName = (c: string) => DISPATCH_COMPANY_NAMES[c] ?? c;

export interface CompanyDispatchRow { day: string; company_code: string; orders: number; units: number }

/**
 * DSP-06 AC1/AC2: the figures typed for each company. Both blank = that company not entered (cleared if it was);
 * otherwise both are needed, whole numbers, units never fewer than orders. At least one company must be entered.
 */
export function parseCompanyDispatch(entries: { company_code: string; orders: string; units: string }[]) {
  const rows: { company_code: string; orders: number | null; units: number | null }[] = [];
  const total = { orders: 0, units: 0 };
  for (const x of entries) {
    const o = (x.orders ?? '').trim(), u = (x.units ?? '').trim();
    if (o === '' && u === '') { rows.push({ company_code: x.company_code, orders: null, units: null }); continue; }
    const err = validateOrders(o) ?? validateUnits(u, o);
    if (err) return { error: `${coName(x.company_code)}: ${err.charAt(0).toLowerCase()}${err.slice(1)}`, rows: [], total };
    rows.push({ company_code: x.company_code, orders: Number(o), units: Number(u) });
    total.orders += Number(o); total.units += Number(u);
  }
  if (!rows.some((r) => r.orders != null)) return { error: 'Enter orders and units for at least one company.', rows: [], total };
  return { error: null as string | null, rows, total };
}

/** DSP-07: one company's days, in the shape the chart and totals use. */
export function companyDispatchRows(rows: CompanyDispatchRow[], company: string): DispatchRow[] {
  return rows.filter((r) => r.company_code === company).map((r) => ({ day: r.day, orders: Number(r.orders), units: Number(r.units), note: null }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** DSP-06 AC3: a day's orders by company, e.g. "Caemora 20 · ARC 10" (usual company order). */
export function dayBreakdown(rows: CompanyDispatchRow[], day: string): string {
  const order = (c: string) => { const i = (DISPATCH_COMPANIES as readonly string[]).indexOf(c); return i < 0 ? 99 : i; };
  return rows.filter((r) => r.day.slice(0, 10) === day).sort((a, b) => order(a.company_code) - order(b.company_code))
    .map((r) => `${coName(r.company_code)} ${Number(r.orders)}`).join(' · ');
}

// SAL-04..SAL-07 (24 Dec 2026): VAT by quarter under Sales. Pure figures, worked out from the monthly sales typed in
// (£, including VAT) and each company's VAT rate. Flat Rate: VAT due = the rate × the quarter's sales including VAT.

/** HMRC limits used by the registration watch (SAL-07). */
export const VAT_REGISTRATION_LIMIT = 90000;
export const FLAT_RATE_LEAVE_LIMIT = 230000;
/** A warning shows from this share of a limit. */
export const NEAR_SHARE = 0.8;

/** The three ways HMRC sets quarters: 3 = Mar/Jun/Sep/Dec (the default), 1 = Jan/Apr/Jul/Oct, 2 = Feb/May/Aug/Nov. */
export const QUARTER_SETS: Record<1 | 2 | 3, string> = { 3: 'Mar, Jun, Sep, Dec', 1: 'Jan, Apr, Jul, Oct', 2: 'Feb, May, Aug, Nov' };

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const iso = (y: number, m0: number, d: number) => new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10);
const monthStart = (y: number, m0: number) => iso(y, m0, 1);

export interface Quarter {
  end: string;        // last day of the quarter (e.g. 2026-12-31)
  months: string[];   // its three months, first-of-month dates, oldest first
  label: string;      // "Oct to Dec 2026"
  due: string;        // return and payment due: one month and seven days after the quarter ends
}

/** SAL-04 AC2: the quarter that ends in month m0 (0-based) of year y. */
export function quarterEnding(y: number, m0: number): Quarter {
  const months = [2, 1, 0].map((k) => monthStart(y, m0 - k));
  const first = new Date(`${months[0]}T00:00:00Z`), last = new Date(`${months[2]}T00:00:00Z`);
  const fy = first.getUTCFullYear(), ly = last.getUTCFullYear();
  const label = `${MON[first.getUTCMonth()]}${fy !== ly ? ` ${fy}` : ''} to ${MON[last.getUTCMonth()]} ${ly}`;
  return { end: iso(y, m0 + 1, 0), months, label, due: iso(y, m0 + 2, 7) };
}

/** SAL-04 AC2 / SAL-06: the quarter running on `today` and the `count - 1` before it, newest first. */
export function quarters(today: string, endSet: 1 | 2 | 3, count = 5): Quarter[] {
  const y = Number(today.slice(0, 4)), m0 = Number(today.slice(5, 7)) - 1;
  // the first quarter-end month on or after today's month
  let k = m0;
  while ((k + 1) % 3 !== endSet % 3) k++;
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, k - 3 * i, 1));
    return quarterEnding(d.getUTCFullYear(), d.getUTCMonth());
  });
}

/** SAL-05 AC3: VAT paid is recorded in the app from go-live; a quarter due before then with nothing recorded is not
 *  called overdue (it was paid outside the app), only "not recorded here". */
export const VAT_TRACKED_FROM = '2026-12-24';

export type VatState = 'paid' | 'running' | 'overdue' | 'soon' | 'due' | 'before';
export interface VatQuarter extends Quarter {
  sales: number; entered: number; vat: number; state: VatState; daysLeft: number;
  paid: { amount: number; paid_on: string; reference: string | null } | null;
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** SAL-04 AC2 / SAL-05 AC1: each quarter's sales, VAT due (rate × sales including VAT, to the penny), when it is due
 *  and where it stands: paid, quarter still running, overdue, due within 14 days, or due later. */
export function vatQuarters(
  rows: { month: string; amount_gbp: number | string }[], ratePct: number, qs: Quarter[], today: string,
  payments: { quarter_end: string; amount_gbp: number | string; paid_on: string; reference: string | null }[] = [],
  trackedFrom = VAT_TRACKED_FROM,
): VatQuarter[] {
  const by = new Map(rows.map((r) => [r.month.slice(0, 10), Number(r.amount_gbp)]));
  return qs.map((q) => {
    const got = q.months.filter((m) => by.has(m));
    const sales = Math.round(got.reduce((t, m) => t + by.get(m)!, 0) * 100) / 100;
    const vat = Math.round(sales * ratePct) / 100;
    const p = payments.find((x) => x.quarter_end.slice(0, 10) === q.end);
    const daysLeft = days(today, q.due);
    const state: VatState = p ? 'paid' : today <= q.end ? 'running' : q.due < trackedFrom ? 'before'
      : daysLeft < 0 ? 'overdue' : daysLeft <= 14 ? 'soon' : 'due';
    return { ...q, sales, entered: got.length, vat, state, daysLeft, paid: p ? { amount: Number(p.amount_gbp), paid_on: p.paid_on, reference: p.reference } : null };
  });
}

/** SAL-05 AC1: the deadlines that matter now: every quarter not recorded as paid (from go-live), soonest first, so
 *  overdue ones come first; the running quarter is included so its date is known in advance. */
export function keyDeadlines<T extends { company: string; q: VatQuarter }>(items: T[]): T[] {
  return items.filter((i) => i.q.state !== 'paid' && i.q.state !== 'before').sort((a, b) => a.q.due.localeCompare(b.q.due) || a.company.localeCompare(b.company));
}

export type Watch = 'ok' | 'near' | 'over';
/** SAL-07: sales over the 12 complete months ending last month, against a limit. */
export function rolling12(rows: { month: string; amount_gbp: number | string }[], today: string, limit: number) {
  const y = Number(today.slice(0, 4)), m0 = Number(today.slice(5, 7)) - 1;
  const months = Array.from({ length: 12 }, (_, i) => monthStart(y, m0 - 12 + i));
  const by = new Map(rows.map((r) => [r.month.slice(0, 10), Number(r.amount_gbp)]));
  const total = Math.round(months.reduce((t, m) => t + (by.get(m) ?? 0), 0) * 100) / 100;
  const entered = months.filter((m) => by.has(m)).length;
  const state: Watch = total > limit ? 'over' : total >= limit * NEAR_SHARE ? 'near' : 'ok';
  return { total, entered, limit, state, share: total / limit, from: months[0], to: months[11] };
}

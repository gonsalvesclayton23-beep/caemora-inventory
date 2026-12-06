// REC-09: what was due to a supplier before and after each payment of the month, per company and currency.
export interface RecRow { company_code: string | null; currency: string; opening_balance: number; purchases: number; credit_notes: number }
export interface RecPayment { id: number; company_code: string; currency: string; amount: number; confirmed: boolean; paid_on: string | null }
export interface DueAround { before: number; after: number; counted: boolean }

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Starts from the month's due before any payment (opening + purchases − credit notes for that company) and takes off each
 * confirmed payment in date order (undated last). An unconfirmed payment is not deducted (REC-02 AC3), so before = after.
 * After the last confirmed payment is the month's closing due.
 */
export function paymentBalances(rows: RecRow[], payments: RecPayment[]): Map<number, DueAround> {
  const due = new Map<string, number>();
  for (const r of rows) {
    if (r.company_code == null) continue;   // credit notes for all companies count on the supplier total only
    due.set(`${r.company_code}|${r.currency}`, Number(r.opening_balance) + Number(r.purchases) - Number(r.credit_notes));
  }
  const out = new Map<number, DueAround>();
  const ordered = [...payments].sort((a, b) =>
    (a.paid_on == null ? 1 : 0) - (b.paid_on == null ? 1 : 0) || String(a.paid_on ?? '').localeCompare(String(b.paid_on ?? '')) || a.id - b.id);
  for (const p of ordered) {
    const k = `${p.company_code}|${p.currency}`;
    const before = r2(due.get(k) ?? 0);
    const after = p.confirmed ? r2(before - Number(p.amount)) : before;
    due.set(k, after);
    out.set(p.id, { before, after, counted: p.confirmed });
  }
  return out;
}

/** REC-10: one row per company (and "all companies" credit notes) with what it owes the supplier in the month, by currency. */
export interface RecMonthRow { company_code: string | null; currency: string; period_month: string; opening_balance: number; purchases: number;
  credit_notes: number; payments: number; unconfirmed_payments: number; closing_balance: number }
export interface BalanceRow { company: string | null; opening: number; bought: number; credits: number; paid: number; unconfirmed: number; due: number }
export interface BalanceBlock { currency: string; rows: BalanceRow[]; total: BalanceRow }

/**
 * REC-10 AC1: from the supplier's reconciliation rows up to the month, every company that owes (or is owed) anything shows,
 * even with nothing bought or paid that month (it carries its last closing as the opening). The total is the sum of the rows,
 * so it always adds up. One block per currency, ₹ first.
 */
export function balanceBlocks(rows: RecMonthRow[], month: string, company = ''): BalanceBlock[] {
  const latest = new Map<string, RecMonthRow>();
  for (const r of rows) {
    if (String(r.period_month) > month) continue;
    if (company && r.company_code !== company && r.company_code != null) continue;
    const k = `${r.currency}|${r.company_code ?? ''}`;
    const cur = latest.get(k);
    if (!cur || String(r.period_month) > String(cur.period_month)) latest.set(k, r);
  }
  const blocks = new Map<string, BalanceBlock>();
  for (const r of latest.values()) {
    const now = String(r.period_month) === month;
    const row: BalanceRow = now
      ? { company: r.company_code, opening: r2(Number(r.opening_balance)), bought: r2(Number(r.purchases)), credits: r2(Number(r.credit_notes)),
          paid: r2(Number(r.payments)), unconfirmed: r2(Number(r.unconfirmed_payments ?? 0)), due: r2(Number(r.closing_balance)) }
      : { company: r.company_code, opening: r2(Number(r.closing_balance)), bought: 0, credits: 0, paid: 0, unconfirmed: 0, due: r2(Number(r.closing_balance)) };
    if (!now && Math.abs(row.due) < 0.005) continue;
    const b = blocks.get(r.currency) ?? blocks.set(r.currency, { currency: r.currency, rows: [], total: { company: null, opening: 0, bought: 0, credits: 0, paid: 0, unconfirmed: 0, due: 0 } }).get(r.currency)!;
    b.rows.push(row);
    for (const f of ['opening', 'bought', 'credits', 'paid', 'unconfirmed', 'due'] as const) b.total[f] = r2(b.total[f] + row[f]);
  }
  const order = (c: string | null) => (c == null ? 'zzz' : c);
  return [...blocks.values()]
    .map((b) => ({ ...b, rows: b.rows.sort((x, y) => order(x.company).localeCompare(order(y.company))) }))
    .sort((a, b) => (a.currency === 'INR' ? 0 : 1) - (b.currency === 'INR' ? 0 : 1));
}

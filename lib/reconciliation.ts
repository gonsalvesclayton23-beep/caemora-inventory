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

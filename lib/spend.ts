// PUR-20 and REC-13..REC-15 (24 Dec 2026): what was bought in a month, what is paid and left, month by month, and who paid it.
// ₹ and £ are kept apart (as everywhere on Reconciliation): a ₹ invoice is never added to a £ one.

const r2 = (n: number) => Math.round(n * 100) / 100;
export interface Spend3 { bought: number; paid: number; left: number }

/** PUR-20 AC1 / REC-13 AC1: the month's purchases (goods + courier) in ₹ and in £, what is paid and what is left to pay. */
export function monthSpend(rows: { currency: string; value: number | string; paid: number | string; left_to_pay: number | string }[]) {
  const out: Record<'INR' | 'GBP', Spend3> = { INR: { bought: 0, paid: 0, left: 0 }, GBP: { bought: 0, paid: 0, left: 0 } };
  for (const x of rows) {
    const t = out[x.currency as 'INR' | 'GBP'];
    if (!t) continue;
    t.bought += Number(x.value); t.paid += Number(x.paid); t.left += Number(x.left_to_pay);
  }
  for (const t of Object.values(out)) { t.bought = r2(t.bought); t.paid = r2(t.paid); t.left = r2(t.left); }
  return { ...out, allPaid: out.INR.left <= 0.005 && out.GBP.left <= 0.005 };
}

/** REC-14: the months ending with `latest` (first of the month, YYYY-MM-DD), oldest first. */
export function lastMonths(latest: string, n: number): string[] {
  const [y, m] = latest.slice(0, 7).split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 10);
  });
}

export interface SpendPoint { month: string; inr: number; gbp: number; paidInr: number; paidGbp: number }
/** REC-14 AC1: bought and paid per month, ₹ and £ apart; months with nothing bought are 0. */
export function spendSeries(rows: { period_month: string; currency: string; value: number | string; paid: number | string }[], months: string[]): SpendPoint[] {
  const at = new Map(months.map((m) => [m, { month: m, inr: 0, gbp: 0, paidInr: 0, paidGbp: 0 }]));
  for (const x of rows) {
    const p = at.get(x.period_month.slice(0, 10));
    if (!p) continue;
    if (x.currency === 'INR') { p.inr += Number(x.value); p.paidInr += Number(x.paid); }
    if (x.currency === 'GBP') { p.gbp += Number(x.value); p.paidGbp += Number(x.paid); }
  }
  return [...at.values()].map((p) => ({ month: p.month, inr: r2(p.inr), gbp: r2(p.gbp), paidInr: r2(p.paidInr), paidGbp: r2(p.paidGbp) }));
}

export interface PaidFrom { key: string; label: string; inr: number; gbp: number; gbpMissing: number; payments: number }
/**
 * REC-15 AC1: how much each company paid in the month: the ₹ it sent, and the £ that left its account (£ payments, plus the £
 * recorded on ₹ payments). A ₹ payment with no £ recorded is counted in gbpMissing. A payment from a personal or other account
 * is shown under that name. Most £ first.
 */
export function paidFrom(payments: { paid_from_company: string | null; paid_from: string | null; currency: string; amount: number | string; amount_gbp: number | string | null }[],
  names: Map<string, string>): PaidFrom[] {
  const by = new Map<string, PaidFrom>();
  for (const p of payments) {
    const key = p.paid_from_company ?? `other:${p.paid_from ?? 'Other'}`;
    const label = p.paid_from_company ? names.get(p.paid_from_company) ?? p.paid_from_company : p.paid_from?.trim() || 'Personal / other';
    const o = by.get(key) ?? { key, label, inr: 0, gbp: 0, gbpMissing: 0, payments: 0 };
    o.payments += 1;
    if (p.currency === 'GBP') o.gbp += Number(p.amount);
    else if (p.currency === 'INR') {
      o.inr += Number(p.amount);
      if (p.amount_gbp != null) o.gbp += Number(p.amount_gbp); else o.gbpMissing += 1;
    }
    by.set(key, o);
  }
  return [...by.values()].map((o) => ({ ...o, inr: r2(o.inr), gbp: r2(o.gbp) })).sort((a, b) => b.gbp - a.gbp || b.inr - a.inr);
}

// PAY-01..04: paying suppliers from the UK; FX-02: what a lower ₹/£ rate does to margins; PRD-12 messages.
export type Tone = 'red' | 'green' | 'amber';
export interface Warning { tone: Tone; text: string }

export interface LineCheck {
  line_id: number; product_name: string; qty: number; unit_price: number | null; courier_per_unit: number | null;
  prev_price: number | null; prev_courier: number | null; prev_invoice: string | null; increase_reason: string | null;
  short_qty: number; defective_qty: number; edits: number | null;
  last_edit: { by: string | null; at: string; price: [number | null, number | null]; courier: [number | null, number | null]; qty: [number | null, number | null] } | null;
  worst_vs_usual_pct: number | null; boxes_without_courier_invoice: number | null;
}

/** PAY-03: a box's courier per kg this much above the supplier's usual is worth a question. */
export const PER_KG_ABOVE_USUAL_PCT = 20;
export const PRICE_CHANGE_WAITING = 'Saved. The price change is waiting for the super admin\'s approval; the old figure stays until then.';

const SYM: Record<string, string> = { INR: '₹', GBP: '£' };
export function cur(v: number, currency: string, dp?: number) {
  const n = Math.abs(Number(v));
  const d = dp ?? (Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2);
  return `${SYM[currency] ?? ''}${n.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}
const signed = (v: number, currency: string) => `${v < 0 ? '−' : '+'}${cur(v, currency)}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
const num = (v: unknown) => (v == null ? null : Number(v));

/** PAY-03 AC1/AC2: what to look at on an invoice before paying. Up is red, down is green; the rest amber. It only informs. */
export function invoiceWarnings(lines: LineCheck[], currency: string): Warning[] {
  const out: Warning[] = [];
  for (const l of lines) {
    const name = l.product_name, qty = Number(l.qty);
    const price = num(l.unit_price), prevPrice = num(l.prev_price), courier = num(l.courier_per_unit), prevCourier = num(l.prev_courier);
    const was = l.prev_invoice ? `; was ${l.prev_invoice}` : '';
    if (price != null && prevPrice != null && price !== prevPrice) {
      const d = price - prevPrice;
      out.push(d > 0
        ? { tone: 'red', text: `${name}: price up from ${cur(prevPrice, currency)} to ${cur(price, currency)} (${signed(d, currency)} a unit, ${signed(d * qty, currency)} on ${qty} units${was}).${l.increase_reason ? ` Reason given: ${l.increase_reason}` : ' No reason given'}` }
        : { tone: 'green', text: `${name}: price down from ${cur(prevPrice, currency)} to ${cur(price, currency)} (${signed(d, currency)} a unit)` });
    }
    if (courier != null && prevCourier != null && courier !== prevCourier) {
      const d = courier - prevCourier;
      out.push(d > 0
        ? { tone: 'red', text: `${name}: courier up from ${cur(prevCourier, currency)} to ${cur(courier, currency)} (${signed(d, currency)} a unit, ${signed(d * qty, currency)} on ${qty} units${was}).${l.increase_reason ? ` Reason given: ${l.increase_reason}` : ' No reason given'}` }
        : { tone: 'green', text: `${name}: courier down from ${cur(prevCourier, currency)} to ${cur(courier, currency)} (${signed(d, currency)} a unit)` });
    }
    if (l.edits && l.last_edit) {
      const e = l.last_edit, parts: string[] = [];
      const pair = (label: string, p: [number | null, number | null], money = true) => {
        if (p[0] != null && p[1] != null && Number(p[0]) !== Number(p[1])) parts.push(`${label} ${money ? cur(Number(p[0]), currency) : p[0]} → ${money ? cur(Number(p[1]), currency) : p[1]}`);
      };
      pair('price', e.price); pair('courier', e.courier); pair('units', e.qty, false);
      out.push({ tone: 'red', text: `${name}: changed after it was entered (${l.edits} edit${l.edits === 1 ? '' : 's'}), last by ${e.by ?? 'someone'} on ${day(e.at)}${parts.length ? `: ${parts.join(', ')}` : ''}` });
    }
    if (l.worst_vs_usual_pct != null && Number(l.worst_vs_usual_pct) > PER_KG_ABOVE_USUAL_PCT)
      out.push({ tone: 'amber', text: `${name}: its box's courier per kg is ${Number(l.worst_vs_usual_pct)}% above usual` });
    if (l.boxes_without_courier_invoice) out.push({ tone: 'amber', text: `${name}: no courier invoice uploaded for its box yet` });
    if (l.short_qty || l.defective_qty) {
      const bits = [l.short_qty ? `${l.short_qty} short` : '', l.defective_qty ? `${l.defective_qty} defective` : ''].filter(Boolean);
      out.push({ tone: 'amber', text: `${name}: ${bits.join(' and ')} on arrival` });
    }
  }
  return out;
}

/** PAY-04 AC1: a ₹ invoice in £ at the rate it was entered on, and at today's rate. Costing more now is red. */
export function fxNote(i: { currency: string; total: number; gbp_at_entry: number | null; rate_at_entry: number | null; rate_today: number | null; gbp_today: number | null }): Warning | null {
  if (i.currency !== 'INR' || !i.rate_at_entry || !i.rate_today || i.gbp_at_entry == null || i.gbp_today == null) return null;
  const d = Math.round((Number(i.gbp_today) - Number(i.gbp_at_entry)) * 100) / 100;
  if (Math.abs(d) < 0.01) return null;
  return { tone: d > 0 ? 'red' : 'green',
    text: `Entered at ₹${Number(i.rate_at_entry).toFixed(2)}/£: ${cur(Number(i.gbp_at_entry), 'GBP', 2)}. At today's ₹${Number(i.rate_today).toFixed(2)}/£: ${cur(Number(i.gbp_today), 'GBP', 2)} (${d > 0 ? '+' : '−'}${cur(Math.abs(d), 'GBP', 2)})` };
}

/** PAY-02: the amount to pre-fill: the ticked invoices (opening or invoice payment), or the month's balance (closing). */
export function payAmount(kind: string, invoices: { invoice_key: string; left_to_pay: number }[], ticked: string[], closingBalance: number | null): number {
  if (kind === 'closing' && closingBalance != null) return Math.max(0, Math.round(closingBalance * 100) / 100);
  return Math.round(invoices.filter((i) => ticked.includes(i.invoice_key)).reduce((t, i) => t + Number(i.left_to_pay), 0) * 100) / 100;
}

/** FX-02 AC1: products whose margin was worked out at a rate more than pct% above today's, worst first. */
export function fxDrop<T extends { fxRate: number; landedThen: number; landedNow: number; profitThen: number | null; profitNow: number | null }>(rows: T[], today: number, pct: number) {
  return rows
    .filter((r) => r.fxRate > 0 && today > 0 && ((r.fxRate - today) / r.fxRate) * 100 > pct)
    .map((r) => ({ ...r, dropPct: Math.round(((r.fxRate - today) / r.fxRate) * 1000) / 10,
      profitChange: r.profitThen != null && r.profitNow != null ? Math.round((r.profitNow - r.profitThen) * 100) / 100 : null }))
    .sort((a, b) => (a.profitChange ?? 0) - (b.profitChange ?? 0) || b.dropPct - a.dropPct);
}

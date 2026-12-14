// PAY-10 (22 Dec 2026): change a payment and the boxes it pays. PAY-11: how a box was paid.
import { cur } from './payments';
import { parseAmount } from './format';

export interface ChangePortion {
  line_id: number; shipment_id: number | null; box_label: string | null; box_sent_on: string | null; invoice_date: string | null;
  period_month: string; product_name: string; value: number; paid: number;
}
export interface ChoiceBox {
  key: string; item: { shipment_id: number } | { line_id: number }; label: string; date: string;
  total: number; byOthers: number; byThis: number; available: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The boxes a payment can pay: those it pays now, and those with something left to pay. "Available" is what this payment
 *  could take off the box: its total less what other payments paid. Oldest first (date sent; an unboxed product: invoice date). */
export function choiceBoxes(portions: ChangePortion[], thisPayment: { line_id: number; shipment_id: number | null; amount: number }[]): ChoiceBox[] {
  const mine = new Map<string, number>();
  for (const a of thisPayment) { const k = `${a.line_id}:${a.shipment_id ?? ''}`; mine.set(k, (mine.get(k) ?? 0) + Number(a.amount)); }
  const boxes = new Map<string, ChoiceBox>();
  for (const p of portions) {
    const key = p.shipment_id != null ? `s${p.shipment_id}` : `l${p.line_id}`;
    const b = boxes.get(key) ?? {
      key, item: p.shipment_id != null ? { shipment_id: p.shipment_id } : { line_id: p.line_id },
      label: p.shipment_id != null ? (p.box_label ?? `Box #${p.shipment_id}`) : `Not in a box: ${p.product_name}`,
      date: (p.shipment_id != null ? p.box_sent_on : p.invoice_date) ?? p.period_month, total: 0, byOthers: 0, byThis: 0, available: 0,
    };
    const m = mine.get(`${p.line_id}:${p.shipment_id ?? ''}`) ?? 0;
    b.total = r2(b.total + Number(p.value)); b.byThis = r2(b.byThis + m); b.byOthers = r2(b.byOthers + Number(p.paid) - m);
    b.available = r2(b.total - b.byOthers);
    boxes.set(key, b);
  }
  return [...boxes.values()].filter((b) => b.byThis > 0.005 || b.available > 0.005)
    .sort((a, b) => a.date.localeCompare(b.date) || Number('line_id' in a.item) - Number('line_id' in b.item) || a.key.localeCompare(b.key));
}

/** What the payment will pay on each ticked box, oldest first, and what is left over (not matched to any box). */
export function matchPreview(amount: number, ticked: ChoiceBox[]): { per: Map<string, number>; matched: number; notMatched: number; short: number } {
  let left = Math.max(0, amount);
  const per = new Map<string, number>();
  for (const b of [...ticked].sort((a, c) => a.date.localeCompare(c.date))) { const take = r2(Math.min(left, b.available)); per.set(b.key, take); left = r2(left - take); }
  const matched = r2(Math.max(0, amount) - left);
  return { per, matched, notMatched: left, short: r2(ticked.reduce((n, b) => n + b.available, 0) - matched) };
}

export interface PaymentChangeInput {
  amount: string; amountGbp: string; paidOn: string; method: string; reference: string; notes: string; reason: string;
  items: ({ shipment_id: number } | { line_id: number })[];
}
/** PAY-10 AC1: the amount is required (commas allowed, paise kept); a date and how it was paid too. */
export function parsePaymentChange(v: PaymentChangeInput, settled: boolean):
  { row: { amount: number; amount_gbp: number | null; paid_on: string; method: string; reference: string | null; notes: string | null; reason: string | null; items: PaymentChangeInput['items'] } } | { error: string } {
  const amount = parseAmount(v.amount);
  if (!(amount != null && amount > 0)) return { error: 'Enter the amount paid.' };
  const gbp = v.amountGbp.trim() ? parseAmount(v.amountGbp) : null;
  if (v.amountGbp.trim() && !(gbp != null && gbp > 0)) return { error: 'Enter the £ that left the account, or leave it blank.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.paidOn)) return { error: 'Enter the date paid.' };
  if (!v.method.trim()) return { error: 'Choose how it was paid.' };
  if (settled && !v.reason.trim()) return { error: 'This payment is in a settled month: give a reason for the change.' };
  return { row: { amount, amount_gbp: gbp, paid_on: v.paidOn, method: v.method.trim(), reference: v.reference.trim() || null,
    notes: v.notes.trim() || null, reason: v.reason.trim() || null, items: v.items } };
}

export interface BoxPaymentDetail {
  payment_id: number; on_this_box: number; payment_amount: number; currency: string; amount_gbp: number | null; fx_rate: number | null;
  paid_on: string | null; method: string | null; reference: string | null; other_boxes: string | null; boxes_paid: number;
}
/** PAY-11: "Wise · ref 123456 · 14 Dec 2026" */
export function paidHow(d: Pick<BoxPaymentDetail, 'method' | 'reference' | 'paid_on'>): string {
  const day = d.paid_on ? new Date(`${d.paid_on}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return [d.method ?? 'Method not recorded', d.reference ? `ref ${d.reference}` : 'no reference', day].filter(Boolean).join(' · ');
}
/** PAY-11: "₹61,215 of one payment of ₹1,99,508, which also paid FBA15MZVZLG9, FBA15MZVTYXM" */
export function paidShare(d: BoxPaymentDetail): string {
  const share = cur(Number(d.on_this_box), d.currency);
  if (d.boxes_paid <= 1 && Math.abs(Number(d.on_this_box) - Number(d.payment_amount)) < 0.005) return `${share} paid`;
  return `${share} of one payment of ${cur(Number(d.payment_amount), d.currency)}${d.other_boxes ? `, which also paid ${d.other_boxes}` : ''}`;
}

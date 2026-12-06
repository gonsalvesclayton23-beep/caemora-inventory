// REC-11: Reconciliation is built from the month's boxes: what each cost, what has been paid on it, what is left to pay,
// with ₹ and £ in their own columns. The summary at the top is the total of the same table, so the two always agree.
export interface MonthPortion {
  line_id: number; shipment_id: number | null; company_code: string; currency: string; box_label: string | null; box_sent_on: string | null;
  box_status: string | null; product_name: string; units: number; value: number; paid: number; left_to_pay: number;
}
export interface Money3 { value: number; paid: number; left: number }
export interface MonthBox {
  key: string; shipmentId: number | null; label: string; company: string; sent: string | null; boxStatus: string | null; units: number;
  money: Record<string, Money3>; status: 'paid' | 'part' | 'unpaid';
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const zero = (): Money3 => ({ value: 0, paid: 0, left: 0 });

/** REC-11 AC1: one row per box (products not boxed yet after), each currency apart; totals per currency from the same rows. */
export function monthBoxes(portions: MonthPortion[]): { rows: MonthBox[]; totals: Record<string, Money3>; currencies: string[] } {
  const map = new Map<string, MonthBox>();
  const totals: Record<string, Money3> = {};
  for (const p of portions) {
    const key = p.shipment_id != null ? `box:${p.shipment_id}` : `line:${p.line_id}`;
    let b = map.get(key);
    if (!b) {
      b = { key, shipmentId: p.shipment_id, label: p.shipment_id != null ? (p.box_label ?? `Box #${p.shipment_id}`) : `Not in a box yet: ${p.product_name}`,
        company: p.company_code, sent: p.shipment_id != null ? p.box_sent_on : null, boxStatus: p.box_status, units: 0, money: {}, status: 'unpaid' };
      map.set(key, b);
    }
    b.units += Number(p.units);
    const m = (b.money[p.currency] ??= zero()), t = (totals[p.currency] ??= zero());
    for (const [f, v] of [['value', p.value], ['paid', p.paid], ['left', p.left_to_pay]] as const) { m[f] = r2(m[f] + Number(v)); t[f] = r2(t[f] + Number(v)); }
  }
  const rows = [...map.values()];
  for (const b of rows) {
    const ms = Object.values(b.money);
    const left = ms.reduce((s, m) => s + m.left, 0), paid = ms.reduce((s, m) => s + m.paid, 0);
    b.status = left <= 0.005 ? 'paid' : paid > 0 ? 'part' : 'unpaid';
  }
  rows.sort((a, b) => (a.shipmentId == null ? 1 : 0) - (b.shipmentId == null ? 1 : 0) || String(a.sent ?? '9').localeCompare(String(b.sent ?? '9')) || a.key.localeCompare(b.key));
  const currencies = Object.keys(totals).sort((a, b) => (a === 'INR' ? 0 : 1) - (b === 'INR' ? 0 : 1));
  return { rows, totals, currencies };
}

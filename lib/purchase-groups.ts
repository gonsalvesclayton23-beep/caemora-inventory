// PUR-07: group the Purchases tab by shipment. Each shipment holds its products; split lines show under each box with
// that box's units; anything not yet in a box is listed under "Not in a shipment yet", so every unit appears once.

export interface GroupShipment {
  id: number; box_no: string | null; amazon_shipment_id: string | null; tracking_no: string | null;
  company_code: string | null; company_name: string | null; status: string; destination: string | null; created_on: string | null;
}
export interface GroupLine {
  id: number; period_month: string; product_name: string; qty: number; currency: string; line_total: number | string;
  received_qty: number; shipment_id: number | null; [k: string]: any;
}
export interface GroupItem { shipment_id: number; purchase_line_id: number; qty: number; short_qty: number }

export interface GroupRow<L extends GroupLine = GroupLine> {
  line: L;
  units: number;      // units of the line in this shipment (or not yet boxed)
  partOf: number;     // the line's full quantity
  value: number;      // this share of the line's total, in the line's currency
  received: number;   // units received in this shipment
}
export interface Group<L extends GroupLine = GroupLine> {
  shipment: GroupShipment | null;
  title: string;
  rows: GroupRow<L>[];
  products: number;
  units: number;
  totals: Record<string, number>;   // per currency, never added together
  received: string;
  otherMonths: string | null;
  /** PUR-07 AC7: the total row at the bottom, one per currency (₹ and £ never added together) */
  footer: { currency: string; goods: number; courier: number; total: number }[];
  /** PUR-11: who the box's products were bought from, A–Z */
  suppliers: string[];
}

const monthName = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const round2 = (n: number) => Math.round(n * 100) / 100;

export const shipmentTitle = (s: GroupShipment) => s.amazon_shipment_id ?? (s.box_no ? `Box ${s.box_no}` : s.tracking_no ?? `Shipment #${s.id}`);

export function groupByShipment<L extends GroupLine>(lines: L[], items: GroupItem[], shipments: GroupShipment[],
  otherMonths: Map<number, { month: string; lines: number }[]> = new Map()): Group<L>[] {
  const byShipment = new Map<number, GroupRow<L>[]>();
  const loose: GroupRow<L>[] = [];
  const add = (sid: number, r: GroupRow<L>) => (byShipment.get(sid) ?? byShipment.set(sid, []).get(sid)!).push(r);
  const share = (l: L, units: number) => (l.qty ? round2(Number(l.line_total) * units / l.qty) : 0);

  for (const l of lines) {
    const its = items.filter((i) => i.purchase_line_id === l.id);
    let boxed = 0;
    if (its.length) {
      for (const i of its) {
        add(i.shipment_id, { line: l, units: i.qty, partOf: l.qty, value: share(l, i.qty), received: i.qty - i.short_qty });
        boxed += i.qty;
      }
    } else if (l.shipment_id) {
      // older lines linked to a shipment without box contents: the whole line is in it
      add(l.shipment_id, { line: l, units: l.qty, partOf: l.qty, value: share(l, l.qty), received: l.received_qty });
      boxed = l.qty;
    }
    if (boxed < l.qty) loose.push({ line: l, units: l.qty - boxed, partOf: l.qty, value: share(l, l.qty - boxed), received: 0 });
  }

  const summarise = (shipment: GroupShipment | null, title: string, rows: GroupRow<L>[]): Group<L> => {
    const totals: Record<string, number> = {};
    for (const r of rows) totals[r.line.currency] = round2((totals[r.line.currency] ?? 0) + r.value);
    const units = rows.reduce((t, r) => t + r.units, 0);
    const got = rows.reduce((t, r) => t + r.received, 0);
    const other = shipment ? otherMonths.get(shipment.id) : undefined;
    const foot = new Map<string, { currency: string; goods: number; courier: number; total: number }>();
    for (const r of rows) {
      const f = foot.get(r.line.currency) ?? foot.set(r.line.currency, { currency: r.line.currency, goods: 0, courier: 0, total: 0 }).get(r.line.currency)!;
      f.goods = round2(f.goods + Number(r.line.unit_price ?? 0) * r.units);
      f.courier = round2(f.courier + Number(r.line.courier_per_unit ?? 0) * r.units);
      f.total = round2(f.total + r.value);
    }
    return {
      shipment, title, rows, products: new Set(rows.map((r) => r.line.id)).size, units, totals,
      // nothing is "received" while a box is still on its way
      received: shipment && !['in_transit', 'cancelled'].includes(shipment.status)
        ? `Received: ${got.toLocaleString('en-GB')} of ${units.toLocaleString('en-GB')}${units > got ? `, ${units - got} short` : ''}` : '',
      footer: [...foot.values()].sort((a, b) => (a.currency === 'INR' ? -1 : b.currency === 'INR' ? 1 : 0)),
      suppliers: [...new Set(rows.map((r) => r.line.vendor_name).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b)),
      otherMonths: other?.length ? other.map((o) => `+${o.lines} line${o.lines === 1 ? '' : 's'} in ${monthName(o.month)}`).join(', ') : null,
    };
  };

  const known = new Map(shipments.map((s) => [s.id, s]));
  const groups = [...byShipment.entries()].map(([sid, rows]) => {
    const s = known.get(sid) ?? { id: sid, box_no: null, amazon_shipment_id: null, tracking_no: null, company_code: null, company_name: null, status: '', destination: null, created_on: null };
    return summarise(s, shipmentTitle(s), rows);
  });
  // PUR-18: the box entered last first (its newest line), so a purchase just saved is at the top; then the newest box
  const latest = (g: Group<L>) => Math.max(...g.rows.map((r) => r.line.id));
  groups.sort((a, b) => latest(b) - latest(a) || b.shipment!.id - a.shipment!.id);
  if (loose.length) groups.push(summarise(null, 'Not in a shipment yet', loose));
  return groups;
}

/** UI-07: how a box stands out on Purchases: a shaded header band and a coloured left edge, alternating indigo / teal
 *  so neighbouring boxes differ; products not in a box yet are amber. */
export function boxTone(index: number, isBox: boolean): { header: string; edge: string } {
  if (!isBox) return { header: 'bg-amber-50 dark:bg-amber-950/40', edge: 'border-l-amber-500' };
  return index % 2 === 0
    ? { header: 'bg-indigo-50 dark:bg-indigo-950/60', edge: 'border-l-indigo-500' }
    : { header: 'bg-teal-50 dark:bg-teal-950/50', edge: 'border-l-teal-500' };
}

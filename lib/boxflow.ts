// PUR-09: a purchase is entered as a box. The next box number for a company is one more than its highest plain number.
export function nextBoxNo(boxNos: (string | null)[]): string {
  const nums = boxNos.map((b) => (b && /^\s*\d+\s*$/.test(b) ? Number(b) : 0));
  return String(Math.max(0, ...nums) + 1);
}

/** SHP-10: a box name can be used once a month, across all companies. The next number for each month that has boxes
 *  (a month with none starts at 1), and the names already used, keyed by month (YYYY-MM-01). */
export function boxNosByMonth(boxes: { period_month: string; box_no: string | null }[]): Record<string, string> {
  const by = new Map<string, (string | null)[]>();
  for (const b of boxes) by.set(b.period_month, [...(by.get(b.period_month) ?? []), b.box_no]);
  return Object.fromEntries([...by].map(([m, nos]) => [m, nextBoxNo(nos)]));
}

/** SHP-10 AC1: the same name in the same month is refused (capitals and spaces don't make it different). */
export function boxNameTaken(name: string, month: string, boxes: { period_month: string; box_no: string | null }[]): boolean {
  const n = name.trim().toLowerCase();
  return !!n && boxes.some((b) => b.period_month === month && (b.box_no ?? '').trim().toLowerCase() === n);
}

export type BoxCostLine = { product_name: string; invoice_no: string | null; currency: string; units: number; unit_price: number; courier_per_unit: number; paid: number };
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * SHP-13: what a box cost, product by product: units × product cost per unit, units × courier per unit, the line total,
 * what has been paid and what is left. One group per currency (₹ and £ never added together), each with its total.
 * Same sums as payable_portions_core in the database, so it agrees with Total / Paid / Left to pay at the top of the box.
 */
export function boxBreakdown(rows: BoxCostLine[]) {
  const groups = new Map<string, { currency: string; lines: (BoxCostLine & { goods: number; courier: number; value: number; left: number })[];
    total: { units: number; goods: number; courier: number; value: number; paid: number; left: number } }>();
  for (const x of rows) {
    const units = Number(x.units), unit = Number(x.unit_price ?? 0), cpu = Number(x.courier_per_unit ?? 0), paid = Number(x.paid ?? 0);
    const goods = r2(units * unit), courier = r2(units * cpu), value = r2(units * (unit + cpu)), left = r2(value - paid);
    const g = groups.get(x.currency) ?? { currency: x.currency, lines: [], total: { units: 0, goods: 0, courier: 0, value: 0, paid: 0, left: 0 } };
    g.lines.push({ ...x, units, unit_price: unit, courier_per_unit: cpu, paid, goods, courier, value, left });
    const t = g.total;
    t.units += units; t.goods = r2(t.goods + goods); t.courier = r2(t.courier + courier); t.value = r2(t.value + value); t.paid = r2(t.paid + paid); t.left = r2(t.left + left);
    groups.set(x.currency, g);
  }
  return [...groups.values()];
}

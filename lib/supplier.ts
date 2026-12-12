// SUP-01..SUP-04: supplier checks. The courier is billed per box (up to 23 kg); the supplier spreads each box's bill over
// its products as "courier per unit". Spreading can't change what a box costs per kg, so courier per kg per box is the
// figure to watch; per product, a courier that goes up and stays up is what spreading does not explain.

export type Cur = 'INR' | 'GBP';
export const curSign = (c: string) => (c === 'GBP' ? '£' : '₹');
// PAY-09: with no dp given, paise/pence are shown whenever there are any (never rounded off)
export const fmtCur = (n: number | null | undefined, c: string, dp?: number) => {
  if (n == null) return '—';
  const d = dp ?? (Math.round(Math.abs(n) * 100) % 100 !== 0 ? 2 : 0);
  return `${n < 0 ? '−' : ''}${curSign(c)}${Math.abs(n).toLocaleString(c === 'GBP' ? 'en-GB' : 'en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};

/** SUP-01 AC1: a box's weight: above 0 and at most 100 kg. PUR-14: optional where a box is made (blank → no weight; the
 *  supplier checks then use the assumed weight). */
export function validateWeight(raw: string | null | undefined): { kg: number } | { error: string };
export function validateWeight(raw: string | null | undefined, o: { optional: true }): { kg: number | null } | { error: string };
export function validateWeight(raw: string | null | undefined, o?: { optional?: boolean }): { kg: number | null } | { error: string } {
  const s = String(raw ?? '').trim();
  if (!s) return o?.optional ? { kg: null } : { error: 'Enter the box weight (kg), from the courier\'s waybill.' };
  const kg = Number(s);
  if (!Number.isFinite(kg) || kg <= 0 || kg > 100) return { error: 'The box weight must be a number of kg, above 0 and at most 100.' };
  return { kg: Math.round(kg * 100) / 100 };
}

export interface MonthRow {
  vendor_id: number; vendor_name: string; product_id: number; product_name: string; cae_code?: string | null; currency: string;
  month: string; units: number; price: number | null; courier: number; goods: number; courier_total: number; reasons?: string | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** SUP-02 AC1/AC2: per supplier and product (and currency): courier per unit by month, its first, lowest and latest figures,
 *  how often it went up and down, the extra paid against its first month (units × increase, later months only), the same
 *  for the price; products whose courier went up and stayed up come first, then the most extra paid. */
export function courierRatchet(rows: MonthRow[]) {
  const groups = new Map<string, MonthRow[]>();
  for (const r of rows) {
    const k = `${r.vendor_id}|${r.product_id}|${r.currency}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  const out = [...groups.values()].map((g) => {
    const ms = [...g].sort((a, b) => a.month.localeCompare(b.month));
    const first = ms[0], latest = ms[ms.length - 1];
    let ups = 0, downs = 0, extra = 0, extraPrice = 0, priceUps = 0, priceDowns = 0;
    ms.forEach((m, i) => {
      if (i === 0) return;
      const prev = ms[i - 1];
      if (Number(m.courier) > Number(prev.courier)) ups++; else if (Number(m.courier) < Number(prev.courier)) downs++;
      if (m.price != null && prev.price != null) { if (Number(m.price) > Number(prev.price)) priceUps++; else if (Number(m.price) < Number(prev.price)) priceDowns++; }
      extra += (Number(m.courier) - Number(first.courier)) * Number(m.units);
      if (m.price != null && first.price != null) extraPrice += (Number(m.price) - Number(first.price)) * Number(m.units);
    });
    const lowest = Math.min(...ms.map((m) => Number(m.courier)));
    return {
      key: `${first.vendor_id}|${first.product_id}|${first.currency}`,
      vendor_id: first.vendor_id, vendor_name: first.vendor_name, product_id: first.product_id, product_name: first.product_name,
      cae_code: first.cae_code ?? null, currency: first.currency, months: ms.length,
      first_courier: Number(first.courier), lowest_courier: lowest, latest_courier: Number(latest.courier),
      first_price: first.price == null ? null : Number(first.price), latest_price: latest.price == null ? null : Number(latest.price),
      ups, downs, price_ups: priceUps, price_downs: priceDowns,
      stayed_up: ms.length > 1 && Number(latest.courier) > Number(first.courier),
      extra_courier: r2(extra), extra_price: r2(extraPrice),
      units: ms.reduce((t, m) => t + Number(m.units), 0),
      reasons: [...new Set(ms.flatMap((m) => (m.reasons ? m.reasons.split(' · ') : [])))],
      history: ms,
    };
  });
  return out.sort((a, b) => Number(b.stayed_up) - Number(a.stayed_up) || b.extra_courier - a.extra_courier || a.product_name.localeCompare(b.product_name));
}

/** SUP-02: the totals at the top, per currency: goods, courier, courier as % of goods, extra courier and price, ups and downs. */
export function ratchetSummary(rows: MonthRow[]) {
  const products = courierRatchet(rows);
  const byCur = new Map<string, { currency: string; goods: number; courier: number; courier_pct: number | null; extra_courier: number; extra_price: number;
    ups: number; downs: number; price_ups: number; price_downs: number; stayed_up: number; products: number }>();
  for (const r of rows) {
    const t = byCur.get(r.currency) ?? byCur.set(r.currency, { currency: r.currency, goods: 0, courier: 0, courier_pct: null, extra_courier: 0, extra_price: 0,
      ups: 0, downs: 0, price_ups: 0, price_downs: 0, stayed_up: 0, products: 0 }).get(r.currency)!;
    t.goods += Number(r.goods); t.courier += Number(r.courier_total);
  }
  for (const p of products) {
    const t = byCur.get(p.currency)!;
    t.extra_courier += p.extra_courier; t.extra_price += p.extra_price; t.ups += p.ups; t.downs += p.downs;
    t.price_ups += p.price_ups; t.price_downs += p.price_downs; t.stayed_up += Number(p.stayed_up); t.products++;
  }
  return [...byCur.values()].map((t) => ({ ...t, goods: r2(t.goods), courier: r2(t.courier), extra_courier: r2(t.extra_courier), extra_price: r2(t.extra_price),
    courier_pct: t.goods > 0 ? Math.round((t.courier / t.goods) * 1000) / 10 : null }));
}

export interface BoxRow { shipment_id: number; vendor_id: number; vendor_name: string; currency: string; month: string; courier: number; courier_per_kg: number | null }

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return r2(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};

/** SUP-01: the chart: each supplier's median courier per kg per month (boxes with courier only), and how many boxes. */
export function perKgByMonth(boxes: BoxRow[], months: string[]) {
  const series = new Map<string, { key: string; vendor_name: string; currency: string; points: { month: string; per_kg: number | null; boxes: number }[] }>();
  for (const b of boxes) {
    if (!(Number(b.courier) > 0) || b.courier_per_kg == null) continue;
    const k = `${b.vendor_id}|${b.currency}`;
    if (!series.has(k)) series.set(k, { key: k, vendor_name: b.vendor_name, currency: b.currency, points: [] });
  }
  return [...series.values()].map((s) => ({
    ...s,
    points: months.map((m) => {
      const xs = boxes.filter((b) => `${b.vendor_id}|${b.currency}` === s.key && b.month.slice(0, 10) === m && Number(b.courier) > 0 && b.courier_per_kg != null)
        .map((b) => Number(b.courier_per_kg));
      return { month: m, per_kg: median(xs), boxes: xs.length };
    }),
  })).filter((s) => s.points.some((p) => p.boxes > 0));
}

/** SUP-04: the purchase form's check, before saving: a courier or price above this supplier's last line for the product needs a reason
 *  (the database checks the same, for invoices from the start date). */
export function increaseNotice(line: { courier: number; price: number | null },
  last: { courier_per_unit: number; unit_price: number | null; currency: string; invoice_no?: string | null; period_month?: string } | null, currency: string): string | null {
  if (!last || last.currency !== currency) return null;
  const sign = curSign(currency);
  if (line.courier > Number(last.courier_per_unit)) return `Courier is up from ${sign}${Number(last.courier_per_unit)} to ${sign}${line.courier}`;
  if (line.price != null && last.unit_price != null && line.price > Number(last.unit_price)) return `Price is up from ${sign}${Number(last.unit_price)} to ${sign}${line.price}`;
  return null;
}

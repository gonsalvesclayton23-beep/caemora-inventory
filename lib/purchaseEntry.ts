// PUR-13..17: rules for entering a purchase (a box).
import { CURRENCY_LABEL, type CostCurrency } from './productCost';
import { money } from './format';

/** PUR-13: where an FBM box goes (home). One address for now. */
export const FBM_ADDRESSES = ['Home – Collingtree, Northampton'] as const;

/** PUR-13 AC1: FBA = an Amazon warehouse, which needs the Amazon shipment ID; FBM = home. */
export function boxDestination(i: { destination: string; amazonShipmentId: string }):
  { destination: 'amazon' | 'home'; channel: 'FBA' | 'FBM'; amazonShipmentId: string | null } | { error: string } {
  if (i.destination === 'FBA') {
    const id = i.amazonShipmentId.trim().toUpperCase();
    if (!id) return { error: 'An FBA box goes to an Amazon warehouse: enter its Amazon shipment ID (FBA…).' };
    return { destination: 'amazon', channel: 'FBA', amazonShipmentId: id };
  }
  if (i.destination === 'FBM') return { destination: 'home', channel: 'FBM', amazonShipmentId: null };
  return { error: 'Choose the destination: FBA (Amazon warehouse) or FBM (home).' };
}

const label = (c: string) => CURRENCY_LABEL[c as CostCurrency] ?? c;

/** PUR-16 AC2: a line's price and courier per unit are the product's agreed figures in the Products catalogue, in the purchase's currency. */
export function catalogueCost(p: { agreed_unit_price: number | string | null; agreed_price_currency: string | null; agreed_courier_per_unit: number | string | null; agreed_courier_currency: string | null },
  currency: string): { unitPrice: number; courierPerUnit: number } | { error: string } {
  if (p.agreed_unit_price == null || p.agreed_courier_per_unit == null) return { error: 'No agreed cost in the Products catalogue: add it there first.' };
  const off = [p.agreed_price_currency, p.agreed_courier_currency].find((c) => c !== currency);
  if (off) return { error: `Its agreed cost is in ${label(off)} but this purchase is in ${label(currency)}: change the purchase currency, or its cost in the Products catalogue.` };
  return { unitPrice: Number(p.agreed_unit_price), courierPerUnit: Number(p.agreed_courier_per_unit) };
}

type Agreed = Parameters<typeof catalogueCost>[0];

/** PUR-22 AC2: null when the price and courier per unit are the catalogue's agreed figures; otherwise what to tell the person. */
export function offCatalogue(p: Agreed, currency: string, price: number | null, courier: number | null): string | null {
  const head = 'Not as agreed in the Products catalogue';
  if (p.agreed_unit_price == null || p.agreed_courier_per_unit == null) return `${head} (it has no agreed cost)`;
  const off = [p.agreed_price_currency, p.agreed_courier_currency].find((c) => c !== currency);
  if (off) return `${head} (its agreed cost is in ${label(off)})`;
  const c = catalogueCost(p, currency) as { unitPrice: number; courierPerUnit: number };
  const same = (a: number | null, b: number) => a != null && Math.abs(a - b) < 0.005;
  if (same(price, c.unitPrice) && same(courier ?? 0, c.courierPerUnit)) return null;
  return `${head} (${money(c.unitPrice, currency as 'INR', 2)} + ${money(c.courierPerUnit, currency as 'INR', 2)} courier per unit)`;
}

/** PUR-24: everything that stops a purchase being saved, all at once (the browser and the server ask the same). */
export function purchaseProblems(i: {
  invoiceDate: string; newBox: boolean; destination: string; amazonShipmentId: string;
  lines: { name: string; qty: number | null; price: number | null; courier: number | null; off: string | null; reason: string; increase: string | null; increaseReason: string }[];
}): string[] {
  const out: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.invoiceDate ?? '')) out.push('Enter the invoice date.');
  if (!i.lines.length) out.push('Add at least one product.');
  for (const l of i.lines) {
    if (!(l.qty != null && l.qty > 0 && Number.isInteger(l.qty))) out.push(`${l.name}: enter the quantity.`);
    if (!(l.price != null && l.price > 0)) out.push(`${l.name}: enter the price per unit.`);
    if (l.courier != null && (Number.isNaN(l.courier) || l.courier < 0)) out.push(`${l.name}: the courier per unit can't be below 0.`);
    if (l.off && !l.reason.trim()) out.push(`${l.name}: the price or courier is not as agreed in the Products catalogue: give a reason.`);
    if (l.increase && !l.increaseReason.trim()) out.push(`${l.name}: give a reason for the increase (${l.increase}).`);
  }
  if (i.newBox) {
    const d = boxDestination({ destination: i.destination, amazonShipmentId: i.amazonShipmentId ?? '' });
    if ('error' in d) out.push(d.error);
  }
  return out;
}

/** PUR-12 / PUR-17: a product's codes for the company, and which are missing (to highlight). */
export function listingCodes(l: { fnsku: string | null; asin: string | null; sku?: string | null } | null | undefined) {
  const fnsku = l?.fnsku ?? null, asin = l?.asin ?? null, sku = l?.sku ?? null;
  const missing = [!fnsku && 'FNSKU', !asin && 'ASIN', !sku && 'SKU'].filter((x): x is string => !!x);
  return { fnsku, asin, sku, missing };
}

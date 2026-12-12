// PUR-13..17: rules for entering a purchase (a box).
import { CURRENCY_LABEL, type CostCurrency } from './productCost';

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

/** PUR-12 / PUR-17: a product's codes for the company, and which are missing (to highlight). */
export function listingCodes(l: { fnsku: string | null; asin: string | null; sku?: string | null } | null | undefined) {
  const fnsku = l?.fnsku ?? null, asin = l?.asin ?? null, sku = l?.sku ?? null;
  const missing = [!fnsku && 'FNSKU', !asin && 'ASIN', !sku && 'SKU'].filter((x): x is string => !!x);
  return { fnsku, asin, sku, missing };
}

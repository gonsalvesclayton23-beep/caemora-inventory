// PRD-16: every product carries its agreed product cost and courier per unit (with currency), entered when it is created.
export const COST_CURRENCIES = ['INR', 'GBP', 'USD', 'CNY'] as const;
export type CostCurrency = (typeof COST_CURRENCIES)[number];
export const CURRENCY_LABEL: Record<CostCurrency, string> = { INR: '₹ INR', GBP: '£ GBP', USD: '$ USD', CNY: '¥ CNY' };

// PRD-17: other platforms' SKUs (Amazon's SKU stays on the Amazon listing)
export const SKU_PLATFORMS = ['eBay', 'Etsy', 'Shopify', 'OnBuy', 'TikTok Shop', 'Other'] as const;

export interface UnitCostsInput { productCost?: string | number | null; productCurrency?: string | null; courierCost?: string | number | null; courierCurrency?: string | null }
export interface UnitCosts { agreed_unit_price: number; agreed_price_currency: CostCurrency; agreed_courier_per_unit: number; agreed_courier_currency: CostCurrency; agreed_courier_from: null }

const num = (v: string | number | null | undefined) => {
  const s = String(v ?? '').replace(/[₹£$,\s]/g, '');
  return s === '' ? null : Number(s);
};
const cur = (c: string | null | undefined): CostCurrency | null => (COST_CURRENCIES as readonly string[]).includes(String(c ?? '').toUpperCase()) ? (String(c).toUpperCase() as CostCurrency) : null;

/** PRD-16 AC2: both figures are required (0 is allowed for courier, e.g. a UK supplier who delivers free). */
export function parseUnitCosts(i: UnitCostsInput): { costs: UnitCosts } | { error: string } {
  const price = num(i.productCost), courier = num(i.courierCost);
  const pc = cur(i.productCurrency ?? 'INR'), cc = cur(i.courierCurrency ?? i.productCurrency ?? 'INR');
  if (price == null) return { error: 'Enter the product cost per unit.' };
  if (!Number.isFinite(price) || price <= 0) return { error: 'The product cost per unit must be a number above 0.' };
  if (courier == null) return { error: 'Enter the courier cost per unit (0 if there is none).' };
  if (!Number.isFinite(courier) || courier < 0) return { error: 'The courier cost per unit must be a number, 0 or more.' };
  if (!pc || !cc) return { error: 'Choose the currency.' };
  return { costs: { agreed_unit_price: price, agreed_price_currency: pc, agreed_courier_per_unit: courier, agreed_courier_currency: cc, agreed_courier_from: null } };
}

/** PRD-17: keep the SKUs typed in (one per platform), trimmed. */
export function cleanSkus(skus: { platform: string; sku: string }[] | undefined): { platform: string; sku: string }[] {
  const seen = new Set<string>(), out: { platform: string; sku: string }[] = [];
  for (const s of skus ?? []) {
    const platform = s.platform.trim(), sku = s.sku.trim();
    if (!platform || !sku || seen.has(platform.toLowerCase())) continue;
    seen.add(platform.toLowerCase()); out.push({ platform, sku });
  }
  return out;
}

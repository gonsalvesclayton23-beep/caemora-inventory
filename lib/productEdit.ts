// PRD-19: editing a catalogue product's details and listings on its own page.
export const LISTING_CHANNELS = ['FBA', 'FBM', 'EBAY', 'ONBUY', 'SHOPIFY', 'OTHER'] as const;

const t = (v: unknown) => String(v ?? '').trim();

/** Name (required), parent and notes. */
export function parseDetails(i: { name?: unknown; parent?: unknown; notes?: unknown }):
  { row: { name: string; parent_name: string | null; notes: string | null } } | { error: string } {
  const name = t(i.name).replace(/\s+/g, ' ');
  if (!name) return { error: 'Enter a product name.' };
  return { row: { name, parent_name: t(i.parent) || null, notes: t(i.notes) || null } };
}

/** One listing: company and channel, and at least one of FNSKU, ASIN or SKU. An ASIN is 10 letters and numbers (PRD-07 AC4). */
export function parseListing(i: { company?: unknown; channel?: unknown; fnsku?: unknown; asin?: unknown; sku?: unknown }):
  { row: { company_code: string; channel: string; fnsku: string | null; asin: string | null; sku: string | null } } | { error: string } {
  const company_code = t(i.company).toUpperCase(), channel = t(i.channel).toUpperCase();
  const fnsku = t(i.fnsku).toUpperCase() || null, asin = t(i.asin).toUpperCase() || null, sku = t(i.sku) || null;
  if (!company_code) return { error: 'Choose the company.' };
  if (!(LISTING_CHANNELS as readonly string[]).includes(channel)) return { error: 'Choose the channel.' };
  if (asin && !/^[A-Z0-9]{10}$/.test(asin)) return { error: 'An ASIN is 10 letters and numbers, e.g. B0DFZJVQJN' };
  if (!fnsku && !asin && !sku) return { error: 'Enter an FNSKU, ASIN or SKU.' };
  return { row: { company_code, channel, fnsku, asin, sku } };
}

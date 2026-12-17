'use server';
import { createClient } from '@/lib/supabase/server';
import { friendlyError } from '@/lib/data';
import { listParents, parentMatches, rankHits, rankParents, type CatalogueHit } from '@/lib/catalogue';
import { cleanSkus, parseUnitCosts } from '@/lib/productCost';
import { revalidatePath } from 'next/cache';
import { checkProductDuplicate } from '../purchases/actions';
import { packFromLabel, parseVariantList, variantProductName, variantStartCosts } from '@/lib/variants';
import type { ProductCategory } from '@/lib/categories';

/** PRD-10 / PRD-15: search the catalogue by name, parent, CAE ID, FNSKU or ASIN, from the first letter typed
 *  (names starting with what was typed first, then parents starting with it, then the rest). */
export async function searchCatalogue(q: string): Promise<CatalogueHit[]> {
  const term = q.trim();
  if (!term) return [];
  const safe = term.replace(/[%,()"\\]/g, ' ');
  const supabase = await createClient();
  const [byName, byCode] = await Promise.all([
    supabase.from('products').select('id, name, parent_name, cae_code, listings(fnsku, asin)').eq('active', true)
      .or(`name.ilike.%${safe}%,parent_name.ilike.%${safe}%,cae_code.ilike.%${safe}%`).order('cae_code').limit(80),
    supabase.from('listings').select('product_id').or(`fnsku.ilike.${safe}%,asin.ilike.${safe}%`).limit(20),
  ]);
  const have = new Set((byName.data ?? []).map((p: any) => p.id));
  const more = (byCode.data ?? []).map((l: any) => l.product_id).filter((id: number) => !have.has(id));
  const extra = more.length ? (await supabase.from('products').select('id, name, parent_name, cae_code, listings(fnsku, asin)').eq('active', true).in('id', more)).data ?? [] : [];
  return rankHits([...extra, ...((byName.data ?? []) as any[])], term).slice(0, 12)
    .map((p: any) => ({ id: p.id, name: p.name, parent_name: p.parent_name ?? null, cae_code: p.cae_code, fnsku: p.listings?.[0]?.fnsku ?? null, asin: p.listings?.[0]?.asin ?? null }));
}

/** PRD-18: the parents already in the catalogue that match what was typed (starting with it first), with how many products each has. */
export async function searchParents(q: string): Promise<{ parent: string; products: number }[]> {
  const term = q.trim();
  if (!term) return [];
  const safe = term.replace(/[%,()"\\]/g, ' ');
  const supabase = await createClient();
  const { data } = await supabase.from('products').select('parent_name').eq('active', true).not('parent_name', 'is', null)
    .ilike('parent_name', `%${safe}%`).limit(1000);
  return rankParents((data ?? []).map((r: any) => r.parent_name as string), term);
}

/** PRD-21 AC1: every parent in the catalogue, A–Z, with its number of products (for the Parent list). */
export async function allParents(): Promise<{ parent: string; products: number }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('products').select('parent_name').eq('active', true).not('parent_name', 'is', null).limit(10000);
  return listParents((data ?? []).map((r: any) => r.parent_name as string));
}

/** PRD-21 AC3: a parent as it will be saved: one that matches an existing parent (capitals, spaces, punctuation, plural) takes its spelling. */
export async function canonicalParent(raw: string | null | undefined): Promise<string | null> {
  const typed = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!typed) return null;
  return parentMatches(await allParents(), typed).exact?.parent ?? typed;
}

/** The next CAE ID, for the notice (a preview: the ID is given when the product is saved). */
export async function nextCaeCode(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.rpc('next_cae_code');
  return String(data ?? 'the next CAE ID');
}

/** PRD-10 AC4 / PRD-16 / PRD-17: create a catalogue product (after the notice). It gets its CAE ID in the database; duplicates are
 *  refused; its product cost and courier per unit are required; other platforms' SKUs are optional. */
export interface NewProductInput {
  name: string; parent?: string; fnsku?: string; asin?: string; sku?: string; company?: string;
  productCost?: string; productCurrency?: string; courierCost?: string; courierCurrency?: string;
  skus?: { platform: string; sku: string }[];
  categoryId?: string; barcode?: string; variants?: string;   // PRD-23 / PRD-24
}

/** PRD-23: the categories, in list order (switched-off ones included, marked). */
export async function productCategories(): Promise<ProductCategory[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('product_categories').select('id, label, active, sort_order').order('sort_order').order('label');
  return (data ?? []) as ProductCategory[];
}
export async function createCatalogueProduct(input: NewProductInput): Promise<{ product?: CatalogueHit; error?: string }> {
  const name = input.name.trim();
  if (!name) return { error: 'Enter a product name.' };
  const categoryId = Number(input.categoryId);   // PRD-23 AC2: every product has a category
  if (!Number.isInteger(categoryId) || categoryId <= 0) return { error: 'Choose a category.' };
  const parsed = parseUnitCosts(input);
  if ('error' in parsed) return { error: parsed.error };
  const variants = parseVariantList(input.variants ?? '');   // PRD-24 AC1: variants added with it, lettered A, B … in the order typed
  if ('error' in variants) return { error: variants.error };
  const dup = await checkProductDuplicate({ name, fnsku: input.fnsku, asin: input.asin });
  if (dup.message) return { error: dup.message };
  const supabase = await createClient();
  const { data: p, error } = await supabase.from('products').insert({ name, parent_name: await canonicalParent(input.parent), ...parsed.costs,
    product_category_id: categoryId, barcode: input.barcode?.trim() || null })
    .select('id, name, parent_name, cae_code, category, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency').single();
  if (error) return { error: friendlyError(error) ?? 'Could not create the product.' };
  const fnsku = input.fnsku?.trim().toUpperCase() || null, asin = input.asin?.trim().toUpperCase() || null, sku = input.sku?.trim() || null;
  if (input.company && (fnsku || asin || sku)) {
    const { error: e2 } = await supabase.from('listings').insert({ product_id: p.id, company_code: input.company, channel: 'FBA', fnsku, asin, sku });
    if (e2) return { error: friendlyError(e2) ?? 'Created, but its FNSKU/ASIN could not be saved.' };
  }
  const skus = cleanSkus(input.skus);
  if (skus.length) {
    const { error: e3 } = await supabase.from('product_skus').insert(skus.map((x) => ({ product_id: p.id, ...x })));
    if (e3) return { error: friendlyError(e3) ?? 'Created, but its other SKUs could not be saved.' };
  }
  for (const label of variants.labels) {   // one at a time, so the letters follow the order typed
    const { error: e4 } = await supabase.from('products').insert({ name: variantProductName(p.name, label), parent_name: p.parent_name,
      category: p.category, variant_of: p.id, variant_label: label, pack_size: packFromLabel(label), ...variantStartCosts(p, label) });
    if (e4) return { error: friendlyError(e4) ?? `Created, but its variant "${label}" could not be added.` };
  }
  revalidatePath('/products');
  revalidatePath('/margins');   // MRG-29: it shows on Product margins straight away
  return { product: { id: p.id, name: p.name, parent_name: p.parent_name, cae_code: p.cae_code, fnsku, asin } };
}

/** PRD-16 AC3 / PRD-29: the super admin changes a product's cost and courier per unit at once; anyone else on the team asks,
 *  with a reason, and it waits for the super admin (PRD-12). */
export async function changeUnitCosts(_: unknown, f: FormData): Promise<{ ok?: boolean; status?: string; error?: string } | null> {
  const parsed = parseUnitCosts({ productCost: String(f.get('price') ?? ''), productCurrency: String(f.get('price_currency') ?? ''),
    courierCost: String(f.get('courier') ?? ''), courierCurrency: String(f.get('courier_currency') ?? '') });
  if ('error' in parsed) return { error: parsed.error };
  const id = Number(f.get('id'));
  const c = parsed.costs;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('change_unit_costs', { p_id: id, p: {
    price: c.agreed_unit_price, price_currency: c.agreed_price_currency, courier: c.agreed_courier_per_unit, courier_currency: c.agreed_courier_currency,
    reason: String(f.get('reason') ?? '').trim() } });
  if (error) return { error: friendlyError(error) ?? 'Could not save.' };
  revalidatePath(`/products/${id}`);
  revalidatePath('/products');
  if (data === 'held') return { ok: true, status: 'Sent to the super admin for approval' };
  if (data === 'unchanged') return { ok: true, status: 'No change' };
  await supabase.rpc('refresh_all_flags');
  return { ok: true, status: 'Saved' };
}

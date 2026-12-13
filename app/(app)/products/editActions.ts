'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError } from '@/lib/data';
import { parseDetails, parseListing } from '@/lib/productEdit';
import { canonicalParent } from './actions';
import { packFromLabel, parseVariantLabel, variantProductName, variantStartCosts } from '@/lib/variants';

/** PRD-19: the product page's edits. Who may do what is the database's rules (staff edit; admins remove or change another SKU);
 *  duplicate names, FNSKUs and ASINs are refused there too. */
export type EditState = { ok?: boolean; error?: string } | null;

const NO_ROW = 'You do not have permission to do that.';
const done = (productId: number): EditState => {
  revalidatePath(`/products/${productId}`);
  revalidatePath('/products');
  revalidatePath('/margins');
  return { ok: true };
};

export async function updateProductDetails(_: EditState, f: FormData): Promise<EditState> {
  const id = Number(f.get('product_id'));
  const parsed = parseDetails({ name: f.get('name'), parent: f.get('parent'), notes: f.get('notes') });
  if ('error' in parsed) return { error: parsed.error };
  parsed.row.parent_name = await canonicalParent(parsed.row.parent_name);   // PRD-21: an existing parent keeps one spelling
  // PRD-23: the category (a variant's is its parent's, set by the database); PRD-24 AC5: each product's own barcode
  const extra: { product_category_id?: number; barcode?: string | null } = {};
  if (f.has('category')) { const c = Number(f.get('category')); if (!c) return { error: 'Choose a category.' }; extra.product_category_id = c; }
  if (f.has('barcode')) extra.barcode = String(f.get('barcode') ?? '').trim() || null;
  const supabase = await createClient();
  const { data, error } = await supabase.from('products').update({ ...parsed.row, ...extra }).eq('id', id).select('id');
  if (error) return { error: friendlyError(error) ?? 'Could not save.' };
  if (!data?.length) return { error: NO_ROW };
  return done(id);
}

export async function saveListing(_: EditState, f: FormData): Promise<EditState> {
  const productId = Number(f.get('product_id')), id = Number(f.get('id') || 0);
  const parsed = parseListing({ company: f.get('company'), channel: f.get('channel'), fnsku: f.get('fnsku'), asin: f.get('asin'), sku: f.get('sku') });
  if ('error' in parsed) return { error: parsed.error };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from('listings').update(parsed.row).eq('id', id).eq('product_id', productId).select('id')
    : await supabase.from('listings').insert({ product_id: productId, ...parsed.row }).select('id');
  if (error) return { error: friendlyError(error) ?? 'Could not save the listing.' };
  if (!data?.length) return { error: NO_ROW };
  return done(productId);
}

export async function deleteListing(_: EditState, f: FormData): Promise<EditState> {
  const productId = Number(f.get('product_id')), id = Number(f.get('id'));
  const supabase = await createClient();
  const { data, error } = await supabase.from('listings').delete().eq('id', id).eq('product_id', productId).select('id');
  if (error) return { error: /foreign key/i.test(error.message ?? '') ? 'This listing is used by purchases or boxes, so it cannot be removed.' : friendlyError(error) ?? 'Could not remove it.' };
  if (!data?.length) return { error: 'Only an admin can remove a listing.' };
  return done(productId);
}

export async function saveProductSku(_: EditState, f: FormData): Promise<EditState> {
  const productId = Number(f.get('product_id')), id = Number(f.get('id') || 0);
  const platform = String(f.get('platform') ?? '').trim(), sku = String(f.get('sku') ?? '').trim();
  if (!platform) return { error: 'Choose the platform.' };
  if (!sku) return { error: 'Enter the SKU.' };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from('product_skus').update({ platform, sku }).eq('id', id).eq('product_id', productId).select('id')
    : await supabase.from('product_skus').insert({ product_id: productId, platform, sku }).select('id');
  if (error) return { error: error.code === '23505' ? `This product already has a ${platform} SKU.` : friendlyError(error) ?? 'Could not save the SKU.' };
  if (!data?.length) return { error: 'Only an admin can change a saved SKU.' };
  return done(productId);
}

export async function deleteProductSku(_: EditState, f: FormData): Promise<EditState> {
  const productId = Number(f.get('product_id')), id = Number(f.get('id'));
  const supabase = await createClient();
  const { data, error } = await supabase.from('product_skus').delete().eq('id', id).eq('product_id', productId).select('id');
  if (error) return { error: friendlyError(error) ?? 'Could not remove it.' };
  if (!data?.length) return { error: 'Only an admin can remove a SKU.' };
  return done(productId);
}

/** PRD-22: add a pack (Pack of N) of a single product: its own catalogue product, same parent, N × the cost and courier. */
export async function createVariant(_: EditState, f: FormData): Promise<EditState> {
  // PRD-24 (replaces PRD-22's "Pack of N"): a variant is named (Pack of 2, Blue, 500 ml …); the pack size is optional.
  // The database gives it its parent's CAE ID with the next letter, and its parent's category and parent name.
  const productId = Number(f.get('product_id'));
  const parsed = parseVariantLabel(String(f.get('label') ?? ''));
  if ('error' in parsed) return { error: parsed.error };
  const label = parsed.label;
  const rawPack = String(f.get('pack_size') ?? '').trim();
  const pack = rawPack ? Number(rawPack) : packFromLabel(label);
  if (pack != null && (!Number.isInteger(pack) || pack < 1 || pack > 1000)) return { error: 'The number of single units is a whole number from 1 to 1000.' };
  const supabase = await createClient();
  const { data: base } = await supabase.from('products')
    .select('id, name, parent_name, category, variant_of, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency')
    .eq('id', productId).maybeSingle();
  if (!base) return { error: 'Product not found.' };
  if (base.variant_of != null) return { error: 'This is already a variant: add variants on its parent product.' };
  const { error } = await supabase.from('products').insert({
    name: variantProductName(base.name, label), parent_name: base.parent_name, category: base.category,
    variant_of: base.id, variant_label: label, pack_size: pack, barcode: String(f.get('barcode') ?? '').trim() || null,
    ...variantStartCosts(base, label, pack),
  });
  if (error) return { error: friendlyError(error) ?? 'Could not add the variant.' };
  return done(productId);
}

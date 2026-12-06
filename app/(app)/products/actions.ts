'use server';
import { createClient } from '@/lib/supabase/server';
import { friendlyError } from '@/lib/data';
import type { CatalogueHit } from '@/lib/catalogue';
import { checkProductDuplicate } from '../purchases/actions';

/** PRD-10: search the catalogue by name, CAE ID, FNSKU or ASIN (names starting with what was typed first). */
export async function searchCatalogue(q: string): Promise<CatalogueHit[]> {
  const term = q.trim();
  if (!term) return [];
  const safe = term.replace(/[%,()"\\]/g, ' ');
  const supabase = await createClient();
  const [byName, byCode] = await Promise.all([
    supabase.from('products').select('id, name, cae_code, listings(fnsku, asin)').eq('active', true).or(`name.ilike.%${safe}%,cae_code.ilike.${safe}%`).order('name').limit(60),
    supabase.from('listings').select('product_id').or(`fnsku.ilike.${safe}%,asin.ilike.${safe}%`).limit(20),
  ]);
  const have = new Set((byName.data ?? []).map((p: any) => p.id));
  const more = (byCode.data ?? []).map((l: any) => l.product_id).filter((id: number) => !have.has(id));
  const extra = more.length ? (await supabase.from('products').select('id, name, cae_code, listings(fnsku, asin)').in('id', more)).data ?? [] : [];
  const t = term.toLowerCase();
  return [...extra, ...((byName.data ?? []) as any[]).sort((a, b) => Number(!a.name.toLowerCase().startsWith(t)) - Number(!b.name.toLowerCase().startsWith(t)))]
    .slice(0, 12)
    .map((p: any) => ({ id: p.id, name: p.name, cae_code: p.cae_code, fnsku: p.listings?.[0]?.fnsku ?? null, asin: p.listings?.[0]?.asin ?? null }));
}

/** The next CAE ID, for the notice (a preview: the ID is given when the product is saved). */
export async function nextCaeCode(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.rpc('next_cae_code');
  return String(data ?? 'the next CAE ID');
}

/** PRD-10 AC4: create a catalogue product (after the notice). It gets its CAE ID in the database; duplicates are refused. */
export async function createCatalogueProduct(input: { name: string; parent?: string; fnsku?: string; asin?: string; sku?: string; company?: string }): Promise<{ product?: CatalogueHit; error?: string }> {
  const name = input.name.trim();
  if (!name) return { error: 'Enter a product name.' };
  const dup = await checkProductDuplicate({ name, fnsku: input.fnsku, asin: input.asin });
  if (dup.message) return { error: dup.message };
  const supabase = await createClient();
  const { data: p, error } = await supabase.from('products').insert({ name, parent_name: input.parent?.trim() || null }).select('id, name, cae_code').single();
  if (error) return { error: friendlyError(error) ?? 'Could not create the product.' };
  const fnsku = input.fnsku?.trim().toUpperCase() || null, asin = input.asin?.trim().toUpperCase() || null, sku = input.sku?.trim() || null;
  if (input.company && (fnsku || asin || sku)) {
    const { error: e2 } = await supabase.from('listings').insert({ product_id: p.id, company_code: input.company, channel: 'FBA', fnsku, asin, sku });
    if (e2) return { error: friendlyError(e2) ?? 'Created, but its FNSKU/ASIN could not be saved.' };
  }
  return { product: { id: p.id, name: p.name, cae_code: p.cae_code, fnsku, asin } };
}

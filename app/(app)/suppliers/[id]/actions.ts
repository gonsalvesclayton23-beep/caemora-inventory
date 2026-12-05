'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { DOC_TYPES } from '@/lib/suppliers';

/** SUP-13 AC3: save a document already uploaded to the private bucket (admins and the India team). */
export async function addSupplierDocument(input: { vendorId: number; docType: string; title: string; validUntil: string; notes: string; file: { path: string; name: string } }): Promise<Result> {
  if (!DOC_TYPES.some((d) => d.key === input.docType)) return { error: 'Choose the kind of document.' };
  const title = input.title.trim();
  if (!title) return { error: 'Give the document a name.' };
  if (input.validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(input.validUntil)) return { error: 'Enter the expiry as a date.' };
  const supabase = await createClient();
  const { error } = await supabase.from('supplier_documents').insert({
    vendor_id: input.vendorId, doc_type: input.docType, title, valid_until: input.validUntil || null,
    notes: input.notes.trim() || null, storage_path: input.file.path, file_name: input.file.name,
  });
  if (error) {
    await supabase.storage.from('invoices').remove([input.file.path]);   // don't leave an orphan file behind
    return { error: friendlyError(error) };
  }
  revalidatePath(`/suppliers/${input.vendorId}`);
  revalidatePath('/suppliers');
  return { ok: true, status: `${title} saved.` };
}

/** SUP-13 AC3: only an admin deletes a document (the database refuses anyone else); the file goes too. */
export async function deleteSupplierDocument(id: number): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('supplier_documents').delete().eq('id', id).select('vendor_id, storage_path');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only an admin can delete a document.' };
  await supabase.storage.from('invoices').remove([data[0].storage_path]);
  revalidatePath(`/suppliers/${data[0].vendor_id}`);
  revalidatePath('/suppliers');
  return { ok: true, status: 'Deleted.' };
}

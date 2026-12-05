import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** SUP-13 AC3: opens a supplier document through a short-lived signed link (the bucket is private). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: doc } = await supabase.from('supplier_documents').select('storage_path').eq('id', Number(id)).maybeSingle();
  if (!doc?.storage_path) return new NextResponse('Not found', { status: 404 });
  const { data, error } = await supabase.storage.from('invoices').createSignedUrl(doc.storage_path, 300);
  if (error || !data) return new NextResponse('Could not open the file.', { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}

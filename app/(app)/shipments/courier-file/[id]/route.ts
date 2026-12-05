import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** SUP-03: opens a courier invoice's file through a short-lived signed link (the bucket is private). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: inv } = await supabase.from('courier_invoices').select('storage_path').eq('id', Number(id)).maybeSingle();
  if (!inv?.storage_path) return new NextResponse('Not found', { status: 404 });
  const { data, error } = await supabase.storage.from('invoices').createSignedUrl(inv.storage_path, 300);
  if (error || !data) return new NextResponse('Could not open the file.', { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}

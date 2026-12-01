import { createClient } from '@/lib/supabase/server';
import { REORDER_EXPORT_COLUMNS, reorderAction } from '@/lib/inventory';

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** INV-05 AC4: the reorder list as a file to send to a supplier. */
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.from('v_reorder_list').select('*').order('name');
  if (error) return new Response(error.message, { status: 400 });
  const lines = (data ?? []).map((r: any) => {
    const x: Record<string, unknown> = { product: r.name, stock: r.stock, reorder_level: r.reorder_level, order_qty: r.reorder_qty, last_counted: r.counted_on,
      last_supplier: r.last_supplier, last_price: r.last_price == null ? '' : Number(r.last_price).toFixed(2), last_price_currency: r.last_price_currency,
      on_order_ref: r.on_order_ref, on_order_date: r.on_order_date, action: reorderAction(r).text };
    return REORDER_EXPORT_COLUMNS.map((c) => cell(x[c])).join(',');
  });
  const today = new Date().toISOString().slice(0, 10);
  return new Response('﻿' + [REORDER_EXPORT_COLUMNS.join(','), ...lines].join('\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="reorder-list-${today}.csv"` },
  });
}

import { createClient } from '@/lib/supabase/server';
import { LOSS_EXPORT_COLUMNS, LOSS_TYPES, platformName } from '@/lib/losses';

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** LOS-03 + LOS-07 AC2: the month's losses (same filters as the screen) as CSV, with every field: reason, source, ₹ and £
 *  values, reimbursements and units still open. */
export async function GET(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const supabase = await createClient();
  let q = supabase.from('v_losses').select('*').order('occurred_on').order('id').limit(20000);
  if (/^\d{4}-\d{2}-01$/.test(sp.month ?? '')) q = q.eq('month', sp.month);
  if (sp.company) q = q.eq('company_code', sp.company.toUpperCase());
  if (sp.reason) q = q.eq('reason', sp.reason);
  if (sp.platform) q = q.eq('platform', sp.platform);
  const { data, error } = await q;
  if (error) return new Response(error.message, { status: 400 });
  const lines = (data ?? []).map((l: any) => {
    const x: Record<string, unknown> = {
      date: l.occurred_on, month: String(l.month).slice(0, 7), type: LOSS_TYPES[l.type as keyof typeof LOSS_TYPES] ?? l.type, company: l.company_name,
      platform: l.platform ? platformName(l.platform) : '', product: l.product_name, qty: l.qty, unit_cost_gbp: Number(l.unit_cost_gbp).toFixed(2),
      goods_gbp: l.goods_gbp, refund_gbp: l.refund_gbp, recovered_gbp: l.recovered_gbp, net_loss_gbp: l.net_gbp,
      cae_code: l.cae_code, reason: l.reason_label, source: l.source, source_record: l.source_label ?? '', unit_cost_inr: l.unit_cost_inr ?? '',
      goods_inr: l.goods_inr ?? '', gross_gbp: l.gross_gbp, reimbursed_gbp: l.reimbursed_gbp, reimbursed_inr: l.reimbursed_inr, net_gbp: l.net_gbp,
      net_inr: l.net_inr ?? '', units_reimbursed: l.units_reimbursed, units_open: l.units_open, value_by_hand: l.value_by_hand ? 'yes' : 'no',
      imported: l.import_ref ? 'yes' : 'no',
      shipment: l.amazon_shipment_id ?? (l.box_no ? `Box ${l.box_no}` : ''), reference: l.reference, notes: l.notes,
      recorded_by: l.recorded_by_name, recorded_at: l.created_at,
    };
    return LOSS_EXPORT_COLUMNS.map((c) => cell(x[c])).join(',');
  });
  const name = ['losses', sp.month?.slice(0, 7)].filter(Boolean).join('-');
  return new Response('﻿' + [LOSS_EXPORT_COLUMNS.join(','), ...lines].join('\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}.csv"` },
  });
}

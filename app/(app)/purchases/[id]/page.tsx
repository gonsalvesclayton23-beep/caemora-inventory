import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { money, monthLabel, RULE_LABELS } from '@/lib/format';
import EditLineForm from './EditLineForm';
import { UploadButton } from '../../invoices/UploadButton';
import { invoiceFilesFor, invoiceKey } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export default async function LinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getProfile();
  const supabase = await createClient();
  const [{ data: line }, { companies, vendors, periods }, { data: flags }, { data: history }] = await Promise.all([
    supabase.from('v_purchase_lines').select('*').eq('id', Number(id)).maybeSingle(),
    referenceData(),
    supabase.from('flags').select('id, rule, severity, message, status').eq('entity_type', 'purchase_lines').eq('entity_id', Number(id)).neq('status', 'resolved'),
    supabase.from('audit_log').select('id, action, reason, changed_at, changed_by').eq('table_name', 'purchase_lines').eq('row_key', id).order('id', { ascending: false }).limit(20),
  ]);
  if (!line) notFound();
  // PUR-06 AC4: which boxes this line is in
  const [{ data: boxes }, { data: boxSummary }, { data: why }] = await Promise.all([
    supabase.from('shipment_items').select('qty, short_qty, defective_qty, shipments(id, box_no, amazon_shipment_id, tracking_no, status)').eq('purchase_line_id', Number(id)).order('id'),
    supabase.from('v_line_boxes').select('summary, box_count').eq('purchase_line_id', Number(id)).maybeSingle(),
    // SUP-04: the reason given for a higher courier or price (kept on the line)
    supabase.from('purchase_lines').select('increase_reason, catalogue_reason').eq('id', Number(id)).maybeSingle(),
  ]);
  (line as any).increase_reason = why?.increase_reason ?? null;
  (line as any).catalogue_reason = (why as any)?.catalogue_reason ?? null;   // PUR-22
  // INV-F1: the invoice file for this line, attached from here
  const fileList = line.invoice_no ? (await invoiceFilesFor([line])).get(invoiceKey(line) ?? '') ?? [] : [];
  const settled = periods.find((p) => p.month === line.period_month)?.status === 'settled';

  return (
    <div className="space-y-4">
      <Link href={`/purchases?month=${line.period_month}`} className="text-sm text-slate-500 hover:underline">← Purchases</Link>
      <header>
        {/* PUR-25 AC1: this is where a saved purchase is corrected */}
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Edit purchase line</p>
        <h1 className="text-xl font-semibold">{line.product_name}</h1>
        <p className="text-sm text-slate-500">
          {line.company_code} · {monthLabel(line.period_month)}{settled && ' · settled'} · {line.vendor_name}
          {line.fnsku && ` · ${line.fnsku}`}{line.import_ref && ` · imported from ${line.import_ref}`}
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card"><div className="text-xs text-slate-500">Line total</div><div className="font-semibold tabular-nums">{money(line.line_total, line.currency)}</div></div>
        <div className="card"><div className="text-xs text-slate-500">Landed / unit</div><div className="font-semibold tabular-nums">{money(line.landed_per_unit_inr, 'INR')} · {money(line.landed_per_unit_gbp, 'GBP')}</div>
          <div className="text-xs text-slate-500">at ₹{Number(line.inr_per_gbp).toFixed(2)} per £, {line.fx_basis === 'daily' ? `ECB daily rate of ${line.fx_rate_date}` : 'monthly Wise rate'}</div></div>
        <div className="card"><div className="text-xs text-slate-500">Per unit received</div><div className="font-semibold tabular-nums">{money(line.landed_per_received_unit, line.currency)}</div></div>
        <div className="card"><div className="text-xs text-slate-500">Boxes</div>
          <div className="text-sm">{boxSummary?.summary ?? 'Not in a box yet'}</div>
          {(boxes ?? []).map((b: any) => (
            <div key={b.shipments.id} className="text-xs">
              <Link className="underline" href={`/shipments/${b.shipments.id}`}>{b.shipments.amazon_shipment_id ?? (b.shipments.box_no ? `Box ${b.shipments.box_no}` : b.shipments.tracking_no ?? `#${b.shipments.id}`)}</Link>: {b.qty} units
            </div>
          ))}
        </div>
      </section>

      {/* INV-F1: the invoice file */}
      <section className="card flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-slate-500">Invoice</span>
        <span className="font-medium">{line.invoice_no ?? 'No invoice number yet'}</span>
        {fileList.map((f) => <a key={f.id} href={`/invoices/file/${f.id}`} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline dark:text-indigo-400">📎 {f.file_name}</a>)}
        {line.invoice_no && !fileList.length && <span className="text-amber-600">No invoice attached</span>}
        {line.invoice_no && me.role !== 'viewer' && line.vendor_id && (
          <UploadButton company={line.company_code} vendorId={line.vendor_id} invoiceNo={line.invoice_no} invoiceDate={line.invoice_date} label={fileList.length ? 'Attach another file' : 'Attach invoice'} />
        )}
      </section>

      {!!flags?.length && (
        <ul className="space-y-1">
          {flags.map((f) => <li key={f.id} className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">⚠ {RULE_LABELS[f.rule] ?? f.rule}: {f.message}</li>)}
        </ul>
      )}

      <EditLineForm line={line} companies={companies} vendors={vendors} settled={settled} admin={isAdmin(me)} canEdit={me.role !== 'viewer'}
        splitAcross={(boxSummary?.box_count ?? 0) > 1 ? boxSummary!.box_count : 0} />

      {isAdmin(me) && !!history?.length && (
        <section className="card">
          <h2 className="mb-2 font-medium">Change history</h2>
          <ul className="space-y-1 text-sm">
            {history.map((h) => <li key={h.id}>{new Date(h.changed_at).toLocaleString('en-GB')} · {h.action.toLowerCase()}{h.reason && ` · “${h.reason}”`}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

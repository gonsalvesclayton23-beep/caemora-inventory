import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel } from '@/lib/format';
import { againstExpected, reorderAction, reorderText, statusOf, stockText, type InventoryRow } from '@/lib/inventory';
import { UK_TZ } from '@/lib/tz';
import { CorrectCountForm, OrderedForm, OwnerForm, ReorderForm } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Stock history' };

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: UK_TZ });

/** One product: stock, reorder settings, On order, and the full history of counts, deliveries and corrections. */
export default async function ProductStock({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const me = await getProfile();
  const staff = me.role !== 'viewer';
  const supabase = await createClient();
  const [{ data: r }, { data: history }] = await Promise.all([
    supabase.from('v_inventory').select('*').eq('product_id', id).maybeSingle(),
    supabase.from('v_stock_history').select('*').eq('product_id', id).order('at', { ascending: false }).limit(500),
  ]);
  if (!r) notFound();
  // INV-08: the colleagues an admin can choose as product owner (the list itself is admin-only)
  const { data: people } = isAdmin(me) ? await supabase.from('colleagues').select('id, name, active').order('active', { ascending: false }).order('name') : { data: [] };
  const row = r as InventoryRow & Record<string, any>;
  const st = statusOf(row);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());

  return (
    <div className="space-y-4">
      <Link href="/inventory" className="text-sm text-slate-500 hover:underline">← Inventory</Link>
      <h1 className="text-2xl font-semibold">{row.cae_code && <span className="mr-2 tabular-nums text-base font-normal text-slate-500">{row.cae_code}</span>}{row.name}</h1>
      <div className="card grid gap-3 text-sm sm:grid-cols-4">
        <div><div className="text-slate-500">Stock at 2 Copperfield Crescent</div><div className="text-lg font-semibold">{stockText(row)}</div></div>
        <div><div className="text-slate-500">Status</div><div className={`text-lg font-semibold ${st.tone === 'red' ? 'text-red-600 dark:text-red-400' : ''}`}>{st.label}</div></div>
        <div><div className="text-slate-500">Reorder level</div><div className="text-lg font-semibold">{row.reorder_level ?? '—'}</div><div className="text-xs text-slate-500">{reorderText(row.reorder_qty)}</div></div>
        <div><div className="text-slate-500">Last bought</div><div>{row.last_supplier ?? '—'}{row.last_price != null && <> · {row.last_price_currency === 'GBP' ? '£' : '₹'}{Number(row.last_price).toFixed(2)}</>}</div></div>
        <div className="sm:col-span-4"><span className="text-slate-500">Product owner (contact for reorder): </span><span className="font-medium">{row.owner_name ?? 'Not set'}</span>
          {reorderAction(row).text && <span className={`ml-2 ${reorderAction(row).tone === 'red' ? 'text-red-600 dark:text-red-400' : 'text-amber-600'}`}>· {reorderAction(row).text}</span>}</div>
        {row.on_order_ref && <div className="sm:col-span-4 text-amber-700 dark:text-amber-400">On order: {row.on_order_ref}, {dateLabel(row.on_order_date)} by {row.on_order_by_name ?? '—'}</div>}
      </div>

      {isAdmin(me) && <div className="card space-y-3"><h2 className="font-medium">Reorder settings</h2><ReorderForm product={id} level={row.reorder_level} qty={row.reorder_qty} />
        <OwnerForm product={id} current={row.owner_id ?? null} people={(people ?? []).map((p: any) => ({ id: p.id, name: p.active ? p.name : `${p.name} (left)` }))} /></div>}
      {staff && st.key === 'reorder' && <div className="card"><h2 className="mb-2 font-medium">Ordered it?</h2><OrderedForm product={id} today={today} /></div>}

      <div className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">History</h2>
        <table className="table">
          <thead><tr><th>When</th><th>What</th><th className="num">Units</th><th>Who</th>{staff && <th></th>}</tr></thead>
          <tbody>
            {(history ?? []).map((h: any) => (
              <tr key={h.id}>
                <td className="whitespace-nowrap text-xs">{dateLabel(h.event_date)}<div className="text-slate-500">saved {when(h.at)}</div></td>
                <td>
                  {h.kind === 'count' && <>Counted {h.change}{h.expected_before != null && <span className="text-slate-500"> ({againstExpected(h.change, h.expected_before)})</span>}</>}
                  {h.kind === 'delivery' && <>+{h.change} received, <Link href={`/shipments/${h.shipment_id}`} className="underline">{h.box_label}</Link></>}
                  {h.kind === 'delivery_correction' && <>{h.change > 0 ? '+' : '−'}{Math.abs(h.change)} correction to received, <Link href={`/shipments/${h.shipment_id}`} className="underline">{h.box_label}</Link></>}
                  {h.kind === 'count_corrected' && <>Count corrected {h.old_qty} → {h.change}</>}
                  {h.kind === 'return' && <>+{h.change} returned, <Link href={`/returns/${h.return_id}`} className="underline">{h.return_label}</Link></>}
                </td>
                <td className="num">{h.kind === 'count' || h.kind === 'count_corrected' ? `= ${h.change}` : `${h.change > 0 ? '+' : ''}${h.change}`}</td>
                <td>{h.by_name ?? '—'}</td>
                {staff && <td>{h.kind === 'count' && <CorrectCountForm event={h.id} qty={h.change} />}</td>}
              </tr>
            ))}
            {!history?.length && <tr><td colSpan={5} className="py-6 text-center text-slate-500">Not counted or received yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

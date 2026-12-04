import Link from 'next/link';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { parseReturnFilters, receivedText, REMOVAL_STATUSES, REMOVAL_TYPES, removalStatusLabel, removalTypeLabel, RETURN_STATUSES, statusLabel, trackingUrl } from '@/lib/returns';
import { returnLists } from './data';
import { ReturnsNav } from './nav';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Returns' };

const TONE: Record<string, string> = {
  in_transit: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200', received: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  actioned: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200', not_received: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
};

/** RET-01 AC3: two tabs, Customer returns and Amazon removals; filters by company, platform, status and month; search. */
export default async function ReturnsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const me = await getProfile();
  const f = parseReturnFilters(sp);
  const removal = f.kind === 'removal';
  const [{ companies }, lists, supabase] = await Promise.all([referenceData(), returnLists(), createClient()]);
  if (removal) return <RemovalOrders me={me} sp={sp} companies={companies} />;
  let q = supabase.from('v_returns').select('*').eq('kind', f.kind).order('return_date', { ascending: false }).order('id', { ascending: false }).limit(500);
  if (f.company) q = q.eq('company_code', f.company);
  if (f.platform && !removal) q = q.eq('platform', f.platform);
  if (f.status) q = q.eq('status', f.status);
  if (f.month) { const end = new Date(`${f.month}T00:00:00Z`); end.setUTCMonth(end.getUTCMonth() + 1); q = q.gte('return_date', f.month).lt('return_date', end.toISOString().slice(0, 10)); }
  if (f.q) { const s = f.q.replace(/[%,()]/g, ' '); q = q.or(`product_name.ilike.%${s}%,tracking_no.ilike.%${s}%,removal_order_id.ilike.%${s}%,fnsku.ilike.%${s}%`); }
  const { data, error } = await q;
  const rows = (data ?? []) as any[];
  const tracks = new Map(lists.of('carrier', false).map((c) => [c.code, c.track_url]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Returns</h1>
        {isStaff(me) && <Link href={`/returns/new?kind=${f.kind}`} className="btn">{removal ? '+ Add a removal' : '+ Add a return'}</Link>}
      </div>
      <ReturnsNav here={removal ? '/returns?tab=removals' : '/returns'} admin={isAdmin(me)} />
      <form className="flex flex-wrap items-end gap-2">
        {removal && <input type="hidden" name="tab" value="removals" />}
        <label><span className="label text-xs">Company</span><select name="company" defaultValue={f.company ?? ''} className="input w-40"><option value="">All</option>{companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        {!removal && <label><span className="label text-xs">Platform</span><select name="platform" defaultValue={f.platform ?? ''} className="input w-36"><option value="">All</option>{lists.opts('platform').map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>}
        <label><span className="label text-xs">Status</span><select name="status" defaultValue={f.status ?? ''} className="input w-36"><option value="">Any</option>{RETURN_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <label><span className="label text-xs">Month</span><input type="month" name="month" defaultValue={f.month?.slice(0, 7) ?? ''} className="input w-40" /></label>
        <label><span className="label text-xs">Search</span><input name="q" defaultValue={f.q ?? ''} placeholder={removal ? 'Product, tracking no. or removal ID' : 'Product or tracking no.'} className="input w-64" /></label>
        <button className="btn">Show</button>
      </form>
      {error && <p className="text-red-600">{error.message}</p>}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr>
            <th>{removal ? 'Removal' : 'Return'}</th><th>Company</th><th>Product</th><th className="num">Qty</th><th>Tracking</th><th>Received</th><th>Status</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => {
              const url = trackingUrl(r.carrier, r.tracking_no, tracks.get(r.carrier));
              return (
                <tr key={r.id}>
                  <td className="whitespace-nowrap"><Link href={`/returns/${r.id}`} className="font-medium hover:underline">{removal ? r.removal_order_id ?? `#${r.id}` : r.platform_label ?? 'Return'}</Link>
                    <div className="text-xs text-slate-500">{dateLabel(removal ? r.removal_date ?? r.return_date : r.return_date)}</div></td>
                  <td className="text-xs">{r.company_name}</td>
                  <td>{r.product_name ?? '—'}{r.product_id == null && <div className="text-xs text-amber-600">Product not in catalogue</div>}
                    {!removal && r.return_reason && <div className="text-xs text-slate-500">{r.return_reason}</div>}</td>
                  <td className="num">{r.qty}{removal && r.dispatched_qty != null && r.dispatched_qty !== r.qty && <div className="text-xs text-slate-500">{r.dispatched_qty} dispatched</div>}</td>
                  <td className="whitespace-nowrap text-xs">{r.tracking_no ?? '—'}{r.carrier_label && <div className="text-slate-500">{r.carrier_label}</div>}
                    {url && <a href={url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline dark:text-indigo-400">Track</a>}</td>
                  <td className="text-xs">{r.received_qty == null ? '—' : <>{dateLabel(r.received_on)}<div className={r.short_qty > 0 ? 'text-red-600' : 'text-slate-500'}>{receivedText(r)}</div></>}</td>
                  <td><span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs ${TONE[r.status] ?? ''}`}>{statusLabel(r.status)}</span></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={7} className="py-6 text-center text-slate-500">Nothing here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** RET-06: the Amazon removals tab lists removal orders (each with its products and parcels). */
async function RemovalOrders({ me, sp, companies }: { me: any; sp: Record<string, string | undefined>; companies: { code: string; name: string }[] }) {
  const supabase = await createClient();
  const f = parseReturnFilters(sp);
  const rstatus = REMOVAL_STATUSES.some((x) => x.key === sp.rstatus) ? sp.rstatus! : null;
  const rtype = REMOVAL_TYPES.some((x) => x.key === sp.type) ? sp.type! : null;
  let q = supabase.from('v_removal_orders').select('*').order('requested_on', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).limit(500);
  if (f.company) q = q.eq('company_code', f.company);
  if (rstatus) q = q.eq('status', rstatus);
  if (rtype) q = q.eq('order_type', rtype);
  if (f.month) { const end = new Date(`${f.month}T00:00:00Z`); end.setUTCMonth(end.getUTCMonth() + 1); q = q.gte('requested_on', f.month).lt('requested_on', end.toISOString().slice(0, 10)); }
  if (f.q) {
    // search the order ID, its products (name, FNSKU) and its parcels' tracking numbers
    const s = f.q.replace(/[%,()]/g, ' ');
    const [{ data: byLine }, { data: byParcel }] = await Promise.all([
      supabase.from('v_removal_lines').select('order_id').or(`product_name.ilike.%${s}%,fnsku.ilike.%${s}%`).limit(500),
      supabase.from('returns').select('removal_line_id').ilike('tracking_no', `%${s}%`).not('removal_line_id', 'is', null).limit(500),
    ]);
    const lineIds = (byParcel ?? []).map((x: any) => x.removal_line_id);
    const { data: viaParcel } = lineIds.length ? await supabase.from('removal_lines').select('order_id').in('id', lineIds) : { data: [] };
    const ids = [...new Set([...(byLine ?? []), ...(viaParcel ?? [])].map((x: any) => x.order_id))];
    q = q.or(`removal_order_id.ilike.%${s}%${ids.length ? `,id.in.(${ids.join(',')})` : ''}`);
  }
  const { data, error } = await q;
  const rows = (data ?? []) as any[];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Returns</h1>
        {isStaff(me) && <Link href="/returns/removals/new" className="btn">+ Add a removal order</Link>}
      </div>
      <ReturnsNav here="/returns?tab=removals" admin={isAdmin(me)} />
      <form className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="removals" />
        <label><span className="label text-xs">Company</span><select name="company" defaultValue={f.company ?? ''} className="input w-40"><option value="">All</option>{companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label><span className="label text-xs">Type</span><select name="type" defaultValue={rtype ?? ''} className="input w-40"><option value="">All</option>{REMOVAL_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
        <label><span className="label text-xs">Amazon status</span><select name="rstatus" defaultValue={rstatus ?? ''} className="input w-36"><option value="">Any</option>{REMOVAL_STATUSES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
        <label><span className="label text-xs">Month requested</span><input type="month" name="month" defaultValue={f.month?.slice(0, 7) ?? ''} className="input w-40" /></label>
        <label><span className="label text-xs">Search</span><input name="q" defaultValue={f.q ?? ''} placeholder="Removal ID, product or tracking no." className="input w-64" /></label>
        <button className="btn">Show</button>
      </form>
      {error && <p className="text-red-600">{error.message}</p>}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Removal order</th><th>Company</th><th>Type</th><th className="num">Products</th><th className="num">Requested</th><th className="num">Shipped</th><th className="num">Received</th><th className="num">Left to ship</th><th>Amazon status</th></tr></thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap"><Link href={`/returns/removals/${o.id}`} className="font-medium hover:underline">{o.removal_order_id}</Link><div className="text-xs text-slate-500">{dateLabel(o.requested_on)}</div></td>
                <td className="text-xs">{o.company_name}</td><td className="text-xs">{removalTypeLabel(o.order_type)}</td>
                <td className="num">{o.products}</td><td className="num">{o.requested}{o.cancelled > 0 && <div className="text-xs text-slate-500">{o.cancelled} cancelled</div>}{o.disposed > 0 && <div className="text-xs text-red-600">{o.disposed} disposed</div>}</td>
                <td className="num">{o.shipped}{o.parcels > 0 && <div className="text-xs text-slate-500">{o.parcels} parcel{o.parcels === 1 ? '' : 's'}</div>}</td>
                <td className={`num ${o.received < o.shipped ? 'text-amber-600' : ''}`}>{o.received}</td><td className="num">{o.outstanding}</td>
                <td><span className="whitespace-nowrap rounded bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">{removalStatusLabel(o.status)}</span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="py-6 text-center text-slate-500">Nothing here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

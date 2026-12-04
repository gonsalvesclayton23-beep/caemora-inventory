import Link from 'next/link';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel } from '@/lib/format';
import { UK_TZ } from '@/lib/tz';
import { SentForm } from '../forms';
import { ReturnsNav } from '../nav';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'To send to FBA' };

/** RET-03 AC4: returned items held out of home stock to go back to Amazon FBA; "Sent" records the FBA shipment. */
export default async function ToFbaPage() {
  const me = await getProfile();
  const supabase = await createClient();
  const { data } = await supabase.from('v_returns_to_fba').select('*').order('action_on');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Returns</h1>
      <ReturnsNav here="/returns/fba" admin={isAdmin(me)} />
      <p className="text-sm text-slate-500">Items set to &quot;Send to Amazon FBA&quot;. They are not in home stock. Add them to the next FBA shipment, then press Sent with its shipment ID.</p>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Product</th><th>Company</th><th className="num">Qty</th><th>Condition</th><th>From</th><th>Set aside</th><th></th></tr></thead>
          <tbody>
            {(data ?? []).map((p: any) => (
              <tr key={p.part_id}>
                <td>{p.product_name ?? '—'}<div className="text-xs text-slate-500">{p.fnsku ?? p.asin ?? ''}</div></td>
                <td className="text-xs">{p.company_code}</td><td className="num">{p.qty}</td><td className="text-xs">{p.condition_label}</td>
                <td className="text-xs"><Link href={`/returns/${p.return_id}`} className="hover:underline">{p.kind === 'removal' ? `removal ${p.removal_order_id}` : 'customer return'}</Link></td>
                <td className="whitespace-nowrap text-xs">{dateLabel(p.action_on)} · {p.action_by_name ?? '—'}</td>
                <td>{isStaff(me) && <SentForm part={p.part_id} returnId={p.return_id} today={today} />}</td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={7} className="py-6 text-center text-slate-500">Nothing waiting to go to FBA.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

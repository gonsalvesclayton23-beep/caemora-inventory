import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { returnLists } from '../data';
import { DaysForm, ListItemForm } from '../forms';
import { ReturnsNav } from '../nav';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Returns settings' };

const KINDS = [
  ['condition', 'Received conditions'], ['action', 'Actions'], ['loss_reason', 'Loss reasons'],
  ['platform', 'Platforms'], ['carrier', 'Carriers'], ['return_reason', 'Return reasons'],
] as const;

/** Every list (return_lists) and every number of days for Returns is an admin setting. */
export default async function ReturnSettingsPage() {
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/returns');
  const [lists, supabase] = await Promise.all([returnLists(), createClient()]);
  const { data } = await supabase.from('settings').select('key, value').in('key', ['returns_chase_days', 'frequent_returns_count', 'frequent_returns_days', 'removal_in_process_days', 'amazon_claim_days']);
  const values = Object.fromEntries((data ?? []).map((s: any) => [s.key, Number(s.value)]));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Returns</h1>
      <ReturnsNav here="/returns/settings" admin />
      <div className="card space-y-2"><h2 className="font-medium">Days</h2><DaysForm values={values} /><p className="text-xs text-slate-500">Amazon claim window: check the current reimbursement time limits in Seller Central. Amazon cases are due a week before it closes.</p></div>
      <div className="grid gap-4 lg:grid-cols-2">
        {KINDS.map(([kind, title]) => (
          <div key={kind} className="card">
            <h2 className="mb-1 font-medium">{title}</h2>
            {kind === 'action' && <p className="mb-1 text-xs text-slate-500">Each action says what choosing it does: back into home stock, refurbish first, hold for FBA, or record a loss.</p>}
            {kind === 'carrier' && <p className="mb-1 text-xs text-slate-500">The tracking page, with {'{n}'} where the tracking number goes; it makes the Track link.</p>}
            {lists.of(kind, false).map((x) => <ListItemForm key={x.code} kind={kind} item={x} />)}
            <ListItemForm kind={kind} />
          </div>
        ))}
      </div>
    </div>
  );
}

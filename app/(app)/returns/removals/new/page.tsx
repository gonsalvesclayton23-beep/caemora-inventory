import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isStaff } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { returnLists } from '../../data';
import { RemovalOrderForm } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add a removal order' };

/** RET-06: add an Amazon removal order (Return to address, Disposal or Liquidation) with its products. */
export default async function NewRemovalPage() {
  const me = await getProfile();
  if (!isStaff(me)) redirect('/returns?tab=removals');
  const [{ companies }, lists] = await Promise.all([referenceData(), returnLists()]);
  return (
    <div className="space-y-4">
      <Link href="/returns?tab=removals" className="text-sm text-slate-500 hover:underline">← Amazon removals</Link>
      <h1 className="text-2xl font-semibold">Add a removal order</h1>
      <RemovalOrderForm canEdit companies={companies.map((c) => ({ value: c.code, label: c.name }))} lossReasons={lists.opts('loss_reason')}
        initial={{ company: '', removal_order_id: '', order_type: 'return', requested_on: '', notes: '', lines: [] }} />
    </div>
  );
}

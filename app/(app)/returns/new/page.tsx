import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isStaff } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { returnLists } from '../data';
import { ReturnForm } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add a return' };

/** RET-01: add a customer return or an Amazon removal order (admins and the India team). */
export default async function NewReturnPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const me = await getProfile();
  if (!isStaff(me)) redirect('/returns');
  // RET-06: an Amazon removal is entered as a removal order (its products, then its parcels)
  if ((await searchParams).kind === 'removal') redirect('/returns/removals/new');
  const [{ companies }, lists] = await Promise.all([referenceData(), returnLists()]);
  return (
    <div className="space-y-4">
      <Link href="/returns" className="text-sm text-slate-500 hover:underline">← Returns</Link>
      <h1 className="text-2xl font-semibold">Add a customer return</h1>
      <div className="card">
        <ReturnForm draft={{ kind: 'customer' }} companies={companies.map((c) => ({ value: c.code, label: c.name }))} platforms={lists.opts('platform')}
          carriers={lists.opts('carrier')} reasons={lists.of('return_reason').map((r) => r.label)} />
      </div>
    </div>
  );
}

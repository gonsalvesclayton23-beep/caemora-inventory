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
  const kind = (await searchParams).kind === 'removal' ? 'removal' : 'customer';
  const [{ companies }, lists] = await Promise.all([referenceData(), returnLists()]);
  return (
    <div className="space-y-4">
      <Link href={kind === 'removal' ? '/returns?tab=removals' : '/returns'} className="text-sm text-slate-500 hover:underline">← Returns</Link>
      <h1 className="text-2xl font-semibold">{kind === 'removal' ? 'Add an Amazon removal' : 'Add a customer return'}</h1>
      <div className="card">
        <ReturnForm draft={{ kind }} companies={companies.map((c) => ({ value: c.code, label: c.name }))} platforms={lists.opts('platform')}
          carriers={lists.opts('carrier')} reasons={lists.of('return_reason').map((r) => r.label)} />
      </div>
    </div>
  );
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { ColleagueForm } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Colleagues' };

/** OPX-01 AC2: the people paid a salary (not the same as app logins). Untick Active when someone leaves: their past salaries stay. */
export default async function ColleaguesPage() {
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/');
  const [{ companies }, supabase] = await Promise.all([referenceData(), createClient()]);
  const { data } = await supabase.from('colleagues').select('*').order('active', { ascending: false }).order('name');
  const opts = companies.map((c) => ({ value: c.code, label: c.name }));
  return (
    <div className="space-y-4">
      <Link href="/costs" className="text-sm text-slate-500 hover:underline">← Operating costs</Link>
      <h1 className="text-2xl font-semibold">Colleagues</h1>
      <p className="text-sm text-slate-500">Everyone who is paid a salary, the company that employs them and the currency they are paid in. They don&apos;t need a login. When someone leaves, untick Active: their past salaries stay in the figures.</p>
      <div className="card"><h2 className="font-medium">Add a colleague</h2><ColleagueForm c={{ name: '', job: null, company_code: null, currency: 'GBP', active: true, left_on: null, notes: null }} companies={opts} /></div>
      <div className="card">
        <h2 className="font-medium">{(data ?? []).length} colleague{(data ?? []).length === 1 ? '' : 's'}</h2>
        {(data ?? []).map((c: any) => <ColleagueForm key={c.id} c={c} companies={opts} />)}
      </div>
    </div>
  );
}

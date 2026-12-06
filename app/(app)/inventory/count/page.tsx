import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { CountSheet } from './CountSheet';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New stock count' };

export default async function NewCount() {
  const me = await getProfile();
  if (me.role === 'viewer') redirect('/inventory');
  const supabase = await createClient();
  const { data } = await supabase.from('v_inventory').select('*').order('cae_code').limit(10000);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  return (
    <div className="space-y-4">
      <Link href="/inventory" className="text-sm text-slate-500 hover:underline">← Inventory</Link>
      <h1 className="text-2xl font-semibold">New stock count: 2 Copperfield Crescent</h1>
      <CountSheet rows={(data ?? []) as any[]} today={today} me={me.full_name || me.email || 'You'} />
    </div>
  );
}

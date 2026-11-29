import { createClient } from '@/lib/supabase/server';
import { countSchedule } from '@/lib/inventory';
import { UK_TZ } from '@/lib/tz';

/** INV-04: re-check the overdue flag (so it never waits on the daily job) and work out what the screen shows. */
export async function countStatus() {
  const supabase = await createClient();
  await supabase.rpc('refresh_daily_checks_if_due', {});
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const [{ data: day }, { data: last }] = await Promise.all([
    supabase.from('settings').select('value').eq('key', 'inventory_count_day').maybeSingle(),
    supabase.from('count_sessions').select('counted_on').order('counted_on', { ascending: false }).limit(1),
  ]);
  const countDay = Number(day?.value ?? 0);
  return { today, countDay, schedule: countSchedule(today, countDay, last?.[0]?.counted_on ?? null) };
}

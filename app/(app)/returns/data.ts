import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export type ListItem = { kind: string; code: string; label: string; sort_order: number; active: boolean; effect: string | null; track_url: string | null };

/** The admin's lists (conditions, actions, loss reasons, carriers, platforms, return reasons), read once per page. */
export const returnLists = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from('return_lists').select('*').order('sort_order').order('label');
  const all = (data ?? []) as ListItem[];
  const of = (kind: string, activeOnly = true) => all.filter((x) => x.kind === kind && (!activeOnly || x.active));
  const opts = (kind: string) => of(kind).map((x) => ({ value: x.code, label: x.label, effect: x.effect ?? '' }));
  const label = (kind: string, code: string | null) => (code ? all.find((x) => x.kind === kind && x.code === code)?.label ?? code : '');
  return { all, of, opts, label };
});

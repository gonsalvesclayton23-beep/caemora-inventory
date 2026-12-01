import Link from 'next/link';
import { isAdmin, type Profile } from '@/lib/auth';
import { issuesHref } from '@/lib/issues';
import { dateLabel } from '@/lib/format';
import { AssignForm } from './AssignForm';
import { createClient } from '@/lib/supabase/server';
import { RULE_LABELS, monthLabel } from '@/lib/format';
import { setFlagStatus } from './actions';

const SEV = { critical: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200', warning: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200', info: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' } as const;

/** FLG-05 AC3/AC4: "All warnings": every flag, with its to-do (owner and due date) when it has one; an admin can mark a warning
 *  seen, resolve it, or assign it to someone as a to-do. */
export async function WarningsView({ me, sp }: { me: Profile; sp: Record<string, string | undefined> }) {
  const supabase = await createClient();
  const admin = isAdmin(me);

  let q = supabase.from('flags').select('id, rule, severity, entity_type, entity_id, period_month, company_code, message, status, created_at, details')
    .eq('status', sp.status ?? 'open').order('period_month', { ascending: false }).order('id', { ascending: false }).limit(300);
  if (sp.rule) q = q.eq('rule', sp.rule);
  if (sp.severity) q = q.eq('severity', sp.severity);
  if (sp.company) q = q.eq('company_code', sp.company);
  const { data: flags, error } = await q;
  // each warning's open to-do, if it has one (the India team sees only their own), and who an admin can assign to
  const ids = (flags ?? []).map((f) => f.id);
  const [{ data: todos }, { data: people }] = await Promise.all([
    ids.length ? supabase.from('v_cases').select('id, flag_id, assigned_name, due_on, status').in('flag_id', ids).neq('status', 'resolved') : { data: [] },
    admin ? supabase.from('profiles').select('id, full_name, role').eq('active', true).in('role', ['super_admin', 'admin', 'data_entry']).order('full_name') : { data: [] },
  ]);
  const todoOf = new Map((todos ?? []).map((c: any) => [c.flag_id, c]));
  const assignable = (people ?? []).map((p: any) => ({ id: p.id, name: p.full_name, role: p.role }));

  const filter = (k: string, v?: string) => {
    const p: Record<string, string | undefined> = { ...sp, [k]: v };
    return issuesHref('warnings', p);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {[['open', 'Open'], ['acknowledged', 'Seen'], ['resolved', 'Resolved']].map(([s, label]) => (
          <Link key={s} href={filter('status', s)} className={`rounded-full border px-3 py-1 ${(sp.status ?? 'open') === s ? 'border-indigo-600 text-indigo-600' : 'border-slate-300'}`}>{label}</Link>
        ))}
        {sp.rule && <Link href={filter('rule')} className="rounded-full bg-slate-200 px-3 py-1 dark:bg-slate-800">{RULE_LABELS[sp.rule] ?? sp.rule} ✕</Link>}
        {sp.severity && <Link href={filter('severity')} className="rounded-full bg-slate-200 px-3 py-1 dark:bg-slate-800">{sp.severity} ✕</Link>}
      </div>
      {error && <p className="text-red-600">{error.message}</p>}
      <ul className="space-y-2">
        {(flags ?? []).map((f) => (
          <li key={f.id} className="card flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded px-2 py-0.5 ${SEV[f.severity as keyof typeof SEV]}`}>{RULE_LABELS[f.rule] ?? f.rule}</span>
                {f.company_code && <span className="text-slate-500">{f.company_code}</span>}
                {f.period_month && <span className="text-slate-500">{monthLabel(f.period_month)}</span>}
              </div>
              <p className="mt-1 text-sm">
                {f.entity_type === 'purchase_lines' || f.entity_type === 'shipments'
                  ? <Link href={`/${f.entity_type === 'purchase_lines' ? 'purchases' : 'shipments'}/${f.entity_id}`} className="hover:underline">{f.message}</Link>
                  : f.entity_type === 'shipment_items' && f.details?.shipment_id
                    ? <Link href={`/shipments/${f.details.shipment_id}`} className="hover:underline">{f.message}</Link>
                    : f.message}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {todoOf.get(f.id) ? (
                <Link href={`/cases/${todoOf.get(f.id).id}`} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">
                  To do: {todoOf.get(f.id).assigned_name ?? '—'}, due {dateLabel(todoOf.get(f.id).due_on)} →
                </Link>
              ) : admin && f.status !== 'resolved' && <AssignForm flag={f.id} people={assignable} moneyOnly={f.entity_type === 'payments'} />}
              {admin && f.status !== 'resolved' && (
                <form action={setFlagStatus} className="flex gap-2">
                  <input type="hidden" name="id" value={f.id} />
                  {f.status === 'open' && <button name="status" value="acknowledged" className="btn-ghost border border-slate-300 dark:border-slate-700">Mark seen</button>}
                  <button name="status" value="resolved" className="btn-ghost border border-slate-300 dark:border-slate-700">Resolve</button>
                </form>
              )}
            </div>
          </li>
        ))}
        {flags?.length === 0 && <li className="text-sm text-slate-500">Nothing here.</li>}
      </ul>
    </div>
  );
}

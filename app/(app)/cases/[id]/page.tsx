import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { caseState, outcomeLabel, relatedCases, resolutionLabel, TONE } from '@/lib/cases';
import { dateLabel } from '@/lib/format';
import { UK_TZ } from '@/lib/tz';
import { GroupForm, ReassignForm, ReopenForm } from '../forms';
import { OrderedForm } from '../../inventory/forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Case' };

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: UK_TZ });

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const me = await getProfile();
  const admin = isAdmin(me);
  const supabase = await createClient();
  const [{ data: c }, { data: events }, { data: people }] = await Promise.all([
    supabase.from('v_cases').select('*').eq('id', id).maybeSingle(),
    supabase.from('v_case_events').select('*').eq('case_id', id).order('at'),
    admin ? supabase.from('profiles').select('id, full_name, role').eq('active', true).in('role', ['super_admin', 'admin', 'data_entry']).order('full_name') : { data: [] },
  ]);
  if (!c) notFound();
  // FLG-04: the other open cases for the same shipment or invoice (those this person can see)
  const { data: group } = c.group_key ? await supabase.from('v_cases').select('*').eq('group_key', c.group_key).neq('status', 'resolved').order('id') : { data: [] };
  const related = relatedCases(c, (group ?? []) as any[], { id: me.id, admin, staff: me.role === 'data_entry' || admin });
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const st = caseState(c, today);
  const canAct = admin || (me.role === 'data_entry' && (c.assigned_to === me.id || c.shared));
  const amazon = c.rule === 'raise_amazon_case';
  const choices = (people ?? []).filter((p: any) => c.staff_ok || p.role === 'admin' || p.role === 'super_admin').map((p: any) => ({ id: p.id, name: p.full_name, role: p.role }));

  return (
    <div className="space-y-4">
      <Link href="/issues" className="text-sm text-slate-500 hover:underline">← Issues</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs text-slate-500">{c.rule_label}</div>
          <h1 className="text-xl font-semibold">{c.title}</h1>
        </div>
        <span className={`rounded px-2 py-1 text-sm ${TONE[st.tone]}`}>{st.label}</span>
      </div>
      <div className="card grid gap-3 text-sm sm:grid-cols-4">
        <div><div className="text-slate-500">Assigned to</div><div className="font-medium">{c.assigned_name ?? '—'}</div></div>
        <div><div className="text-slate-500">Due</div><div className={`font-medium ${st.label === 'Overdue' ? 'text-red-600 dark:text-red-400' : ''}`}>{dateLabel(c.due_on)}</div></div>
        <div><div className="text-slate-500">{amazon ? 'Amazon case' : 'Reference'}</div><div className="font-medium">{c.external_ref ?? '—'}{amazon && c.external_ref && <div className="text-xs font-normal text-sky-700 dark:text-sky-400">Case raised with Amazon</div>}</div></div>
        <div><div className="text-slate-500">Where</div><Link href={c.link} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">Open the {c.entity_type === 'purchase_lines' ? 'purchase line' : c.entity_type === 'payments' ? 'reconciliation' : 'box'} →</Link></div>
        {c.status === 'resolved' && (
          <div className="sm:col-span-4">
            <span className="font-medium">{resolutionLabel(c.resolution)}</span>
            {c.outcome && <>: {outcomeLabel(c.outcome, c.outcome_gbp)}</>}
            {c.resolution_note && <span className="text-slate-500"> · {c.resolution_note}</span>}
          </div>
        )}
      </div>

      {canAct && c.status !== 'resolved' && (
        <div className="card space-y-4">
          {c.rule === 'reorder_needed'
            ? <div><p className="mb-2 text-sm text-slate-500">This case is unassigned (no owner): anyone can pick it up. When one person marks it Ordered, it closes for all.</p><OrderedForm product={c.entity_id} today={today} /></div>
            : <GroupForm current={c.id} groupLabel={c.group_label} mine={related.mine as any} others={related.others as any} />}
          {c.entity_type !== 'shipment_items' && c.rule !== 'reorder_needed' && <p className="text-xs text-slate-500">Cases also close by themselves when the problem is fixed on the {c.entity_type === 'purchase_lines' ? 'purchase line' : 'record'}. Adding a reference marks a case In progress.</p>}
        </div>
      )}
      {canAct && c.status === 'resolved' && <div className="card"><ReopenForm id={c.id} /></div>}
      {admin && c.status !== 'resolved' && (
        <div className="card space-y-2">
          <h2 className="font-medium">Reassign</h2>
          {!c.staff_ok && <p className="text-xs text-slate-500">About payments or money: admins only.</p>}
          <ReassignForm id={c.id} people={choices} current={c.assigned_to} />
        </div>
      )}

      <div className="card">
        <h2 className="mb-2 font-medium">History</h2>
        <ul className="space-y-1 text-sm">
          {(events ?? []).map((e: any) => (
            <li key={e.id}><span className="text-slate-500">{when(e.at)}</span> · {e.by_name ?? 'Automatic'} ·{' '}
              {e.kind === 'created' && <>Created, assigned to {e.to_name ?? '—'}{e.note && ` (${e.note})`}</>}
              {e.kind === 'reassigned' && <>Reassigned from {e.from_name ?? '—'} to {e.to_name ?? '—'}{e.note && `: “${e.note}”`}</>}
              {e.kind === 'status' && <>Marked {e.note}</>}
              {e.kind === 'reopened' && <>Reopened</>}
              {e.kind === 'reference' && <>{e.note}</>}
              {e.kind === 'resolved' && <>Resolved{e.note && `: ${e.note}`}</>}
              {e.kind === 'outcome' && <>Outcome: {e.note}</>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

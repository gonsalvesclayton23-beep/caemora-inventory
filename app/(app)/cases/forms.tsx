'use client';
import { useActionState, useState } from 'react';
import type { Result } from '@/lib/data';
import { OUTCOMES } from '@/lib/cases';
import { reassignCase, reopenCase, resolveGroup, saveCaseRules, saveGroupReference } from './actions';

const Msg = ({ s }: { s: Result | null }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.status ?? 'Saved.'}</span> : null;
const ghost = 'btn-ghost border border-slate-300 dark:border-slate-700';
type Person = { id: string; name: string; role: string };

/** FLG-04 AC5: no status buttons; a resolved case can be reopened by its owner or an admin. */
export function ReopenForm({ id }: { id: number }) {
  const [s, action, pending] = useActionState(reopenCase, null);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button className={ghost} disabled={pending}>Reopen</button>
      <Msg s={s} />
    </form>
  );
}

export type GroupCase = { id: number; title: string; rule: string; entity_type: string; external_ref: string | null; assigned_name?: string | null };

/** FLG-04 AC1–AC3: every open case for this shipment (or invoice) that you can act on, ticked; one reference for them all,
 *  each product's outcome, one note, and one button. Cases belonging to someone else are listed but can't be ticked. */
export function GroupForm({ current, mine, others, groupLabel }: { current: number; mine: GroupCase[]; others: GroupCase[]; groupLabel: string | null }) {
  const [rs, refAction, refPending] = useActionState(saveGroupReference, null);
  const [s, action, pending] = useActionState(resolveGroup, null);
  const [on, setOn] = useState<Record<number, boolean>>(Object.fromEntries(mine.map((c) => [c.id, true])));
  // the outcomes a case can close with: box shortages (SHP-08) and returns (RET-05); anything else closes with the note
  const outcomesOf = (c: GroupCase): [string, string][] | null =>
    c.entity_type === 'shipment_items' ? Object.entries(OUTCOMES)
    : c.entity_type === 'returns' && c.rule === 'check_amazon_reimbursement' ? [['reimbursed', 'Reimbursed'], ['not_reimbursed', 'Not reimbursed']]
    : c.entity_type === 'returns' && ['chase_return', 'removal_not_received', 'removal_short', 'platform_case'].includes(c.rule) ? [['not_recovered', 'Not recovered (a loss)'], ['reimbursed', 'Reimbursed (a loss and the £ back)']]
    : null;
  const shortage = mine.some((c) => outcomesOf(c) != null);
  const amazon = mine.some((c) => ['raise_amazon_case', 'removal_short', 'removal_not_received', 'check_amazon_reimbursement'].includes(c.rule));
  const n = mine.filter((c) => on[c.id]).length;
  const ref = mine.find((c) => c.external_ref)?.external_ref ?? '';
  return (
    <form className="space-y-3">
      {mine.length > 1 && <p className="text-sm">There {mine.length === 2 ? 'is 1 other open case' : `are ${mine.length - 1} other open cases`} for <strong>{groupLabel ?? 'this'}</strong>. Deal with them together: tick the ones this applies to.</p>}
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th></th><th>Case</th>{shortage && <><th>What happened</th><th className="num">£ reimbursed</th></>}</tr></thead>
          <tbody>
            {mine.map((c) => (
              <tr key={c.id} className={c.id === current ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''}>
                <td><input type="checkbox" name="case" value={c.id} checked={!!on[c.id]} onChange={(e) => setOn((x) => ({ ...x, [c.id]: e.target.checked }))} aria-label={`Include: ${c.title}`} /></td>
                <td className="text-sm">{c.title}{c.id === current && <span className="ml-1 text-xs text-slate-500">(this case)</span>}</td>
                {shortage && (outcomesOf(c) ? (
                  <>
                    <td><select name={`outcome_${c.id}`} defaultValue={c.rule === 'raise_amazon_case' ? 'amazon_reimbursed' : c.entity_type === 'shipment_items' ? 'supplier_credit_note' : outcomesOf(c)![0][0]} className="input" style={{ width: '15rem' }}>
                      {outcomesOf(c)!.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      {c.entity_type === 'shipment_items' && <option value="">No outcome (close with the note)</option>}
                    </select></td>
                    <td className="num"><input name={`gbp_${c.id}`} inputMode="decimal" style={{ width: '7rem' }} className="input text-right" aria-label={`£ reimbursed: ${c.title}`} /></td>
                  </>
                ) : <><td colSpan={2} className="text-xs text-slate-500">closes with the note</td></>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {others.length > 0 && (
        <div className="text-xs text-slate-500">
          Also open for {groupLabel ?? 'this'}, belonging to someone else: {others.map((c) => `${c.title} (${c.assigned_name ?? '—'})`).join('; ')}
        </div>
      )}
      {shortage && (
        <div className="flex flex-wrap items-end gap-2">
          <label><span className="label">{amazon ? 'Amazon case or reimbursement ID' : mine.some((c) => c.rule === 'platform_case' || c.rule === 'chase_return') ? 'Platform or carrier case reference' : 'Supplier reference'}</span>
            <input name="ref" defaultValue={ref} className="input w-64" placeholder={amazon ? 'e.g. 15155500001' : 'e.g. email of 3 Dec'} /></label>
          <button formAction={refAction} className={ghost} disabled={refPending || !n}>{refPending ? 'Saving…' : `Save on ${n} case${n === 1 ? '' : 's'}`}</button>
          <Msg s={rs} />
        </div>
      )}
      <label className="block"><span className="label">What was done{shortage ? ' (optional for outcomes above)' : ''}</span>
        <textarea name="note" rows={2} className="input" placeholder={shortage ? 'e.g. one Amazon claim for the whole shipment' : 'e.g. invoice requested from the supplier'} /></label>
      <div className="flex items-center gap-2">
        <button formAction={action} className="btn" disabled={pending || !n}>{pending ? 'Resolving…' : n > 1 ? `Resolve all ${n}` : 'Resolve'}</button>
        <Msg s={s} />
      </div>
    </form>
  );
}

export function ReassignForm({ id, people, current }: { id: number; people: Person[]; current: string | null }) {
  const [s, action, pending] = useActionState(reassignCase, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-2 sm:grid-cols-[14rem_1fr]">
        <select name="to" defaultValue={current ?? ''} className="input" aria-label="Assign to">
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role === 'admin' || p.role === 'super_admin' ? ' (admin)' : ''}</option>)}
        </select>
        <input name="note" placeholder="Note, e.g. Raj has the invoice" className="input" />
      </div>
      <div className="flex items-center gap-2"><button className={ghost} disabled={pending}>Reassign</button><Msg s={s} /></div>
    </form>
  );
}

export function CaseRulesForm({ rules, people, dueDays }: {
  rules: { rule: string; label: string; creates_case: boolean; assign_to: string; assignee: string | null; staff_ok: boolean }[];
  people: Person[]; dueDays: number;
}) {
  const [s, action, pending] = useActionState(saveCaseRules, null);
  return (
    <form action={action} className="space-y-3">
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>Flag type</th><th>Creates a case</th><th>Goes to</th></tr></thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.rule}>
                <td><input type="hidden" name="rule" value={r.rule} />{r.label}{!r.staff_ok && <div className="text-xs text-slate-500">payments/money: admins only</div>}</td>
                <td><input type="checkbox" name={`on_${r.rule}`} defaultChecked={r.creates_case} aria-label={`${r.label} creates a case`} /></td>
                <td>
                  <select name={`assign_${r.rule}`} defaultValue={r.assign_to === 'entered_by' ? 'entered_by' : r.assign_to === 'everyone' ? 'everyone' : r.assignee ?? 'admin'} className="input w-64">
                    {r.staff_ok && <option value="everyone">Everyone (every admin and India team member)</option>}
                    {r.staff_ok && <option value="entered_by">The person who entered it</option>}
                    <option value="admin">The admin</option>
                    {people.filter((p) => r.staff_ok || p.role === 'admin' || p.role === 'super_admin').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="flex items-center gap-2 text-sm">Due after <input name="due_days" defaultValue={dueDays} inputMode="numeric" className="input w-20" /> working days (Mon–Fri)</label>
      <div className="flex items-center gap-2"><button className="btn" disabled={pending}>Save</button><Msg s={s} /></div>
    </form>
  );
}

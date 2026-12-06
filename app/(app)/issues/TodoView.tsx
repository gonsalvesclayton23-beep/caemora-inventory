import Link from 'next/link';
import { isAdmin, type Profile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { CASE_STATUS, caseState, groupCases, parseCaseFilters, TONE } from '@/lib/cases';
import { dateLabel } from '@/lib/format';
import { UK_TZ } from '@/lib/tz';


/** FLG-05 AC2: "To do": the cases (each with an owner and a due date); one row per shipment or invoice (FLG-04). */
export async function TodoView({ me, sp }: { me: Profile; sp: Record<string, string | undefined> }) {
  const admin = isAdmin(me);
  const f = parseCaseFilters(sp);
  // FLG-06 AC1/AC2: your own to-dos first; Open first (then In progress or Resolved)
  const status = f.status ?? 'open';
  const person = f.person ?? 'me';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const supabase = await createClient();
  let q = supabase.from('v_cases').select('*').order('due_on').order('id').limit(500);
  if (person === 'me') q = q.eq('assigned_to', me.id);
  else if (person === 'unassigned') q = q.is('assigned_to', null);
  else q = q.eq('assigned_to', person);
  q = q.eq('status', status);
  if (f.rule) q = q.eq('rule', f.rule);
  if (f.overdue) q = q.eq('overdue', true);
  const [{ data: cases, error }, { data: rules }, { data: people }] = await Promise.all([
    q, supabase.from('case_rules').select('rule, label').order('label'),
    admin ? supabase.from('profiles').select('id, full_name').eq('active', true).in('role', ['super_admin', 'admin', 'data_entry']).order('full_name') : { data: [] },
  ]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        A to-do is a warning that needs someone to act, with an owner and a due date. {admin ? 'Choose which flag types create cases, and who gets them, on the Admin page.' : 'It closes by itself when the problem is fixed, or open it and resolve it. Cases for the same shipment or invoice are shown together and can be resolved in one go.'}
      </p>
      <form action="/issues" className="flex flex-wrap items-end gap-2">
        <label><span className="label text-xs">Person</span>
          <select name="person" defaultValue={person} className="input w-44">
            <option value="me">Mine ({me.full_name})</option>
            <option value="unassigned">Unassigned</option>
            {(people ?? []).filter((p: any) => p.id !== me.id).map((p: any) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </label>
        <label><span className="label text-xs">Status</span>
          <select name="status" defaultValue={status} className="input w-44">
            {Object.entries(CASE_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label><span className="label text-xs">Flag type</span>
          <select name="rule" defaultValue={f.rule ?? ''} className="input w-56">
            <option value="">All types</option>
            {(rules ?? []).map((r: any) => <option key={r.rule} value={r.rule}>{r.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="overdue" value="1" defaultChecked={f.overdue} /> Overdue only</label>
        <button className="btn">Show</button>
      </form>
      {error && <p className="text-red-600">{error.message}</p>}

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>What is wrong</th><th>Type</th>{me.role !== 'data_entry' && <th>Assigned to</th>}<th>Due</th><th>Status</th></tr></thead>
          <tbody>
            {/* FLG-04 AC4: one row per shipment or invoice; open it to deal with all of its cases together */}
            {groupCases((cases ?? []) as any[]).map((g) => {
              const c = [...g.cases].sort((a, b) => a.due_on.localeCompare(b.due_on))[0];
              const st = caseState({ status: g.cases.some((x) => x.status === 'open') ? 'open' : c.status, due_on: g.due_on }, today);
              const many = g.cases.length > 1;
              const names = [...new Set(g.cases.map((x) => x.assigned_name ?? 'Unassigned'))].join(', ');
              const types = [...new Set(g.cases.map((x) => x.rule_label))].join(', ');
              return (
                <tr key={g.key}>
                  <td>
                    <Link href={`/cases/${c.id}`} className="font-medium hover:underline">{many ? `${g.label ?? 'Related cases'} · ${g.cases.length} cases` : c.title}</Link>
                    {many && <ul className="mt-0.5 text-xs text-slate-500">{g.cases.map((x) => <li key={x.id}>{x.title}</li>)}</ul>}
                    {c.external_ref && <div className="text-xs text-slate-500">{c.rule === 'raise_amazon_case' ? 'Amazon case' : 'Ref'} {c.external_ref}</div>}
                  </td>
                  <td className="whitespace-nowrap text-xs">{types}</td>
                  {me.role !== 'data_entry' && <td className="whitespace-nowrap">{names}</td>}
                  <td className={`whitespace-nowrap ${st.label === 'Overdue' ? 'font-medium text-red-600 dark:text-red-400' : ''}`}>{dateLabel(g.due_on)}</td>
                  <td><span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs ${TONE[st.tone]}`}>{st.label}</span></td>
                </tr>
              );
            })}
            {!cases?.length && <tr><td colSpan={5} className="py-6 text-center text-slate-500">Nothing to do here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

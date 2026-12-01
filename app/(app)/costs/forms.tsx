'use client';
import { useActionState, useState } from 'react';
import type { Result } from '@/lib/data';
import { addCategory, copyLastMonth, deleteCost, saveColleague, saveCost } from './actions';

const Msg = ({ s }: { s: Result | null }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.status ?? 'Saved.'}</span> : null;
const ghost = 'btn-ghost border border-slate-300 dark:border-slate-700';
type Opt = { value: string; label: string };
export type CostDraft = { id?: number; paid_on: string; category: string; colleague_id: number | null; company_code: string; description: string | null; currency: string; amount: number | string; repeats_monthly: boolean };

/** OPX-02 AC1/AC2: one cost: date paid, category, whose salary (salaries), company, what it is, £ or ₹, amount, repeats monthly. */
type CostFormProps = { draft: CostDraft; categories: Opt[]; colleagues: (Opt & { company: string | null; currency: string })[]; companies: Opt[] };

/** After each save the form is made fresh (round + 1), so every box, the currency and its label start again together.
 *  The last message is kept above it. */
export function CostForm(props: CostFormProps) {
  const [round, setRound] = useState(0);
  const [last, setLast] = useState<Result | null>(null);
  return <CostFormInner key={round} {...props} last={last} onSaved={(r) => { setLast(r); setRound((n) => n + 1); }} />;
}

function CostFormInner({ draft, categories, colleagues, companies, last, onSaved }: CostFormProps & { last: Result | null; onSaved: (r: Result) => void }) {
  const [s, action, pending] = useActionState(async (prev: Result | null, f: FormData) => {
    const r = await saveCost(prev, f);
    if (r.ok && !draft.id) onSaved(r);   // a correction keeps its form (the page moves on); a new cost starts a fresh one
    return r;
  }, null);
  const [cat, setCat] = useState(draft.category);
  const [who, setWho] = useState(draft.colleague_id ? String(draft.colleague_id) : '');
  const [company, setCompany] = useState(draft.company_code);
  const [currency, setCurrency] = useState(draft.currency);
  const salary = cat === 'salaries';
  // choosing a colleague fills in their company and currency (both can still be changed)
  const pick = (id: string) => {
    setWho(id);
    const c = colleagues.find((x) => x.value === id);
    if (c?.company) setCompany(c.company);
    if (c) setCurrency(c.currency);
  };
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-4">
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      <label><span className="label">Date paid</span><input type="date" name="paid_on" defaultValue={draft.paid_on} className="input" required /></label>
      <label><span className="label">Category</span>
        <select name="category" value={cat} onChange={(e) => setCat(e.target.value)} className="input" required>
          <option value="">Choose…</option>{categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </label>
      {salary ? (
        <label><span className="label">Whose salary</span>
          <select name="colleague" value={who} onChange={(e) => pick(e.target.value)} className="input" required>
            <option value="">Choose…</option>{colleagues.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
      ) : (
        <label><span className="label">What it is</span><input name="description" defaultValue={draft.description ?? ''} placeholder="e.g. Shopify plan, Royal Mail" className="input" /></label>
      )}
      <label><span className="label">Company that pays</span>
        <select name="company" value={company} onChange={(e) => setCompany(e.target.value)} className="input" required>
          <option value="">Choose…</option>{companies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </label>
      <label><span className="label">Currency</span>
        <select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="input"><option value="GBP">£ pounds</option><option value="INR">₹ rupees</option></select>
      </label>
      <label><span className="label">Amount ({currency === 'INR' ? '₹' : '£'})</span><input name="amount" defaultValue={draft.amount === '' ? '' : String(draft.amount)} inputMode="decimal" className="input text-right" required /></label>
      {salary && <label><span className="label">Note (optional)</span><input name="description" defaultValue={draft.description ?? ''} placeholder="e.g. includes bonus" className="input" /></label>}
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="repeats" defaultChecked={draft.repeats_monthly} /> Repeats monthly</label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
        <button className="btn" disabled={pending}>{pending ? 'Saving…' : draft.id ? 'Save correction' : 'Add cost'}</button>
        {currency === 'INR' && <span className="text-xs text-slate-500">₹ is converted to £ at the day&apos;s rate of the date paid (or that month&apos;s rate before 25 Nov 2026).</span>}
        <Msg s={s ?? last} />
      </div>
    </form>
  );
}

export function DeleteCost({ id }: { id: number }) {
  const [s, action, pending] = useActionState(deleteCost, null);
  return (
    <form action={action} onSubmit={(e) => { if (!confirm('Remove this cost? It stays in the Audit log.')) e.preventDefault(); }} className="inline">
      <input type="hidden" name="id" value={id} />
      <button className="text-xs text-red-600 hover:underline" disabled={pending}>Remove</button>
      {s?.error && <span className="text-xs text-red-600"> {s.error}</span>}
    </form>
  );
}

export function CopyLastMonth({ month, label }: { month: string; label: string }) {
  const [s, action, pending] = useActionState(copyLastMonth, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="month" value={month} />
      <button className={ghost} disabled={pending}>{pending ? 'Copying…' : `Copy last month into ${label}`}</button>
      <Msg s={s} />
    </form>
  );
}

export function AddCategory() {
  const [s, action, pending] = useActionState(addCategory, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label><span className="label text-xs">New category</span><input name="label" placeholder="e.g. Cleaning" className="input" style={{ width: '14rem' }} /></label>
      <button className={ghost} disabled={pending}>Add</button><Msg s={s} />
    </form>
  );
}

export type ColleagueDraft = { id?: number; name: string; job: string | null; company_code: string | null; currency: string; active: boolean; left_on: string | null; notes: string | null };

/** OPX-01 AC2: a colleague: name, job, company, currency; untick Active when they leave (their past salaries stay). */
export function ColleagueForm({ c, companies }: { c: ColleagueDraft; companies: Opt[] }) {
  const [s, action, pending] = useActionState(saveColleague, null);
  const [active, setActive] = useState(c.active);
  return (
    <form action={action} className="grid items-end gap-2 border-b border-slate-100 py-3 sm:grid-cols-[1fr_1fr_12rem_7rem_9rem_auto] dark:border-slate-800">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      <label><span className="label text-xs">Name</span><input name="name" defaultValue={c.name} className="input" required /></label>
      <label><span className="label text-xs">Job</span><input name="job" defaultValue={c.job ?? ''} className="input" /></label>
      <label><span className="label text-xs">Company</span>
        <select name="company" defaultValue={c.company_code ?? ''} className="input"><option value="">—</option>{companies.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
      </label>
      <label><span className="label text-xs">Paid in</span>
        <select name="currency" defaultValue={c.currency} className="input"><option value="GBP">£</option><option value="INR">₹</option></select>
      </label>
      {c.id ? (
        <div className="space-y-1">
          <input type="hidden" name="has_active" value="1" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active</label>
          {!active && <input type="date" name="left_on" defaultValue={c.left_on ?? ''} className="input" aria-label="Left on" />}
        </div>
      ) : <span />}
      <div className="flex items-center gap-2"><button className="btn" disabled={pending}>{c.id ? 'Save' : 'Add colleague'}</button><Msg s={s} /></div>
    </form>
  );
}

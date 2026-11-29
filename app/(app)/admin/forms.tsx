'use client';
import { useActionState } from 'react';
import { acknowledgeBefore, saveSettings, setFxRate, updateRateCard, updateUser, updateVat } from './actions';
import { RULE_LABELS, monthLabel } from '@/lib/format';
import type { Result } from '@/lib/data';
import { ROLE_LABEL, type Role } from '@/lib/roles';

const Msg = ({ s }: { s: Result | null }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.status ?? 'Saved.'}</span> : null;

export function UserRow({ u, canEdit }: { u: { id: string; full_name: string; email: string | null; role: string; active: boolean }; canEdit: boolean }) {
  const [s, action, pending] = useActionState(updateUser, null);
  // ROLE-01: admins see who has which role; only the super admin changes it. The super admin's own role and access are fixed.
  if (!canEdit) {
    return (
      <div className="grid grid-cols-1 gap-1 border-b border-slate-100 py-3 text-sm sm:grid-cols-[1fr_1fr_10rem_6rem] dark:border-slate-800">
        <span className="font-medium">{u.full_name}</span><span className="text-slate-500">{u.email}</span>
        <span>{ROLE_LABEL[u.role as Role] ?? u.role}</span><span className={u.active ? '' : 'text-amber-600'}>{u.active ? 'Active' : 'Inactive'}</span>
      </div>
    );
  }
  const isSuper = u.role === 'super_admin';
  return (
    <form action={action} className="grid grid-cols-1 items-end gap-2 border-b border-slate-100 py-3 sm:grid-cols-[1fr_1fr_10rem_6rem_auto] dark:border-slate-800">
      <input type="hidden" name="id" value={u.id} />
      <label><span className="label text-xs">Name</span><input name="full_name" defaultValue={u.full_name} className="input" /></label>
      <div className="text-sm text-slate-500 sm:pb-2">{u.email}</div>
      {isSuper ? (
        <>
          <input type="hidden" name="role" value="super_admin" /><input type="hidden" name="active" value="on" />
          <div className="text-sm font-medium sm:pb-2">{ROLE_LABEL.super_admin}</div><div className="text-xs text-slate-500 sm:pb-2">always active</div>
        </>
      ) : (
        <>
          <label><span className="label text-xs">Role</span>
            <select name="role" defaultValue={u.role} className="input">
              {(['admin', 'data_entry', 'viewer', 'dispatch'] as const).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 sm:pb-2"><input type="checkbox" name="active" defaultChecked={u.active} /> Active</label>
        </>
      )}
      <div className="flex items-center gap-2"><button className="btn" disabled={pending}>Save</button><Msg s={s} /></div>
    </form>
  );
}

export function SettingsForm({ settings }: { settings: { key: string; value: number; description: string | null }[] }) {
  const [s, action, pending] = useActionState(saveSettings, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {settings.map((x) => (
          <label key={x.key}><span className="label">{x.description ?? x.key}</span><input name={`s:${x.key}`} defaultValue={x.value} inputMode="decimal" className="input" /></label>
        ))}
      </div>
      <div className="flex items-center gap-3"><button className="btn" disabled={pending}>{pending ? 'Saving and re-checking flags…' : 'Save'}</button><Msg s={s} /></div>
    </form>
  );
}

export function FxRow({ month, rate, source, canEdit }: { month: string; rate: number; source: string | null; canEdit: boolean }) {
  const [s, action, pending] = useActionState(setFxRate, null);
  // ROLE-01 AC4: only the super admin overrides a month; admins see the rates
  if (!canEdit) {
    return (
      <div className="flex flex-wrap items-center gap-2 py-1 text-sm">
        <span className="w-24">{monthLabel(month)}</span><span className="w-28 tabular-nums">₹{Number(rate).toFixed(2)}</span>
        <span className="w-20 text-xs text-slate-500">{source ?? 'carried over'}</span>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 py-1">
      <input type="hidden" name="month" value={month} />
      <span className="w-24 text-sm">{monthLabel(month)}</span>
      <input name="rate" defaultValue={source === 'manual' ? rate : ''} placeholder={String(Number(rate).toFixed(2))} inputMode="decimal" className="input w-28" />
      <span className="w-20 text-xs text-slate-500">{source ?? 'carried over'}</span>
      <button className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={pending}>Set</button>
      <Msg s={s} />
    </form>
  );
}

export function AcknowledgeForm({ periods }: { periods: { month: string }[] }) {
  const [s, action, pending] = useActionState(acknowledgeBefore, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label><span className="label">Flags from before</span>
        <select name="month" className="input w-40">{periods.map((p) => <option key={p.month} value={p.month}>{monthLabel(p.month)}</option>)}</select>
      </label>
      <label><span className="label">Type</span>
        <select name="rule" className="input w-56"><option value="">All types</option>{Object.entries(RULE_LABELS).filter(([k]) => k !== 'settled_month_edit').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </label>
      <button className="btn" disabled={pending}>Mark as seen</button>
      <Msg s={s} />
    </form>
  );
}

export function RateCardForm({ p }: { p: { id: number; agreed_courier_per_unit: number | null; agreed_courier_currency: string; agreed_courier_from: string | null } }) {
  const [s, action, pending] = useActionState(updateRateCard, null);
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-1">
      <input type="hidden" name="id" value={p.id} />
      <input name="rate" defaultValue={p.agreed_courier_per_unit ?? ''} inputMode="decimal" className="input w-20 py-1 text-right" aria-label="Agreed courier per unit" />
      <select name="currency" defaultValue={p.agreed_courier_currency} className="input w-20 py-1"><option>INR</option><option>GBP</option></select>
      <input name="from" type="month" defaultValue={p.agreed_courier_from?.slice(0, 7) ?? ''} className="input w-36 py-1" aria-label="Applies from month" />
      <button className="btn-ghost py-1" disabled={pending}>Save</button>
      <Msg s={s} />
    </form>
  );
}

export function VatRow({ c }: { c: { code: string; name: string; default_vat_pct: number; vat_scheme: string | null } }) {
  const [s, action, pending] = useActionState(updateVat, null);
  return (
    <form action={action} className="grid grid-cols-1 items-end gap-2 border-b border-slate-100 py-3 sm:grid-cols-[1fr_6rem_10rem_12rem_auto] dark:border-slate-800">
      <input type="hidden" name="code" value={c.code} />
      <div><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.code}</div></div>
      <label><span className="label text-xs">Default VAT (%)</span><input name="vat" defaultValue={Number(c.default_vat_pct)} inputMode="decimal" className="input text-right" /></label>
      <label><span className="label text-xs">Scheme, e.g. Flat Rate VAT</span><input name="scheme" defaultValue={c.vat_scheme ?? ''} className="input" /></label>
      <div className="text-sm text-slate-600 sm:pb-2 dark:text-slate-300">{Number(c.default_vat_pct)}%{c.vat_scheme ? ` ${c.vat_scheme}` : ' VAT'}</div>
      <div className="flex items-center gap-2"><button className="btn" disabled={pending}>Save</button><Msg s={s} /></div>
    </form>
  );
}

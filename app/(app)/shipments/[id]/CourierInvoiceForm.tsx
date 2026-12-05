'use client';
import { useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { uploadInvoiceFile } from '@/lib/invoiceUpload';
import { addCourierInvoice } from '../actions';

type Box = { id: number; label: string; sent: string | null; covered: boolean };

/** SUP-03 AC1: upload the courier's bill and tick the boxes it covers (one bill can cover several boxes sent together). */
export function CourierInvoiceForm({ box, others, vendorId, currency, company, today, couriers = [] }: {
  box: Box; others: Box[]; vendorId: number | null; currency: 'INR' | 'GBP'; company: string; today: string; couriers?: string[];
}) {
  const [v, setV] = useState({ invoiceNo: '', invoiceDate: today, amount: '', courier: '', notes: '', currency });
  const [ticked, setTicked] = useState<number[]>([box.id]);
  const [file, setFile] = useState<File | null>(null);
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    setS(null);
    try {
      if (!file) { setS({ error: 'Attach the courier invoice (PDF or photo).' }); return; }
      const up = await uploadInvoiceFile(file, company || 'courier', v.invoiceDate || today);
      const r = await addCourierInvoice({ ...v, boxes: ticked, vendorId, file: { path: up.path, name: up.name } });
      setS(r);
      if (r.ok) { setV({ ...v, invoiceNo: '', amount: '', notes: '' }); setFile(null); }
    } catch (e) { setS({ error: (e as Error).message }); }
  });
  const all = [box, ...others];
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <label><span className="label text-xs">Courier invoice no. *</span><input className="input" value={v.invoiceNo} onChange={(e) => setV({ ...v, invoiceNo: e.target.value })} /></label>
        <label><span className="label text-xs">Invoice date *</span><input type="date" className="input" value={v.invoiceDate} max={today} onChange={(e) => setV({ ...v, invoiceDate: e.target.value })} /></label>
        <label><span className="label text-xs">Amount on the bill *</span><input className="input text-right" inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} /></label>
        <label><span className="label text-xs">Currency</span>
          <select className="input" value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value as 'INR' | 'GBP' })}><option value="INR">₹ INR</option><option value="GBP">£ GBP</option></select></label>
        <label><span className="label text-xs">Courier</span><input className="input" list="courier-names" value={v.courier} onChange={(e) => setV({ ...v, courier: e.target.value })} placeholder="e.g. DHL" />
          <datalist id="courier-names">{couriers.map((c) => <option key={c} value={c} />)}</datalist></label>
        <label><span className="label text-xs">Courier invoice file *</span><input type="file" accept="application/pdf,image/*" className="input py-1.5 text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      </div>
      <fieldset>
        <legend className="label text-xs">Boxes this bill covers</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {all.map((b) => (
            <label key={b.id} className="flex items-center gap-1.5">
              <input type="checkbox" checked={ticked.includes(b.id)} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, b.id] : t.filter((x) => x !== b.id)))} />
              {b.label}{b.sent ? <span className="text-slate-500"> · sent {b.sent}</span> : null}{b.covered ? <span className="text-slate-500"> · has a bill</span> : null}
            </label>
          ))}
        </div>
      </fieldset>
      <input className="input" placeholder="Notes (optional)" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      <div className="flex items-center gap-3">
        <button type="button" className="btn" onClick={save} disabled={pending}>{pending ? 'Saving…' : 'Save courier invoice'}</button>
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
      </div>
    </div>
  );
}

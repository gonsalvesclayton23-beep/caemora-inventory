'use client';
import { useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { uploadSupplierFile } from '@/lib/invoiceUpload';
import { DOC_TYPES } from '@/lib/suppliers';
import { addSupplierDocument, deleteSupplierDocument } from './actions';

/** SUP-13 AC3: upload a supplier's paperwork (contract, rate card, licence…) with an optional expiry date. */
export function DocumentForm({ vendorId }: { vendorId: number }) {
  const blank = { docType: 'contract', title: '', validUntil: '', notes: '' };
  const [v, setV] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState(0);
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    setS(null);
    try {
      if (!file) { setS({ error: 'Choose the file (PDF or photo).' }); return; }
      if (!v.title.trim()) { setS({ error: 'Give the document a name.' }); return; }
      const up = await uploadSupplierFile(file, vendorId);
      const r = await addSupplierDocument({ vendorId, ...v, file: { path: up.path, name: up.name } });
      setS(r);
      if (r.ok) { setV(blank); setFile(null); setKey((k) => k + 1); }
    } catch (e) { setS({ error: (e as Error).message }); }
  });
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <label><span className="label text-xs">Kind</span>
          <select className="input" value={v.docType} onChange={(e) => setV({ ...v, docType: e.target.value })}>{DOC_TYPES.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select></label>
        <label className="lg:col-span-2"><span className="label text-xs">Name *</span>
          <input className="input" value={v.title} placeholder="e.g. Krystal rate card 2027" onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
        <label><span className="label text-xs">Valid until (optional)</span>
          <input className="input" type="date" value={v.validUntil} onChange={(e) => setV({ ...v, validUntil: e.target.value })} /></label>
        <label><span className="label text-xs">File *</span>
          <input key={key} className="input" type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <label className="sm:col-span-2 lg:col-span-5"><span className="label text-xs">Notes</span>
          <input className="input" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending} onClick={save}>{pending ? 'Uploading…' : 'Upload document'}</button>
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
      </div>
    </div>
  );
}

/** SUP-13 AC3: admins only. */
export function DeleteDocument({ id }: { id: number }) {
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  return (
    <span>
      <button type="button" className="text-xs text-red-600 hover:underline" disabled={pending}
        onClick={() => { if (confirm('Delete this document?')) start(async () => setS(await deleteSupplierDocument(id))); }}>{pending ? 'Deleting…' : 'Delete'}</button>
      {s?.error && <span className="ml-1 text-xs text-red-600">{s.error}</span>}
    </span>
  );
}

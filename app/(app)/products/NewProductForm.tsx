'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createCatalogueProduct } from './actions';

/** PRD-11 AC2: add a product to the catalogue (admins and the India team). It gets its CAE ID; near-duplicates are refused. */
export function NewProductForm({ companies }: { companies: { code: string; name: string }[] }) {
  const router = useRouter();
  const blank = { parent: '', name: '', company: companies[0]?.code ?? '', fnsku: '', asin: '', sku: '' };
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(blank);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <button type="button" className="btn" onClick={() => { setOpen(true); setMsg(null); }}>+ New product</button>;
  const save = () => start(async () => {
    const r = await createCatalogueProduct(v);
    if (r.error || !r.product) { setMsg({ error: r.error ?? 'Could not create the product.' }); return; }
    setMsg({ ok: `${r.product.name} added as ${r.product.cae_code}.` });
    setV(blank);
    router.refresh();
  });
  return (
    <div className="card w-full space-y-2">
      <h2 className="font-medium">New product</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label><span className="label text-xs">Parent (brand / range, optional)</span>
          <input className="input" value={v.parent} onChange={(e) => setV({ ...v, parent: e.target.value })} /></label>
        <label className="lg:col-span-2"><span className="label text-xs">Product name (child) *</span>
          <input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
        <label><span className="label text-xs">Company (for the FNSKU/ASIN)</span>
          <select className="input" value={v.company} onChange={(e) => setV({ ...v, company: e.target.value })}>
            {companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select></label>
        <label><span className="label text-xs">FNSKU (optional)</span>
          <input className="input uppercase" value={v.fnsku} onChange={(e) => setV({ ...v, fnsku: e.target.value })} /></label>
        <label><span className="label text-xs">ASIN (optional)</span>
          <input className="input uppercase" value={v.asin} onChange={(e) => setV({ ...v, asin: e.target.value })} /></label>
        <label><span className="label text-xs">Amazon SKU (optional)</span>
          <input className="input" value={v.sku} onChange={(e) => setV({ ...v, sku: e.target.value })} /></label>
      </div>
      <p className="text-xs text-slate-500">It gets the next CAE ID (e.g. CAE-00048). A name, FNSKU or ASIN that matches a product already in the catalogue is refused.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending} onClick={save}>{pending ? 'Adding…' : 'Add product'}</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Close</button>
        {msg?.error && <span className="text-sm text-red-600">{msg.error}</span>}
        {msg?.ok && <span className="text-sm text-emerald-600">{msg.ok}</span>}
      </div>
    </div>
  );
}

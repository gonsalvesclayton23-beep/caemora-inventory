'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createCatalogueProduct } from './actions';
import { blankProduct, NewProductFields } from '@/components/NewProductFields';

/** PRD-11 AC2: add a product to the catalogue (admins and the India team). It gets its CAE ID; near-duplicates are refused.
 *  PRD-16: product cost and courier per unit are required. PRD-17: other platforms' SKUs are optional. */
export function NewProductForm({ companies }: { companies: { code: string; name: string }[] }) {
  const router = useRouter();
  const blank = () => blankProduct(companies[0]?.code ?? '');
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(blank);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <button type="button" className="btn" onClick={() => { setOpen(true); setMsg(null); }}>+ New product</button>;
  const save = () => start(async () => {
    const r = await createCatalogueProduct(v);
    if (r.error || !r.product) { setMsg({ error: r.error ?? 'Could not create the product.' }); return; }
    setMsg({ ok: `${r.product.name} added as ${r.product.cae_code}.` });
    setV(blank());
    router.refresh();
  });
  return (
    <div className="card w-full space-y-2">
      <h2 className="font-medium">New product</h2>
      <NewProductFields v={v} set={setV} companies={companies} />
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

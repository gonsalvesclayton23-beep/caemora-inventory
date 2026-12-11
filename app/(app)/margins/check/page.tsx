import Link from 'next/link';
import { getProfile, isAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { ProductForm } from '../ProductForm';
import { marginSettings, productValues, todaysRate } from '../data';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Check a margin' };

/**
 * MRG-26: work out a product's margin on every platform before it goes anywhere. Nothing is saved and it needn't be in the
 * catalogue. Only when a platform reaches the ROI target can an admin add it to the catalogue and save it as a margin line.
 */
export default async function CheckMargin({ searchParams }: { searchParams: Promise<{ company?: string; name?: string }> }) {
  const sp = await searchParams;
  const [me, { companies }, { settings }, fx] = await Promise.all([getProfile(), referenceData(), marginSettings(), todaysRate()]);
  const companyCode = companies.some((c) => c.code === sp.company?.toUpperCase()) ? sp.company!.toUpperCase() : companies[0]?.code ?? 'CMR';
  const initial = productValues({
    id: undefined, product_id: null, name: sp.name ?? '', asin: null, fnsku: null, owner: me.full_name, notes: null,
    product_cost: null, product_cost_currency: 'INR', courier_cost: null, courier_currency: 'INR',
    fx_rate: fx.rate, fx_rate_date: fx.date, fx_source: fx.source,
  }, [], settings, companyCode);
  delete initial.id;
  return (
    <div className="space-y-4">
      <Link href="/margins" className="text-sm text-slate-500 hover:underline">← Product margins</Link>
      <h1 className="text-2xl font-semibold">Check a margin</h1>
      <p className="text-sm text-slate-500">
        Try a product before it goes anywhere: enter its cost, courier and a price for each platform to see the profit and ROI.
        Nothing is saved and it doesn&apos;t need to be in the catalogue. If a platform reaches your {settings.roiTargetPct}% ROI target,
        {isAdmin(me) ? ' you can then add it to the catalogue and save it as a margin line in one step.' : ' an admin can add it to the catalogue.'}
      </p>
      <form className="flex flex-wrap items-end gap-2">
        {sp.name && <input type="hidden" name="name" value={sp.name} />}
        <label><span className="label">Usual company (sets the tax)</span>
          <select name="company" defaultValue={companyCode} className="input w-52">{companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
        </label>
        <button className="btn-ghost border border-slate-300 dark:border-slate-700">Change company</button>
      </form>
      <ProductForm key={companyCode} mode="check" initial={initial} companies={companies} settings={settings} canEdit isAdminUser={isAdmin(me)} />
    </div>
  );
}

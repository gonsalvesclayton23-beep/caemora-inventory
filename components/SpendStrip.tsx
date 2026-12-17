import { money } from '@/lib/format';
import type { Spend3 } from '@/lib/spend';

/**
 * PUR-20 / REC-13: the month at a glance: bought in ₹, bought in £, paid and left to pay (₹ and £ apart), and a plain verdict:
 * "All paid: nothing outstanding" in green, or what is still owed in red.
 */
export function SpendStrip({ title, spend, note }: { title: string; spend: { INR: Spend3; GBP: Spend3; allPaid: boolean }; note?: string }) {
  const both = (k: keyof Spend3) => {
    const parts = [spend.INR[k] || !spend.GBP[k] ? money(spend.INR[k], 'INR') : null, spend.GBP[k] ? money(spend.GBP[k], 'GBP') : null].filter(Boolean);
    return parts.join(' + ');
  };
  const nothing = !spend.INR.bought && !spend.GBP.bought;
  return (
    <section aria-label={title} className="card space-y-3 border-l-4 border-l-indigo-500">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {nothing ? <span className="text-sm text-slate-500">Nothing bought</span>
          : spend.allPaid
            ? <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">✓ All paid: nothing outstanding</span>
            : <span className="rounded-full bg-red-100 px-3 py-0.5 text-sm font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">Still to pay: {both('left')}</span>}
      </div>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile label="Bought in rupees" value={money(spend.INR.bought, 'INR')} />
        <Tile label="Bought in pounds" value={money(spend.GBP.bought, 'GBP')} />
        <Tile label="Paid" value={both('paid')} tone="text-emerald-700 dark:text-emerald-400" />
        <Tile label="Left to pay" value={both('left')} tone={spend.allPaid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'} />
      </dl>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </section>
  );
}

function Tile({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-900">
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`text-xl font-semibold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

// MRG-22: the margin line as a calculator: what the display shows, the quick price buttons and the receipt.
// Only presentation: every figure comes from the existing calculations (lib/margin.ts).
import { breakdown, computeMargin, landedParts, workingText, entryInput, gbp, pct, type ComparisonRow, type MarginSettings, type PlatformEntry, type ProductCosts } from './margin';

/** The green display: profit per unit, ROI, landed and final cost, and the status. */
export function displayState(r: ComparisonRow, landed: number) {
  if (r.state !== 'priced' || !r.result) {
    return { profit: '—', roi: 'Enter a selling price', landed: gbp(landed), final: '—', status: 'Not priced', tone: 'grey' as const };
  }
  // red when below the ROI target, or whenever profit or ROI is negative (even before a cost is entered)
  const below = r.status.tone === 'red' || r.result.profit < 0 || (r.result.roi != null && r.result.roi < 0);
  const status = [r.status.label, r.best ? 'Best return' : null, r.feesNotSetUp ? 'Fees not set up' : null].filter(Boolean).join(' · ');
  return {
    profit: gbp(r.result.profit), roi: `ROI ${pct(r.result.roi)}`, landed: gbp(landed), final: gbp(r.result.finalCost),
    status, tone: below ? ('red' as const) : r.status.tone === 'green' ? ('green' as const) : ('grey' as const),
  };
}

/** −10p / +10p: never below £0. */
export function nudgePrice(price: string, delta: number): string {
  const p = Number(price) || 0;
  return Math.max(0, Math.round((p + delta) * 100) / 100).toFixed(2);
}

/** Round .99: the same pound, ending in 99p (£8.42 → £8.99; £9.00 → £9.99). */
export function roundTo99(price: string): string {
  const p = Number(price) || 0;
  return (Math.floor(p + 1e-9) + 0.99).toFixed(2);
}

export interface ReceiptLine { label: string; pct?: number; amount?: number; text: string; kind: 'cost' | 'part' | 'vat' | 'total' | 'price' | 'profit' | 'roi';
  /** MRG-31: how the line is worked out, e.g. "1% of £10.00 selling price = £0.10" */
  working?: string }

/** The receipt: landed cost, every fee (VAT on its own line), final cost, selling price, profit and ROI. */
export function receiptLines(costs: ProductCosts, e: PlatformEntry, s: MarginSettings): ReceiptLine[] {
  const i = entryInput(costs, e);
  const m = computeMargin(i, s);
  return [
    { label: 'Landed cost', amount: m.landed, text: gbp(m.landed), kind: 'cost', working: 'product cost + courier to the UK' },
    // MRG-31: the landed cost's parts, and every fee with what its % is taken of
    ...landedParts(i).map((p) => ({ label: p.label, amount: p.amount, text: gbp(p.amount), kind: 'part' as const, working: p.text })),
    ...breakdown(i, s).map((l) => ({ ...l, text: gbp(l.amount), working: workingText(l), kind: l.label.startsWith('VAT on') ? ('vat' as const) : ('cost' as const) })),
    { label: 'Final cost', amount: m.finalCost, text: gbp(m.finalCost), kind: 'total', working: 'landed cost + every line above' },
    { label: 'Selling price', amount: i.sellingPrice, text: gbp(i.sellingPrice), kind: 'price' },
    { label: 'PROFIT', amount: m.profit, text: gbp(m.profit), kind: 'profit', working: `${gbp(i.sellingPrice)} selling price − ${gbp(m.finalCost)} final cost` },
    { label: 'ROI', text: pct(m.roi), kind: 'roi', working: m.roi == null ? 'needs a landed cost' : `${gbp(m.profit)} profit ÷ ${gbp(m.landed)} landed cost` },
  ];
}

/**
 * MRG-26: the verdict of a margin check. A platform "reaches the target" when its ROI is at least the target; only then is
 * adding the product to the catalogue offered.
 */
export function marginVerdict(rows: ComparisonRow[], targetPct: number): { meets: boolean; text: string } {
  const priced = rows.filter((r) => r.state === 'priced' && r.result);
  if (!priced.length) return { meets: false, text: 'Enter a selling price on at least one platform to see the margin.' };
  const withRoi = priced.filter((r) => r.result!.roi != null && Number.isFinite(r.result!.roi));
  const best = withRoi.slice().sort((a, b) => b.result!.roi! - a.result!.roi!)[0];
  const bestText = best ? ` (best: ${best.label} ${pct(best.result!.roi)})` : '';
  const hits = withRoi.filter((r) => r.result!.roi! >= targetPct).map((r) => r.label);
  if (!hits.length) return { meets: false, text: `No platform reaches your ${targetPct}% ROI target${bestText}. Nothing has been saved; change the prices to try again, or leave this page.` };
  const list = hits.length === 1 ? hits[0] : `${hits.slice(0, -1).join(', ')} and ${hits.at(-1)}`;
  return { meets: true, text: `${list} ${hits.length === 1 ? 'reaches' : 'reach'} your ${targetPct}% ROI target${bestText}.` };
}

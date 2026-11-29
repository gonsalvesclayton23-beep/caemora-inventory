// DSP-01..DSP-03: daily MFN dispatch (one total a day, all accounts and platforms) and what a Dispatch login may open.

export function validateOrders(v: string): string | null {
  return /^[0-9]+$/.test((v ?? '').trim()) ? null : 'Enter the number of orders dispatched, 0 or more';
}

/** A Dispatch login can open only these pages (and nothing under other paths). */
export const DISPATCH_ALLOWED_PATHS = ['/', '/dispatch', '/account'] as const;
export const dispatchMayOpen = (path: string) =>
  path === '/' || DISPATCH_ALLOWED_PATHS.some((p) => p !== '/' && (path === p || path.startsWith(`${p}/`)));

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export interface DispatchDay { day: string; orders: number | null; note: string | null }

/** DSP-02: the last 30 days ending today; a day with no entry is a gap (null), not 0. */
export function dispatchSeries(rows: { day: string; orders: number; note: string | null }[], today: string): DispatchDay[] {
  const by = new Map(rows.map((r) => [r.day.slice(0, 10), r]));
  return Array.from({ length: 30 }, (_, i) => {
    const day = addDays(today, i - 29);
    const r = by.get(day);
    return { day, orders: r ? Number(r.orders) : null, note: r?.note ?? null };
  });
}

/** DSP-03: dispatch days before today (from the tracking start) with nothing entered. Same rule as refresh_dispatch_flags(). */
export function missingDispatchDays(today: string, dispatchDays: number[], entered: string[], from: string): string[] {
  const out: string[] = [];
  for (let d = from; d < today; d = addDays(d, 1)) {
    if (dispatchDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay()) && !entered.includes(d)) out.push(d);
  }
  return out;
}

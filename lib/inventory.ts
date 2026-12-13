// INV-01..INV-06: home stock at 2 Copperfield Crescent: labels, status, the weekly count schedule and the reorder export.

export interface InventoryRow {
  name: string; cae_code?: string | null; parent_name?: string | null; stock: number | null; counted: number | null; counted_on: string | null; received_since: number;
  reorder_level: number | null; reorder_qty: number | null; on_order_ref: string | null;
  on_order_date?: string | null; on_order_by_name?: string | null; owner_name?: string | null;
}

const longDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayName = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

/** OK, Reorder (red), On order, or Not counted. At or below the level is Reorder; no level never is. */
export function statusOf(r: InventoryRow): { key: 'ok' | 'reorder' | 'on_order' | 'not_counted'; label: string; tone: 'green' | 'red' | 'amber' | 'grey' } {
  if (r.counted == null) return { key: 'not_counted', label: 'Not counted', tone: 'grey' };
  if (r.reorder_level != null && r.stock != null && r.stock <= r.reorder_level) {
    return r.on_order_ref ? { key: 'on_order', label: 'On order', tone: 'amber' } : { key: 'reorder', label: 'Reorder', tone: 'red' };
  }
  return { key: 'ok', label: 'OK', tone: 'green' };
}

/** INV-01 AC2/AC3: "130 (counted 100 on 29 Nov 2026, +30 received since)" or "Not counted yet". */
export function stockText(r: InventoryRow): string {
  if (r.stock == null) return 'Not counted yet';
  const since = r.received_since ? `${r.received_since > 0 ? '+' : '−'}${Math.abs(r.received_since)} received` : '';
  if (r.counted == null) return `${r.stock} (not counted yet${since ? `, ${since}` : ''})`;
  return since ? `${r.stock} (counted ${r.counted} on ${longDate(r.counted_on!)}, ${since} since)` : String(r.stock);
}

export function againstExpected(counted: number, expected: number | null): string {
  if (expected == null) return '';
  const d = counted - expected;
  return d === 0 ? 'as expected' : `${d > 0 ? '+' : '−'}${Math.abs(d)} against expected`;
}

/** INV-02 AC5: whole units, 0 or more; empty = not in this count. */
export function validateCount(v: string): string | null {
  const s = (v ?? '').trim();
  if (s === '') return null;
  return /^[0-9]+$/.test(s) ? null : 'Enter a number of units, 0 or more';
}

export const reorderText = (qty: number | null) => (qty == null ? 'No reorder quantity set' : `Order ${qty}`);

export function filterInventory<T extends InventoryRow>(rows: T[], f: { q?: string | null; status?: string | null }): T[] {
  const q = (f.q ?? '').trim().toLowerCase();
  // INV-09: the CAE ID and parent can be searched too
  const hit = (r: T) => [r.name, r.cae_code, r.parent_name].some((x) => (x ?? '').toLowerCase().includes(q));
  return rows.filter((r) => (!q || hit(r)) && (!f.status || statusOf(r).key === f.status));
}

/**
 * INV-12 then INV-11: products at Reorder (urgent) first, then never counted, then the rest with the
 * oldest count first so it gets recounted; within each, the oldest count first, the same date in CAE ID order.
 * Returns a new list.
 */
export function sortForRecount<T extends InventoryRow>(rows: T[]): T[] {
  const group = (r: T) => { const k = statusOf(r).key; return k === 'reorder' ? 0 : k === 'not_counted' ? 1 : 2; };
  const when = (r: T) => (r.counted == null || !r.counted_on ? '' : r.counted_on.slice(0, 10));
  return [...rows].sort((a, b) => group(a) - group(b) || when(a).localeCompare(when(b)) || (a.cae_code ?? '').localeCompare(b.cae_code ?? '') || a.name.localeCompare(b.name));
}

export const COUNT_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/**
 * INV-04: the weekly count. The count is due on the count day; a count in the 7 days up to it (or any later) covers it.
 * Same rule as refresh_count_overdue() in the database.
 */
export function countSchedule(today: string, countDay: number, lastCountedOn: string | null) {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const due = addDays(today, -((dow - countDay + 7) % 7));
  const covered = lastCountedOn != null && lastCountedOn >= addDays(due, -6);
  if (covered) { const next = addDays(due, 7); return { state: 'ok' as const, due: next, label: `Next count due ${dayName(next)} ${longDate(next)}` }; }
  if (today === due) return { state: 'due_today' as const, due, label: 'Count due today' };
  return { state: 'overdue' as const, due, label: `Stock count overdue: due ${dayName(due)} ${longDate(due)}` };
}

export const REORDER_EXPORT_COLUMNS = ['product', 'stock', 'reorder_level', 'order_qty', 'last_counted', 'last_supplier', 'last_price', 'last_price_currency', 'on_order_ref', 'on_order_date', 'action'] as const;

/** INV-08 AC2: what to do next: who to contact to reorder (the product owner), who ordered it, or nothing. */
export function reorderAction(r: InventoryRow): { text: string; tone: 'red' | 'amber' | 'grey' } {
  const st = statusOf(r).key;
  if (st === 'reorder') return r.owner_name ? { text: `Contact for reorder: ${r.owner_name}`, tone: 'red' } : { text: 'No product owner set', tone: 'amber' };
  if (st === 'on_order') return { text: `Ordered${r.on_order_by_name ? ` by ${r.on_order_by_name}` : ''}${r.on_order_date ? `, ${longDate(r.on_order_date)}` : ''}${r.on_order_ref ? ` (ref ${r.on_order_ref})` : ''}`, tone: 'grey' };
  return { text: '', tone: 'grey' };
}

// ---------------------------------------------------------------- INV-13: an Inventory page that is easy to read

type SummaryRow = InventoryRow & { counted_at?: string | null; counted_by_name?: string | null };

/** INV-13 AC1/AC2: the tiles at the top, and the latest count overall (date, time, who). */
export function inventorySummary(rows: SummaryRow[]) {
  let units = 0, reorder = 0, onOrder = 0, notCounted = 0;
  let last: { on: string; at: string | null; by: string | null } | null = null;
  for (const r of rows) {
    if (r.stock != null) units += r.stock;
    const k = statusOf(r).key;
    if (k === 'reorder') reorder++; else if (k === 'on_order') onOrder++; else if (k === 'not_counted') notCounted++;
    if (r.counted_on && (!last || `${r.counted_on}|${r.counted_at ?? ''}` > `${last.on}|${last.at ?? ''}`))
      last = { on: r.counted_on.slice(0, 10), at: r.counted_at ?? null, by: r.counted_by_name ?? null };
  }
  return { units, products: rows.length, reorder, onOrder, notCounted, last };
}

/** INV-13 AC2: the time a count was saved, UK time ("14:05"). */
export const countTime = (at: string | null | undefined) =>
  at ? new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : null;

/** INV-13 AC2: how long ago the last count was: green up to a week, amber up to a month, red after (or never). */
export function countAge(countedOn: string | null, today: string): { label: string; tone: 'green' | 'amber' | 'red' } {
  if (!countedOn) return { label: 'never counted', tone: 'red' };
  const d = Math.round((Date.parse(today) - Date.parse(countedOn.slice(0, 10))) / 86400000);
  const label = d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
  return { label, tone: d <= 7 ? 'green' : d <= 31 ? 'amber' : 'red' };
}

/** INV-13 AC3: the stock as one number, and how it is made up. */
export function stockParts(r: InventoryRow): { main: number | null; detail: string | null } {
  if (r.stock == null) return { main: null, detail: 'Not counted yet' };
  const rs = r.received_since;
  if (r.counted == null) return { main: r.stock, detail: `${rs} received, not counted yet` };
  if (!rs) return { main: r.stock, detail: null };
  return { main: r.stock, detail: rs > 0 ? `${r.counted} counted + ${rs} received since` : `${r.counted} counted − ${Math.abs(rs)} corrected since` };
}

/** INV-13 AC4 */
export const reorderAtText = (r: InventoryRow) =>
  r.reorder_level == null ? 'No reorder level' : `Reorder at ${r.reorder_level}${r.reorder_qty != null ? ` · order ${r.reorder_qty}` : ''}`;

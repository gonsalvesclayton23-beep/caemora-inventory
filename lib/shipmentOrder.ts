// SHP-16 (22 Dec 2026): the Shipments page lists boxes by when their purchase was entered, newest first (not the date sent).

type Box = { id: number; created_at?: string | null; purchase_lines: { purchase_line?: { created_at: string | null } | null }[] };

/** When the box's purchase was entered: the newest purchase line in it (a box with none yet: when the box was made). */
export function purchasedAt(s: Box): string | null {
  const times = s.purchase_lines.map((l) => l.purchase_line?.created_at).filter((t): t is string => !!t);
  return times.length ? times.reduce((a, b) => (a > b ? a : b)) : s.created_at ?? null;
}

/** Newest purchase first; the same time: the newer box first. */
export function byPurchaseNewestFirst<T extends Box>(boxes: T[]): T[] {
  return boxes.map((b) => ({ b, t: purchasedAt(b) ?? '' }))
    .sort((x, y) => (x.t < y.t ? 1 : x.t > y.t ? -1 : y.b.id - x.b.id)).map((x) => x.b);
}

/** "14 Dec 2026, 18:20" in UK time. */
export function purchasedLabel(iso: string | null): string {
  if (!iso) return 'not recorded';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}`;
}

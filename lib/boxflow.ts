// PUR-09: a purchase is entered as a box. The next box number for a company is one more than its highest plain number.
export function nextBoxNo(boxNos: (string | null)[]): string {
  const nums = boxNos.map((b) => (b && /^\s*\d+\s*$/.test(b) ? Number(b) : 0));
  return String(Math.max(0, ...nums) + 1);
}

/** SHP-10: a box name can be used once a month, across all companies. The next number for each month that has boxes
 *  (a month with none starts at 1), and the names already used, keyed by month (YYYY-MM-01). */
export function boxNosByMonth(boxes: { period_month: string; box_no: string | null }[]): Record<string, string> {
  const by = new Map<string, (string | null)[]>();
  for (const b of boxes) by.set(b.period_month, [...(by.get(b.period_month) ?? []), b.box_no]);
  return Object.fromEntries([...by].map(([m, nos]) => [m, nextBoxNo(nos)]));
}

/** SHP-10 AC1: the same name in the same month is refused (capitals and spaces don't make it different). */
export function boxNameTaken(name: string, month: string, boxes: { period_month: string; box_no: string | null }[]): boolean {
  const n = name.trim().toLowerCase();
  return !!n && boxes.some((b) => b.period_month === month && (b.box_no ?? '').trim().toLowerCase() === n);
}

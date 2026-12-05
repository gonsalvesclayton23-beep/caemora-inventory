/** DSH-08 AC3: the pieces of a line through monthly figures; a month not entered breaks the line (a gap, not £0). */
export function linePath(values: (number | null)[], x: (i: number) => number, y: (v: number) => number): string[] {
  const segs: string[] = [];
  let cur = '';
  values.forEach((v, i) => {
    if (v == null) { if (cur) segs.push(cur); cur = ''; return; }
    cur += `${cur ? 'L' : 'M'}${Math.round(x(i) * 10) / 10},${Math.round(y(v) * 10) / 10}`;
  });
  if (cur) segs.push(cur);
  return segs;
}

// PUR-09: a purchase is entered as a box. The next box number for a company is one more than its highest plain number.
export function nextBoxNo(boxNos: (string | null)[]): string {
  const nums = boxNos.map((b) => (b && /^\s*\d+\s*$/.test(b) ? Number(b) : 0));
  return String(Math.max(0, ...nums) + 1);
}

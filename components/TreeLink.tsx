/** PRD-28: process-map style connector lines from a parent product to its variants. The cell holding it must be `relative`
 *  and start its content after the lines (pl-12). Lines meet at `at` (the middle of the first line of the cell's content). */
// PAY-12 (23 Dec 2026): the same lines in sky blue link one payment to the boxes it paid (amber stays for variants)
export type TreeTone = 'amber' | 'sky';
const LINES: Record<TreeTone, string> = { amber: 'pointer-events-none absolute bg-amber-400 dark:bg-amber-600', sky: 'pointer-events-none absolute bg-sky-500 dark:bg-sky-400' };
const ARROW: Record<TreeTone, string> = { amber: 'text-amber-500', sky: 'text-sky-500 dark:text-sky-400' };

/** On the parent's row, when its variants are open: a dot at the parent and a line running down to them. */
export function TreeStart({ at = 18, tone = 'amber' }: { at?: number; tone?: TreeTone }) {
  const LINE = LINES[tone];
  return <span aria-hidden="true" data-tree="start">
    <span className={`${LINE} left-[13px] h-2.5 w-2.5 -translate-y-1/2 rounded-full`} style={{ top: at }} />
    <span className={`${LINE} left-[17px] -bottom-px w-0.5`} style={{ top: at }} />
  </span>;
}

/** On a variant's row: the line coming down from the parent (stopping here on the last variant), a branch across, and an arrow. */
export function TreeBranch({ last, at = 18, tone = 'amber' }: { last: boolean; at?: number; tone?: TreeTone }) {
  const LINE = LINES[tone];
  return <span aria-hidden="true" data-tree={last ? 'last' : 'branch'}>
    <span className={`${LINE} left-[17px] top-0 w-0.5`} style={last ? { height: at + 1 } : { bottom: -1 }} />
    <span className={`${LINE} left-[17px] h-0.5 w-5`} style={{ top: at }} />
    <svg className={`pointer-events-none absolute left-[35px] -translate-y-1/2 ${ARROW[tone]}`} style={{ top: at + 1 }} width="9" height="10" viewBox="0 0 9 10">
      <path d="M0 0 L9 5 L0 10 Z" fill="currentColor" />
    </svg>
  </span>;
}

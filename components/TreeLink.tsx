/** PRD-28: process-map style connector lines from a parent product to its variants. The cell holding it must be `relative`
 *  and start its content after the lines (pl-12). Lines meet at `at` (the middle of the first line of the cell's content). */
const LINE = 'pointer-events-none absolute bg-amber-400 dark:bg-amber-600';

/** On the parent's row, when its variants are open: a dot at the parent and a line running down to them. */
export function TreeStart({ at = 18 }: { at?: number }) {
  return <span aria-hidden="true" data-tree="start">
    <span className={`${LINE} left-[13px] h-2.5 w-2.5 -translate-y-1/2 rounded-full`} style={{ top: at }} />
    <span className={`${LINE} left-[17px] -bottom-px w-0.5`} style={{ top: at }} />
  </span>;
}

/** On a variant's row: the line coming down from the parent (stopping here on the last variant), a branch across, and an arrow. */
export function TreeBranch({ last, at = 18 }: { last: boolean; at?: number }) {
  return <span aria-hidden="true" data-tree={last ? 'last' : 'branch'}>
    <span className={`${LINE} left-[17px] top-0 w-0.5`} style={last ? { height: at + 1 } : { bottom: -1 }} />
    <span className={`${LINE} left-[17px] h-0.5 w-5`} style={{ top: at }} />
    <svg className="pointer-events-none absolute left-[35px] -translate-y-1/2 text-amber-500 dark:text-amber-500" style={{ top: at + 1 }} width="9" height="10" viewBox="0 0 9 10">
      <path d="M0 0 L9 5 L0 10 Z" fill="currentColor" />
    </svg>
  </span>;
}

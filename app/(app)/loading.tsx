// NFR-07 AC5 / NFR-09: shown straight away on every screen (the menu is already there) while the page's figures load,
// so the page appears within a second and fills in, and the app never looks frozen.
const bar = 'rounded-md bg-slate-200 dark:bg-slate-800';

export default function Loading() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading" className="animate-pulse space-y-6">
      <div className="space-y-2">
        <div className={`${bar} h-7 w-48`} />
        <div className={`${bar} h-4 w-32`} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${bar} h-20`} />)}
      </div>
      <div className={`${bar} h-56`} />
      <div className="space-y-2">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className={`${bar} h-5`} />)}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

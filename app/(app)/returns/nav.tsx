import Link from 'next/link';

/** The Returns section's own links. */
export function ReturnsNav({ here, admin }: { here: string; admin: boolean }) {
  const items = [['/returns', 'Customer returns'], ['/returns?tab=removals', 'Amazon removals'], ['/returns/fba', 'To send to FBA'], ['/returns/reasons', 'Return reasons'],
    ...(admin ? [['/returns/settings', 'Settings']] : [])];
  return (
    <nav role="tablist" className="flex flex-wrap gap-1">
      {items.map(([href, label]) => (
        <Link key={href} href={href} role="tab" aria-selected={here === href}
          className={`rounded-full px-3 py-1 text-sm ${here === href ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{label}</Link>
      ))}
    </nav>
  );
}

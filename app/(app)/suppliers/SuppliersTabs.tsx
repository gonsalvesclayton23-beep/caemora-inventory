import Link from 'next/link';

/** SUP-14: Suppliers and Supplier checks in one menu item, as two tabs (the checks are for admins only). */
export function SuppliersTabs({ active, admin }: { active: 'catalogue' | 'checks'; admin: boolean }) {
  const cls = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`;
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Suppliers">
      <Link href="/suppliers" className={cls(active === 'catalogue')}>Catalogue</Link>
      {admin && <Link href="/suppliers/checks" className={cls(active === 'checks')}>Supplier checks</Link>}
    </nav>
  );
}

import Link from 'next/link';

/** SAL-04 AC1: Sales and VAT as two tabs of the Sales menu item (VAT for those who can see money). */
export function SalesTabs({ active, money }: { active: 'sales' | 'vat'; money: boolean }) {
  const cls = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`;
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Sales">
      <Link href="/sales" className={cls(active === 'sales')}>Sales</Link>
      {money && <Link href="/sales/vat" className={cls(active === 'vat')}>VAT</Link>}
    </nav>
  );
}

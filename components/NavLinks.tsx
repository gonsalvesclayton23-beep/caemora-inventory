'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { navActive } from '@/lib/nav';

export type NavItem = { href: string; label: string; badge?: ReactNode };

/** UI-05: the menu, with the page you are on highlighted (darker indigo background, bold, white text). */
export function NavLinks({ items, variant }: { items: NavItem[]; variant: 'side' | 'menu' | 'bottom' }) {
  const pathname = usePathname() ?? '/';
  const base = variant === 'side' ? 'block rounded-lg px-3 py-2 text-sm' : variant === 'menu' ? 'block rounded px-3 py-2' : 'rounded px-2 py-1';
  return (
    <>
      {items.map((n) => {
        const on = navActive(pathname, n.href);
        return (
          <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
            className={`${base} ${on ? 'bg-indigo-600 font-semibold text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
            {n.label}{variant !== 'bottom' && n.badge}
          </Link>
        );
      })}
    </>
  );
}

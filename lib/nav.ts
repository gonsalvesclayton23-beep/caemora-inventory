// The app's name and its menu, in one place.
export const APP_NAME = 'CIMS - (Caemora Inventory Management System)';

/** who: all = everyone (not Dispatch logins); money = admin and viewer; admin = admins only; dispatch = admins, India team and Dispatch logins */
export const NAV: { href: string; label: string; who: 'all' | 'money' | 'admin' | 'dispatch' }[] = [
  { href: '/', label: 'Dashboard', who: 'all' },
  { href: '/margins', label: 'Product margins', who: 'all' },   // MRG-10: second, for everyone
  { href: '/purchases', label: 'Purchases', who: 'all' },
  { href: '/shipments', label: 'Shipments', who: 'all' },
  { href: '/inventory', label: 'Inventory', who: 'all' },
  { href: '/dispatch', label: 'Daily dispatch', who: 'dispatch' },
  { href: '/products', label: 'Products', who: 'all' },
  { href: '/flags', label: 'Flags', who: 'all' },
  { href: '/cases', label: 'Cases', who: 'all' },
  { href: '/losses', label: 'Losses', who: 'all' },
  { href: '/reconciliation', label: 'Reconciliation', who: 'money' },
  { href: '/landed-cost', label: 'Landed cost', who: 'money' },
  { href: '/audit', label: 'Audit log', who: 'admin' },
  { href: '/admin', label: 'Admin', who: 'admin' },
];

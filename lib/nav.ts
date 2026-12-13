// The app's name and its menu, in one place.
export const APP_NAME = 'CIMS - (Caemora Inventory Management System)';

/** who: all = everyone (Dispatch logins only see the pages dispatchMayOpen allows); money = admin and viewer; admin = admins only; dispatch = admins, India team and Dispatch logins */
export const NAV: { href: string; label: string; who: 'all' | 'money' | 'admin' | 'dispatch' }[] = [
  { href: '/', label: 'Dashboard', who: 'all' },
  // UI-06 (11 Dec 2026): Sales, Products catalogue and Shipments moved up, after the Dashboard; the rest keep their order
  { href: '/sales', label: 'Sales', who: 'all' },                // SAL-01: everyone, Dispatch logins too
  { href: '/products', label: 'Products catalogue', who: 'all' },   // PRD-11
  { href: '/shipments', label: 'Shipments', who: 'all' },
  { href: '/margins', label: 'Product margins', who: 'all' },   // MRG-10: for everyone
  { href: '/costs', label: 'Operating costs', who: 'admin' },    // OPX-01: admins and the super admin only
  { href: '/purchases', label: 'Purchases', who: 'all' },
  { href: '/inventory', label: 'Inventory', who: 'all' },
  { href: '/returns', label: 'Returns', who: 'all' },              // RET-01: every role (Dispatch logins read)
  { href: '/dispatch', label: 'Daily dispatch', who: 'dispatch' },
  { href: '/suppliers', label: 'Suppliers', who: 'all' },        // SUP-13: the supplier catalogue; SUP-14: Supplier checks is a tab inside it
  { href: '/issues', label: 'Issues', who: 'all' },              // FLG-05: Flags and Cases together
  { href: '/losses', label: 'Refunds & losses', who: 'all' },
  { href: '/agenda', label: 'Agenda', who: 'all' },              // AGD-01: everyone, Dispatch logins too
  { href: '/reconciliation', label: 'Reconciliation', who: 'money' },
  { href: '/audit', label: 'Audit log', who: 'admin' },
  { href: '/admin', label: 'Admin', who: 'admin' },
];

/** UI-05: is this menu item the page you are on? Its own pages count too (/shipments/285 is Shipments); Dashboard only on /. */
export function navActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

import { redirect } from 'next/navigation';

/** INV-F1: there is no separate Invoices tab; invoices and their files are shown in Purchases. */
export default function InvoicesPage() {
  redirect('/purchases');
}

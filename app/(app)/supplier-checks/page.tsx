import { redirect } from 'next/navigation';

/** SUP-14 AC3: Supplier checks moved inside Suppliers; old links and bookmarks still open it. */
export default async function OldSupplierChecks({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = new URLSearchParams(Object.entries(await searchParams).filter(([, v]) => v) as [string, string][]).toString();
  redirect(`/suppliers/checks${sp ? `?${sp}` : ''}`);
}

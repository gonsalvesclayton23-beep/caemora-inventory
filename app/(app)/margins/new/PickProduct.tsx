'use client';
import { useRouter } from 'next/navigation';
import { ProductPicker } from '@/components/ProductPicker';

/** MRG-25 AC1: choose the line's product from the catalogue as you type (name, parent, CAE ID, FNSKU or ASIN); a product that
 *  isn't there can be created (with its cost and courier). Choosing one fills the line from it. */
export function PickProduct({ company }: { company: string }) {
  const router = useRouter();
  return (
    <ProductPicker value={null} allowCreate company={company}
      onChange={(p) => { if (p) router.push(`/margins/new?${new URLSearchParams({ company, product: String(p.id) })}`); }} />
  );
}

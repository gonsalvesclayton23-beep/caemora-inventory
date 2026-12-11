'use client';
import { useRouter } from 'next/navigation';
import { ProductPicker } from '@/components/ProductPicker';

/** MRG-25 AC1: choose the line's product from the catalogue as you type (name, parent, CAE ID, FNSKU or ASIN). Choosing one
 *  fills the line from it. MRG-26: a product that isn't in the catalogue is checked first (Check a margin), not created here. */
export function PickProduct({ company }: { company: string }) {
  const router = useRouter();
  return (
    <ProductPicker value={null} company={company} checkHref={(q) => `/margins/check?${new URLSearchParams({ company, name: q })}`}
      onChange={(p) => { if (p) router.push(`/margins/new?${new URLSearchParams({ company, product: String(p.id) })}`); }} />
  );
}

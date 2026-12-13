// PRD-23 (21 Dec 2026): product categories. The list is kept in the database (product_categories); only the super admin
// adds, renames or switches one off. A variant always has its parent's category.

export interface ProductCategory { id: number; label: string; active: boolean; sort_order?: number }

/** The 41 categories the catalogue starts with, in this order (seeded by the 2026-12-21 update). */
export const STARTING_CATEGORIES = [
  'Electronics', 'Computers & Accessories', 'Mobile Phones & Accessories', 'Home & Kitchen', 'Home & Garden', 'Garden & Outdoor',
  'DIY & Tools', 'Beauty & Cosmetics', 'Health & Personal Care', 'Dental & Oral Care', 'Pet Supplies', 'Pest Control', 'Baby Products',
  'Toys & Games', 'Sports & Fitness', 'Clothing & Apparel', 'Shoes & Footwear', 'Bags & Accessories', 'Jewellery & Watches',
  'Books & Stationery', 'Office Products', 'Grocery & Food', 'Automotive & Vehicle Accessories', 'Lighting & Electrical', 'Appliances',
  'Musical Instruments', 'Industrial & Scientific', 'Business & Industrial Supplies', 'Luggage & Travel Accessories',
  'Video Games & Consoles', 'Software', 'Cameras & Photography', 'Collectibles', 'Antiques & Art', 'Coins & Currency',
  'Furniture & Furnishings', 'Kitchenware & Dining', 'Storage & Organisation', 'Craft & Hobbies', 'Safety & Security', 'Other / Miscellaneous',
] as const;

/** A new or renamed category: 2 to 60 characters, not the same as another one (capitals and spaces aside). */
export function validateCategoryLabel(raw: string, existing: { id: number; label: string }[], selfId?: number): { label: string } | { error: string } {
  const label = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (label.length < 2) return { error: 'Enter the category name.' };
  if (label.length > 60) return { error: 'A category name is at most 60 characters.' };
  const same = existing.find((c) => c.id !== selfId && c.label.trim().toLowerCase() === label.toLowerCase());
  if (same) return { error: `"${same.label}" is already a category.` };
  return { label };
}

/** The categories to choose from on New product: the active ones in list order (a product's own category stays in the list if switched off). */
export function categoryChoices(all: ProductCategory[], current?: number | null): ProductCategory[] {
  return all.filter((c) => c.active || c.id === current).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.label.localeCompare(b.label));
}

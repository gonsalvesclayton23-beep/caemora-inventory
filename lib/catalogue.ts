// PRD-10: products are always chosen from the catalogue; creating one (New purchase, Product margins) first says so.

/** The notice before a product is created: it goes into the catalogue, with its CAE ID. */
export const createNotice = (name: string, code: string) => `This will create "${name.trim()}" in the product catalogue with ID ${code}. Continue?`;

export interface CatalogueHit { id: number; name: string; cae_code: string; fnsku: string | null; asin: string | null }

// DSH-05: the companies in the dashboard ticker, in order. A logo where there is one, otherwise the name.
export const TICKER_COMPANIES: { code: string; name: string; logo?: string }[] = [
  { code: 'CMR', name: 'Caemora Ltd', logo: '/logos/caemora.png' },
  { code: 'YD', name: 'Youdent Ltd', logo: '/logos/youdent.png' },
  // DSH-11: logos supplied by Clayton (11 Dec 2026); Goasales, Gentech and Al Store added
  { code: 'GOE', name: 'Goenche Ltd', logo: '/logos/goenche.png' },
  { code: 'ARC', name: 'ARC UK G Ltd', logo: '/logos/arc.png' },
  { code: 'GOA', name: 'Goasales', logo: '/logos/goasales.png' },
  { code: 'GEN', name: 'Gentech', logo: '/logos/gentech.png' },
  { code: 'ALS', name: 'Al Store', logo: '/logos/alstore.png' },
];

/** DSH-07: the platforms we sell on, after the companies. DSH-11: Amazon, eBay and OnBuy logos supplied by Clayton;
 * Shopify, Etsy and TikTok from Simple Icons (CC0). withName: the mark is an icon, not a wordmark. */
export const TICKER_PLATFORMS: { name: string; logo?: string; withName?: boolean }[] = [
  { name: 'Amazon', logo: '/logos/platforms/amazon.png' },
  { name: 'eBay', logo: '/logos/platforms/ebay.png' },
  { name: 'Shopify', logo: '/logos/platforms/shopify.svg', withName: true },
  { name: 'Etsy', logo: '/logos/platforms/etsy.svg', withName: true },
  { name: 'OnBuy', logo: '/logos/platforms/onbuy.png' },
  { name: 'TikTok', logo: '/logos/platforms/tiktok.svg', withName: true },
];

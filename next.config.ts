import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // NFR-11: a page opened in the last 30 seconds opens straight from the browser's memory (no trip to London);
  // saving anything refreshes the pages it changes (revalidatePath), so a save is never hidden.
  experimental: { staleTimes: { dynamic: 30 } },
};

export default nextConfig;

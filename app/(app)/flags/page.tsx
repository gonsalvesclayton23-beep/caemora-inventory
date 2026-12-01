import { redirect } from 'next/navigation';
import { issuesHref } from '@/lib/issues';

/** FLG-05: Flags is now "All warnings" on the Issues tab (old links and bookmarks still work). */
export default async function FlagsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  redirect(issuesHref('warnings', await searchParams));
}

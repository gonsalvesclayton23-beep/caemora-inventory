import { redirect } from 'next/navigation';
import { issuesHref } from '@/lib/issues';

/** FLG-05: Cases is now "To do" on the Issues tab (old links and bookmarks still work; each case keeps its own page). */
export default async function CasesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  redirect(issuesHref('todo', await searchParams));
}

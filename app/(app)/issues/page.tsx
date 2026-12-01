import Link from 'next/link';
import { getProfile } from '@/lib/auth';
import { issuesHref, parseIssueView } from '@/lib/issues';
import { TodoView } from './TodoView';
import { WarningsView } from './WarningsView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Issues' };

/** FLG-05: Flags and Cases in one tab. "To do" (the default): things with an owner and a due date. "All warnings": every flag. */
export default async function IssuesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const me = await getProfile();
  const view = parseIssueView(sp);
  const tab = (v: 'todo' | 'warnings', label: string) => (
    <Link href={issuesHref(v)} role="tab" aria-selected={view === v}
      className={`rounded-full px-4 py-1.5 text-sm ${view === v ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{label}</Link>
  );
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Issues</h1>
      <div role="tablist" aria-label="View" className="flex flex-wrap gap-2">
        {tab('todo', me.role === 'data_entry' ? 'My to do' : 'To do')}
        {tab('warnings', 'All warnings')}
      </div>
      {view === 'todo' ? <TodoView me={me} sp={sp} /> : <WarningsView me={me} sp={sp} />}
    </div>
  );
}

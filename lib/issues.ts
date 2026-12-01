// FLG-05: Flags and Cases are one "Issues" tab. "To do" = cases (an owner and a due date); "All warnings" = every flag.

export type IssueView = 'todo' | 'warnings';

/** Opens on To do; anything else in the address falls back to it. */
export const parseIssueView = (sp: Record<string, string | undefined>): IssueView => (sp.view === 'warnings' ? 'warnings' : 'todo');

/** The address of a view with its filters (empty ones left out); To do is plain /issues. */
export function issuesHref(view: IssueView, params: Record<string, string | undefined> = {}): string {
  const p = new URLSearchParams();
  if (view === 'warnings') p.set('view', 'warnings');
  for (const [k, v] of Object.entries(params)) if (v && k !== 'view') p.set(k, v);
  const q = p.toString();
  return q ? `/issues?${q}` : '/issues';
}

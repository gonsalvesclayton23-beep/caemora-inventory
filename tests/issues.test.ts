// FLG-05 (1 Dec 2026): Flags and Cases merged into one "Issues" tab. Clayton's answers (go): called "Issues"; opens on
// "To do"; "All warnings" one click away; an admin can turn any warning into a to-do ("Assign to…").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { issuesHref, parseIssueView } from '../lib/issues.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('FLG-05 AC1: one "Issues" tab; no Flags or Cases tabs; the old addresses open Issues', () => {
  assert.deepEqual(NAV.find((n) => n.href === '/issues'), { href: '/issues', label: 'Issues', who: 'all' });
  assert.equal(NAV.some((n) => n.href === '/flags' || n.href === '/cases'), false);
  assert.match(read('app/(app)/flags/page.tsx'), /redirect\(issuesHref\('warnings'/);
  assert.match(read('app/(app)/cases/page.tsx'), /redirect\(issuesHref\('todo'/);
  assert.match(read('app/(app)/cases/[id]/page.tsx'), /href="\/issues"/, 'a case\'s back link goes to Issues');
});

test('FLG-05 AC2/AC3: opens on To do; All warnings one click away; filters kept in the address', () => {
  assert.equal(parseIssueView({}), 'todo');
  assert.equal(parseIssueView({ view: 'warnings' }), 'warnings');
  assert.equal(parseIssueView({ view: 'nonsense' }), 'todo');
  assert.equal(issuesHref('warnings', { severity: 'critical', status: undefined }), '/issues?view=warnings&severity=critical');
  assert.equal(issuesHref('todo', {}), '/issues');
  const page = read('app/(app)/issues/page.tsx');
  assert.match(page, /<TodoView/);
  assert.match(page, /<WarningsView/);
  assert.match(read('app/(app)/issues/TodoView.tsx'), /groupCases\(/, 'related cases still one row');
});

test('FLG-05 AC4: a warning: Mark seen, Resolve, or Assign to… (admin); a warning with a to-do links to it', () => {
  const w = read('app/(app)/issues/WarningsView.tsx');
  assert.match(w, /Mark seen/);
  assert.match(w, /<AssignForm/);
  assert.match(w, /href=\{`\/cases\/\$\{/);
  assert.match(read('app/(app)/issues/actions.ts'), /assign_flag/);
});

test('FLG-05 AC5: the menu badge counts your to-dos on Issues; the dashboard tiles open Issues', () => {
  assert.match(read('app/(app)/layout.tsx'), /href === '\/issues' && myCases/);
  const d = read('app/(app)/page.tsx');
  assert.match(d, /issuesHref\('warnings'/);
  assert.doesNotMatch(d, /href="\/flags/);
});

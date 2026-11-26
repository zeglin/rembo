import { bodyLead, slugify, type Entry, type EntryMeta } from './entry.ts';

/** Entries not superseded by another entry. */
export function liveEntries(entries: Entry[]): Entry[] {
  const superseded = new Set<string>();
  for (const e of entries) for (const id of e.meta.supersedes) superseded.add(id);
  return entries.filter((e) => !superseded.has(e.meta.id));
}

/** "index", "projects/<slug>", "topics/<type>", "machines/<slug>" -> the view file, or null. One safe path segment only. */
export function viewFileFor(page: string): string | null {
  if (/^index$/i.test(page)) return 'INDEX.md';
  return /^(projects|topics|machines)\/[a-z0-9][a-z0-9._-]*$/.test(page) ? `${page}.md` : null;
}

/** The L1 page an entry belongs to. */
export function viewPathFor(meta: EntryMeta): string {
  if (meta.scope.startsWith('project:')) return `projects/${meta.scope.slice(8)}.md`;
  if (meta.scope.startsWith('machine:')) return `machines/${slugify(meta.scope.slice(8))}.md`;
  return `topics/${meta.type}.md`;
}

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat;
}

const newestFirst = (a: Entry, b: Entry) => b.meta.created.localeCompare(a.meta.created);

/** The tag that puts an entry at the top of its page (and so into session snapshots). */
export const PIN_TAG = 'pin';
const pinned = (e: Entry) => e.meta.tags.includes(PIN_TAG);
const pinnedFirst = (a: Entry, b: Entry) => Number(pinned(b)) - Number(pinned(a)) || newestFirst(a, b);

/** A summary that only repeats the title says nothing in a list: show the body's first line instead. */
const blurbOf = (e: Entry) => (e.meta.summary === e.meta.title && bodyLead(e.body)) || e.meta.summary;
// Topics first: they are few (one per entry type) and hold what is shared by all projects, so a clipped index must not lose them.
const SECTION_ORDER = ['topics/', 'projects/', 'machines/'];

/**
 * Renders L0 (INDEX.md) and L1 pages deterministically from live entries.
 * Views are never edited or synced; every device renders the same output.
 */
export function renderViews(entries: Entry[], opts = { indexLines: 150, pageLines: 300 }): Map<string, string> {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const p = viewPathFor(e.meta);
    groups.set(p, [...(groups.get(p) ?? []), e]);
  }
  const views = new Map<string, string>();
  const rows: { path: string; newest: string; line: string }[] = [];
  for (const [p, list] of groups) {
    list.sort(newestFirst);
    const name = p.replace(/\.md$/, '');
    const summary = list.find((e) => e.meta.type === 'summary');
    const items = list.filter((e) => e.meta.type !== 'summary').sort(pinnedFirst);
    const lines = [`# ${name}`, ''];
    if (summary) {
      // The id lets the next overview supersede this one.
      lines.push(blurbOf(summary), '', ...summary.body.split('\n').slice(0, 60), '');
      lines.push(`(overview \`${summary.meta.id}\`, ${summary.meta.source.device ?? '?'}, ${summary.meta.created.slice(0, 10)})`, '');
    }
    lines.push(`## Entries (${items.length})`, '');
    for (const e of items) {
      lines.push(`- ${oneLine(e.meta.title, 100)} — ${oneLine(blurbOf(e), 160)} (\`${e.meta.id}\`, ${e.meta.source.device ?? '?'}, ${e.meta.created.slice(0, 10)})`);
    }
    if (lines.length > opts.pageLines) {
      const hidden = lines.length - opts.pageLines + 1;
      lines.length = opts.pageLines - 1;
      lines.push(`- … ${hidden} more entries: use rembo search`);
    }
    views.set(p, lines.join('\n') + '\n');
    const machines = [...new Set(list.map((e) => e.meta.source.device).filter(Boolean))].sort();
    const blurb = summary ? blurbOf(summary) : (items[0]?.meta.title ?? '');
    rows.push({
      path: p,
      newest: list[0]!.meta.created,
      // No markdown link: the name alone is what the read tool takes, and every character counts in the snapshot.
      line: `- ${name} — ${oneLine(blurb, 120)} · ${list.length}${machines.length ? ' · ' + machines.join(', ') : ''}`,
    });
  }
  const section = (p: string) => SECTION_ORDER.findIndex((s) => p.startsWith(s));
  rows.sort((a, b) => section(a.path) - section(b.path) || b.newest.localeCompare(a.newest) || a.path.localeCompare(b.path));
  const index = ['# rembo memory index', '', ...rows.map((r) => r.line)];
  if (index.length > opts.indexLines) {
    const hidden = index.length - opts.indexLines + 1;
    index.length = opts.indexLines - 1;
    index.push(`- … ${hidden} more pages: use rembo search`);
  }
  views.set('INDEX.md', index.join('\n') + '\n');
  return views;
}

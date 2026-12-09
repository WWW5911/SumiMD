/**
 * Task 65: every version of a document seen while it's open — each live reload — so the review can answer "what did
 * the last write do?" as well as "what changed since I last read it?". Memory only (nothing on disk, nothing new in
 * docs/PRIVACY.md); per document at most MAX versions and MAX_BYTES of text, oldest dropped first (the newest is kept).
 */
import { currentLang, t } from './i18n';
export interface Version { md: string; at: number }

/** What the review compares the document with. */
export type Compare = { kind: 'read' } | { kind: 'last' } | { kind: 'version'; at: number } | { kind: 'git'; id: string; label: string };

/** Task 45: a revision the host listed for this file (HEAD, a commit that touched it, a branch). */
export interface GitRev { id: string; label: string }

/** How a git revision reads in the pill: HEAD, a branch name, or a commit's short hash. */
export const gitShort = (id: string): string => (id === 'HEAD' ? 'HEAD' : id.startsWith('branch:') ? id.slice(7) : id.slice(0, 7));

export const MAX = 20;
export const MAX_BYTES = 8 * 1024 * 1024;

export class Versions {
  private readonly map = new Map<string, Version[]>();

  /** A version as shown; an unchanged text (a save that changed nothing) isn't a new version. */
  push(path: string, md: string, at = Date.now()): void {
    if (!path) return;
    const list = this.map.get(path) ?? [];
    if (list[list.length - 1]?.md === md) return;
    list.push({ md, at });
    let bytes = list.reduce((n, v) => n + v.md.length * 2, 0);
    while (list.length > 1 && (list.length > MAX || bytes > MAX_BYTES)) bytes -= list.shift()!.md.length * 2;
    this.map.set(path, list);
  }

  /** The newest version, as the user edited it (their edits and saves aren't versions of their own). */
  amend(path: string, md: string): void {
    const last = this.map.get(path)?.at(-1);
    if (last) last.md = md; else this.push(path, md);
  }

  list(path: string): readonly Version[] {
    return this.map.get(path) ?? [];
  }

  /** The text a comparison means, or undefined when it's the last-read baseline (or a version no longer kept). */
  base(path: string, c: Compare): string | undefined {
    const list = this.list(path);
    if (c.kind === 'last') return list[list.length - 2]?.md;
    if (c.kind === 'version') return list.find((v) => v.at === c.at)?.md;
    return undefined;
  }
}

const time = (at: number) => new Date(at).toLocaleTimeString([currentLang()], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/** "Version 5 of 5 · 14:02:11" and a "Compare with" choice; when there's more than one version or the file is in git. */
export function versionControl(doc: Document, list: readonly Version[], current: Compare, onChange: (c: Compare) => void, git: readonly GitRev[] = []): HTMLElement | null {
  if (list.length < 2 && !git.length) return null;
  const box = doc.createElement('div');
  box.className = 'versions';
  const now = doc.createElement('p');
  now.className = 'versions-now';
  if (list.length >= 2) now.textContent = t('Version {n} of {total} · {time}', { n: list.length, total: list.length, time: time(list[list.length - 1].at) });
  const label = doc.createElement('label');
  label.textContent = t('Compare with ');
  const pick = doc.createElement('select');
  pick.className = 'versions-pick';
  const add = (value: string, text: string) => {
    const o = doc.createElement('option');
    o.value = value;
    o.textContent = text;
    pick.append(o);
  };
  add('read', t('what you last read'));
  if (list.length >= 2) add('last', t('the write before this one'));
  for (let i = list.length - 2; i >= 0; i--) add(String(list[i].at), t('version {n} · {time}', { n: i + 1, time: time(list[i].at) }));
  if (git.length) { // Task 45: the file's git history, as the host listed it
    const group = doc.createElement('optgroup');
    group.label = t('Git');
    for (const r of git) {
      const o = doc.createElement('option');
      o.value = `git:${r.id}`;
      o.textContent = r.label;
      group.append(o);
    }
    pick.append(group);
  }
  pick.value = current.kind === 'version' ? String(current.at) : current.kind === 'git' ? `git:${current.id}` : current.kind;
  if (pick.selectedIndex < 0) pick.value = 'read';
  pick.addEventListener('change', () => {
    const v = pick.value;
    const g = v.startsWith('git:') ? git.find((r) => `git:${r.id}` === v) : undefined;
    onChange(g ? { kind: 'git', id: g.id, label: g.label } : v === 'read' ? { kind: 'read' } : v === 'last' ? { kind: 'last' } : { kind: 'version', at: Number(v) });
  });
  label.append(pick);
  if (list.length >= 2) box.append(now); // one version: nothing to number
  box.append(label);
  return box;
}

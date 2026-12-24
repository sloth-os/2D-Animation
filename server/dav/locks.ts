import { randomUUID } from 'node:crypto';

export interface Lock { token: string; path: string; deep: boolean; shared: boolean; owner: string; until: number; seconds: number }
const inside = (path: string, folder: string) => path === folder || path.startsWith(folder === '/' ? '/' : `${folder}/`);
export const parent = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';

/** Who is working on what, so that two programs do not write over each other. Kept in memory: a restart lets go of everything. */
export class Locks {
  private all = new Map<string, Lock>();
  private now() { const t = Date.now(); for (const l of this.all.values()) if (l.until < t) this.all.delete(l.token); return [...this.all.values()]; }
  /** Locks that cover a path: its own, and those on a folder above it that reach down. */
  on(path: string): Lock[] { return this.now().filter((l) => l.path === path || (l.deep && inside(path, l.path))); }
  /** Locks on anything at or under a path. */
  under(path: string): Lock[] { return this.now().filter((l) => inside(l.path, path)); }
  add(l: Omit<Lock, 'token' | 'until'>): Lock | null {
    const rivals = [...this.on(l.path), ...(l.deep ? this.under(l.path) : [])]; if (rivals.some((r) => !l.shared || !r.shared) || this.all.size > 5000) return null;
    const lock = { ...l, token: `opaquelocktoken:${randomUUID()}`, until: Date.now() + l.seconds * 1000 }; this.all.set(lock.token, lock); return lock;
  }
  refresh(lock: Lock, seconds: number) { lock.seconds = seconds; lock.until = Date.now() + seconds * 1000; return lock; }
  remove(token: string, path: string): boolean { const l = this.on(path).find((x) => x.token === token); if (l) this.all.delete(token); return !!l; }
  forget(path: string) { for (const l of this.under(path)) this.all.delete(l.token); }
}

/** The If header: lists of conditions, for the address asked for or for another one. */
export interface Condition { not: boolean; token?: string; etag?: string }
export function readIf(header: string): { tag: string | null; list: Condition[] }[] | null {
  const out: { tag: string | null; list: Condition[] }[] = []; let rest = header.trim(), tag: string | null = null;
  while (rest) {
    let m = /^<([^>]+)>\s*/.exec(rest); if (m) { tag = m[1]; rest = rest.slice(m[0].length); }
    m = /^\(([^)]*)\)\s*/.exec(rest); if (!m) return null; rest = rest.slice(m[0].length); const list: Condition[] = [];
    let inner = m[1].trim(); while (inner) { const c = /^(Not\s+|Not(?=[<[]))?(?:<([^>]+)>|\[([^\]]+)\])\s*/i.exec(inner); if (!c) return null; list.push({ not: !!c[1], token: c[2], etag: c[3] }); inner = inner.slice(c[0].length); }
    if (!list.length) return null; out.push({ tag, list });
  }
  return out.length ? out : null;
}

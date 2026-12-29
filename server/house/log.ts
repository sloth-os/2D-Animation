import { createHash } from 'node:crypto';
import { appendFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Who did what, when, and from where. `said` marks what a program of the person told of itself, which the server did not see. */
export interface Entry { n: number; at: string; who: string; name: string; ip: string; what: string; film?: string; about?: string; text?: string; said?: true; prev: string; mark: string }
const markOf = (e: Omit<Entry, 'mark'>) => createHash('sha256').update(JSON.stringify([e.prev, e.n, e.at, e.who, e.name, e.ip, e.what, e.film ?? '', e.about ?? '', e.text ?? '', !!e.said])).digest('hex');
/** The record. Lines are only ever added, a file for every month, and each holds the mark of the one before it, so that a line that was changed or taken out shows. */
export class Log {
  private dir: string; private last: { n: number; mark: string } = { n: 0, mark: '' }; private turn: Promise<void> = Promise.resolve();
  constructor(dir: string) { this.dir = dir; }
  private async files() { return (await readdir(this.dir).catch(() => [] as string[])).filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f)).sort(); }
  private async lines(file: string): Promise<(Entry | null)[]> { return (await readFile(join(this.dir, file), 'utf8')).split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) as Entry; } catch { return null; } }); }
  async open() { await mkdir(this.dir, { recursive: true, mode: 0o700 }); for (const f of (await this.files()).reverse()) { const e = (await this.lines(f)).filter((x) => x !== null).at(-1); if (e) { this.last = { n: e.n, mark: e.mark }; break; } } return this; }
  add(e: Omit<Entry, 'n' | 'at' | 'prev' | 'mark'>): Promise<void> {
    return (this.turn = this.turn.catch((x) => console.error('[record]', x.message)).then(async () => { const at = new Date().toISOString(), full = { ...e, n: this.last.n + 1, at, prev: this.last.mark }, mark = markOf(full); await appendFile(join(this.dir, `${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ ...full, mark })}\n`, { mode: 0o600 }); this.last = { n: full.n, mark }; }));
  }
  /** Newest first. */
  async find(o: { from?: string; to?: string; film?: string; who?: string; limit?: number } = {}): Promise<Entry[]> {
    await this.turn.catch(() => {}); const out: Entry[] = [], most = o.limit ?? 500;
    for (const f of (await this.files()).reverse()) { const month = f.slice(0, 7); if ((o.from && month < o.from.slice(0, 7)) || (o.to && month > o.to.slice(0, 7))) continue; for (const e of (await this.lines(f)).reverse()) if (e && (!o.from || e.at >= o.from) && (!o.to || e.at.slice(0, o.to.length) <= o.to) && (!o.film || e.film === o.film) && (!o.who || e.who === o.who)) { out.push(e); if (out.length >= most) return out; } } return out;
  }
  /** Whether the record is whole. Else the first line that does not fit. */
  async check(): Promise<{ lines: number; broken: number | null }> { await this.turn.catch(() => {}); let prev = '', n = 0; for (const f of await this.files()) for (const e of await this.lines(f)) { if (!e || e.n !== n + 1 || e.prev !== prev || markOf(e) !== e.mark) return { lines: n, broken: n + 1 }; n = e.n; prev = e.mark; } return { lines: n, broken: null }; }
}

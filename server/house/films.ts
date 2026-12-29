import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { filmLength } from '../../src/engine/film.ts';
import { approval, note, sanitize } from '../../src/engine/sanitize.ts';
import type { Approval, Note, Project } from '../../src/engine/types.ts';
import type { Version } from '../../src/notes/versions.ts';
import { Said } from '../http.ts';
import { get, put, Turns } from './book.ts';
import type { Person } from './people.ts';

export interface Meta { id: string; name: string; /** Rises with every save. */ rev: number; at: string; by: string; made: string; maker: string; seconds: number; scenes: number; /** Who may see it besides administrators. Null is everybody who has an account. */ members: string[] | null; poster?: string }
export interface Saying { notes: Note[]; approvals: Approval[] }
interface Hold { person: string; name: string; tab: string; until: number }
const ID = /^[\w-]{1,64}$/, REST = 75_000;
export const okId = (v: unknown): string => { if (typeof v !== 'string' || !ID.test(v)) throw new Said(400, 'This is not a name of anything here.'); return v; };

/** Films in folders of their own: the film, what was said about it, its versions, and its material. */
export class Films {
  dir: string; private gone: string; private turns = new Turns(); private holds = new Map<string, Hold>();
  constructor(dir: string) { this.dir = join(dir, 'films'); this.gone = join(dir, 'put-away'); }
  async open() { await mkdir(this.dir, { recursive: true, mode: 0o700 }); await mkdir(this.gone, { recursive: true, mode: 0o700 }); return this; }
  private at(id: string, ...rest: string[]) { return join(this.dir, okId(id), ...rest); }
  meta(id: string) { return get<Meta>(this.at(id, 'meta.json')); }
  sees(p: Person, m: Meta) { return p.role === 'admin' || !m.members || m.members.includes(p.id) || m.maker === p.id; }
  /** A film this person may see. For everybody else it is not there. */
  async need(p: Person, id: string): Promise<Meta> { const m = await this.meta(id); if (!m || !this.sees(p, m)) throw new Said(404, 'There is no such film here.'); return m; }
  async list(p: Person, away = false): Promise<Meta[]> { const dir = away ? this.gone : this.dir, all = await Promise.all((await readdir(dir)).filter((d) => ID.test(d)).map((d) => get<Meta>(join(dir, d, 'meta.json')).catch(() => null))); return all.filter((m): m is Meta => !!m && this.sees(p, m)).sort((a, b) => b.at.localeCompare(a.at)); }
  async load(id: string): Promise<{ film: Project; said: Saying }> { const film = await get<Project>(this.at(id, 'film.json')); if (!film) throw new Said(404, 'There is no such film here.'); return { film, said: await this.said(id) }; }

  /** Who works on a film now. A hold ends when nothing is heard for a while. */
  held(id: string): Hold | null { const h = this.holds.get(id); if (h && h.until < Date.now()) { this.holds.delete(id); return null; } return h ?? null; }
  hold(id: string, p: Person, tab: string, take: boolean): { mine: boolean; by?: string; from?: string } { const h = this.held(id); if (h && (h.person !== p.id || h.tab !== tab) && !take) return { mine: false, by: h.name }; this.holds.set(id, { person: p.id, name: p.name, tab, until: Date.now() + REST }); return { mine: true, ...(h && h.person !== p.id && { from: h.name }) }; }
  let(id: string, tab: string) { if (this.holds.get(id)?.tab === tab) this.holds.delete(id); }

  /** Save a film. Refused when it was changed meanwhile, or when somebody else holds it, so that nobody's work is written over. */
  save(id: string, p: Person, o: { film: unknown; rev: number; tab: string; poster?: unknown }): Promise<{ meta: Meta; fresh: boolean }> {
    return this.turns.do(okId(id), async () => {
      let film: Project; try { film = sanitize(o.film); } catch (e) { throw new Said(400, e instanceof Error ? e.message : 'This is not a film.'); } if (film.id !== id) throw new Said(400, 'This is another film.'); const was = await this.meta(id); if (was && !this.sees(p, was)) throw new Said(404, 'There is no such film here.');
      const h = this.held(id); if (h && (h.person !== p.id || h.tab !== o.tab)) throw new Said(423, `${h.name} is working on this film.`, { by: h.name }); if (!was && o.rev > 0) throw new Said(409, 'This film is no longer on the server.'); if (was && was.rev !== o.rev) throw new Said(409, `${was.by} saved this film meanwhile.`, { rev: was.rev, by: was.by });
      const now = new Date().toISOString(), poster = typeof o.poster === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(o.poster) && o.poster.length < 400_000 ? o.poster : was?.poster, meta: Meta = { id, name: film.name, rev: (was?.rev ?? 0) + 1, at: now, by: p.name, made: was?.made ?? now, maker: was?.maker ?? p.id, seconds: Math.round((filmLength(film) / film.fps) * 10) / 10, scenes: film.scenes.length, members: was ? was.members : null, ...(poster && { poster }) };
      // What people said by other ways and is in the film now needs no place of its own any more.
      const said = await this.said(id), have = new Set((film.notes ?? []).map((n) => n.id)), left: Saying = { notes: said.notes.filter((n) => !have.has(n.id)), approvals: said.approvals.filter((a) => !(film.approvals ?? []).some((b) => b.by === a.by && b.at === a.at)) }; await put(this.at(id, 'film.json'), JSON.stringify(film)); if (left.notes.length + left.approvals.length < said.notes.length + said.approvals.length) await put(this.at(id, 'said.json'), JSON.stringify(left)); await put(this.at(id, 'meta.json'), JSON.stringify(meta)); return { meta, fresh: !was };
    });
  }
  change(id: string, fn: (m: Meta) => void): Promise<Meta> { return this.turns.do(okId(id), async () => { const m = await this.meta(id); if (!m) throw new Said(404, 'There is no such film here.'); fn(m); await put(this.at(id, 'meta.json'), JSON.stringify(m)); return m; }); }
  async said(id: string): Promise<Saying> { return (await get<Saying>(this.at(id, 'said.json'))) ?? { notes: [], approvals: [] }; }
  /** Notes and approvals from people who do not have the film in their hands. Whoever works on it takes them over. */
  say(id: string, o: Record<string, any>, by: string | null): Promise<{ notes: Note[]; approvals: Approval[] }> {
    return this.turns.do(okId(id), async () => {
      const film = await get<Project>(this.at(id, 'film.json')), said = await this.said(id), now = new Date().toISOString(), few = (v: unknown) => (Array.isArray(v) ? v.slice(0, 200) : []), known = new Set([...(film?.notes ?? []), ...said.notes].map((n) => n.id));
      const notes = few(o.notes).map(note).filter((n) => n !== null).filter((n) => !known.has(n.id) && known.add(n.id)).map((n): Note => ({ ...n, at: now, state: 'open', answers: undefined, ...(by && { by }) })), approvals = few(o.approvals).map(approval).filter((a) => a !== null).map((a) => ({ ...a, at: now, ...(by && { by }) }));
      if (said.notes.length + notes.length > 5000 || said.approvals.length + approvals.length > 500) throw new Said(429, 'There are too many notes waiting for this film already.'); if (notes.length || approvals.length) await put(this.at(id, 'said.json'), JSON.stringify({ notes: [...said.notes, ...notes], approvals: [...said.approvals, ...approvals] })); return { notes, approvals };
    });
  }

  async versions(id: string): Promise<Version[]> { const dir = this.at(id, 'versions'), all = await Promise.all((await readdir(dir).catch(() => [] as string[])).filter((f) => /^[\w-]+\.json$/.test(f)).map((f) => get<Version>(join(dir, f)))); return all.filter((v) => v !== null).sort((a, b) => a.at.localeCompare(b.at)); }
  async keepVersion(id: string, vid: string, o: Record<string, any>, p: Person): Promise<Version> { const file = this.at(id, 'versions', `${okId(vid)}.json`); if (await get(file)) throw new Said(409, 'This version is kept already.'); let project: Project; try { project = sanitize(o.project); } catch (e) { throw new Said(400, e instanceof Error ? e.message : 'This is not a film.'); } if (project.id !== id) throw new Said(400, 'This is another film.'); const text = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : ''), v: Version = { id: vid, filmId: id, name: text(o.name, 120) || 'version', note: text(o.note, 4000), at: new Date().toISOString(), by: p.name, project, print: text(o.print, 80) }; await put(file, JSON.stringify(v)); return v; }
  dropVersion(id: string, vid: string) { return rm(this.at(id, 'versions', `${okId(vid)}.json`), { force: true }); }

  material(id: string, asset: string) { return this.at(id, 'material', okId(asset)); }
  async lacks(id: string, ids: unknown): Promise<string[]> { if (!Array.isArray(ids)) throw new Said(400, 'Send a list.'); const have = new Set(await readdir(this.at(id, 'material')).catch(() => [] as string[])); return ids.slice(0, 20000).map(okId).filter((x) => !have.has(x)); }
  /** Take a file as it comes in, without holding it in memory. */
  async take(file: string, req: IncomingMessage, most: number): Promise<number> { await mkdir(join(file, '..'), { recursive: true, mode: 0o700 }); const part = `${file}.${process.pid}-${Math.random().toString(36).slice(2)}.part`; let size = 0; try { await pipeline(req, new Transform({ transform(c, _e, next) { size += c.length; next(size > most ? new Said(413, 'This file is too large.') : null, c); } }), createWriteStream(part, { mode: 0o600 })); if (!size) throw new Said(400, 'The file is empty.'); await rename(part, file); } catch (e) { await rm(part, { force: true }); throw e; } return size; }
  stream(file: string, from?: number, to?: number) { return createReadStream(file, { start: from, end: to }); }
  size(file: string) { return stat(file).then((s) => (s.isFile() ? s.size : null), () => null); }

  /** Put a film away. Nothing is deleted: an administrator can bring it back. */
  away(id: string) { return this.turns.do(okId(id), async () => { this.holds.delete(id); const to = join(this.gone, id); if (await stat(to).catch(() => null)) await rename(to, join(this.gone, `${id}-${Date.now()}`.slice(-64))); await rename(this.at(id), to); }); }
  back(id: string) { return this.turns.do(okId(id), async () => { if (await stat(this.at(id)).catch(() => null)) throw new Said(409, 'There is a film with this number already.'); await rename(join(this.gone, okId(id)), this.at(id)).catch(() => { throw new Said(404, 'This film is not among those that were put away.'); }); }); }
}

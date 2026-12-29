import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { PageData } from '../../src/notes/page.ts';
import { Said } from '../http.ts';
import { Book, get, put } from './book.ts';
import { fits, hash, lock, secret } from './people.ts';

export interface Link { id: string; hash: string; film: string; who: string; version: string; made: string; by: string; until: string; pass?: string; ready?: true; ended?: true; opened: number; last?: string; /** Notes that came in by it: whoever opens it sees these, and nobody else’s. */ notes: string[] }
/** What the studio sees of a link. The address itself is shown once, when it is made. */
export const plain = ({ hash: _h, pass, notes, ...l }: Link) => ({ ...l, locked: !!pass, notes: notes.length });
const DAY = 24 * 3600_000;
/** Addresses with which people outside watch one version of a film and say what they think. */
export class Links {
  private dir: string; private book: Book<Link[]>;
  constructor(dir: string) { this.dir = join(dir, 'links'); this.book = new Book<Link[]>(join(dir, 'links.json'), []); }
  async open() { await this.book.open(); return this; }
  of(film: string) { return this.book.data.filter((l) => l.film === film).reverse(); }
  get(id: string) { return this.book.data.find((l) => l.id === id) ?? null; }
  async make(film: string, by: string, o: Record<string, any>): Promise<{ link: Link; token: string }> {
    const days = Math.min(90, Math.max(1, Math.round(Number(o.days) || 14))), who = String(o.who ?? '').trim().slice(0, 120), page = o.page as PageData; if (!who) throw new Said(400, 'Say who the link is for.'); if (!page || page.film !== film || !Array.isArray(page.scenes) || !Array.isArray(page.notes) || !(page.frames > 0) || !(page.fps > 0)) throw new Said(400, 'The page of this link is not complete.'); if (o.pass && String(o.pass).length < 4) throw new Said(400, 'Take a passcode of at least 4 characters.');
    const token = secret(24), link: Link = { id: `lnk_${secret(9)}`, hash: hash(token), film, who, version: String(page.version ?? '').slice(0, 120), made: new Date().toISOString(), by, until: new Date(Date.now() + days * DAY).toISOString(), opened: 0, notes: [], ...(o.pass && { pass: await lock(String(o.pass).slice(0, 200)) }) }; await put(join(this.dir, link.id, 'page.json'), JSON.stringify(page)); this.book.data.push(link); await this.book.save(); return { link, token };
  }
  video(l: Link) { return join(this.dir, l.id, 'film.mp4'); }
  page(l: Link) { return get<PageData>(join(this.dir, l.id, 'page.json')); }
  async ready(l: Link) { l.ready = true; await this.book.save(); }
  /** End a link. Its copy of the film goes, what was said stays with the film. */
  async end(l: Link) { l.ended = true; await this.book.save(); await rm(join(this.dir, l.id), { recursive: true, force: true }); }
  find(token: string): Link { const h = hash(token), l = this.book.data.find((x) => x.hash === h); if (!l || l.ended || !l.ready || Date.parse(l.until) < Date.now()) throw new Said(410, 'This link has ended, or it was never made. Ask the studio for a new one.'); return l; }
  fits(l: Link, pass: string) { return fits(pass.slice(0, 200), l.pass); }
  wrote(l: Link, ids: string[]) { l.notes.push(...ids); return this.book.save(); }
  opened(l: Link) { l.opened++; l.last = new Date().toISOString(); void this.book.save(); }
}

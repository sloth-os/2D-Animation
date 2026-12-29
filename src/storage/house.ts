import type { Approval, Note, Project } from '../engine/types.ts';
import type { PageData } from '../notes/page.ts';
import type { Version } from '../notes/versions.ts';

export interface You { id: string; name: string; email: string; role: 'admin' | 'maker' | 'viewer'; second: boolean }
/** What the studio's server says about itself before and after somebody signs in. */
export interface HouseInfo { you: You | null; must: 'second' | null; service: string | null; password: boolean; setup: boolean }
export interface SharedFilm { id: string; name: string; rev: number; at: string; by: string; maker: string; seconds: number; scenes: number; members: string[] | null; poster?: string; held?: string }
export interface Saying { notes: Note[]; approvals: Approval[] }
export interface Somebody { id: string; name: string; role: You['role']; email?: string; made?: string; off?: boolean; waiting?: boolean; second?: boolean }
export interface OutLink { id: string; who: string; version: string; made: string; by: string; until: string; locked: boolean; ready?: true; ended?: true; opened: number; last?: string; notes: number }
export interface RecordLine { n: number; at: string; name: string; ip: string; what: string; filmName?: string; text?: string; said?: true }
export class HouseError extends Error { status: number; more: Record<string, any>; constructor(status: number, text: string, more: Record<string, any> = {}) { super(text); this.status = status; this.more = more; } }
export const ROLE_NAMES: Record<You['role'], string> = { admin: 'Administrator', maker: 'Makes films', viewer: 'Watches and comments' };

/** Talking to a studio server that several people share. */
export class House {
  /** One for this window, so that two windows of one person do not write over each other. */
  readonly tab = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2); private lost: () => void;
  constructor(lost: () => void) { this.lost = lost; }
  async call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    let r: Response; try { r = await fetch(`/house/${path}`, { method, ...(body instanceof Blob ? { body } : body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); } catch { throw new HouseError(0, 'The studio’s server cannot be reached.'); }
    const o = await r.json().catch(() => ({})); if (!r.ok) { if (r.status === 401 && o.need === 'in') this.lost(); throw new HouseError(r.status, o.error || 'The studio’s server did not do that.', o); } return o as T;
  }
  films() { return this.call<SharedFilm[]>('GET', 'films'); }
  film(id: string) { return this.call<{ meta: SharedFilm; film: Project; said: Saying }>('GET', `films/${id}`); }
  hold(id: string, take = false) { return this.call<{ mine: boolean; by: string; rev: number; said: Saying }>('POST', `films/${id}/hold`, { tab: this.tab, take }); }
  let(id: string) { void fetch(`/house/films/${id}/let`, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tab: this.tab }) }).catch(() => {}); }
  /** Save a film with all it needs. Material goes first, so that nobody opens a film that lacks some. A new film has to be there before it can hold any. */
  async save(film: Project, rev: number, find: (id: string) => Promise<Blob | null>, o: { poster?: string; progress?: (done: number, all: number) => void } = {}): Promise<number> {
    const put = (r: number) => this.call<{ rev: number }>('PUT', `films/${film.id}`, { film, rev: r, tab: this.tab, poster: o.poster }).then((x) => x.rev); let now = rev; if (!rev) now = await put(0);
    const lacks = film.assets.length ? await this.call<string[]>('POST', `films/${film.id}/lacks`, { ids: film.assets.map((a) => a.id) }) : []; let n = 0; o.progress?.(0, lacks.length); for (const id of lacks) { const blob = await find(id); if (blob?.size) await this.call('PUT', `films/${film.id}/material/${id}`, blob); o.progress?.(++n, lacks.length); }
    return rev ? put(rev) : now;
  }
  async material(film: string, asset: string): Promise<Blob | null> { const r = await fetch(`/house/films/${film}/material/${asset}`).catch(() => null); return r?.ok ? r.blob() : null; }
  versions(id: string) { return this.call<Version[]>('GET', `films/${id}/versions`); }
  keep(v: Version) { return this.call<Version>('PUT', `films/${v.filmId}/versions/${v.id}`, v); }
  /** An address for somebody outside. It works once its film has arrived. */
  async link(film: string, o: { who: string; days: number; pass?: string; page: PageData }, video: Blob): Promise<{ link: OutLink; address: string }> { const l = await this.call<OutLink & { token: string }>('POST', `films/${film}/links`, o); try { return { link: await this.call<OutLink>('PUT', `links/${l.id}/film`, video), address: `${location.origin}/r/${l.token}` }; } catch (e) { await this.call('DELETE', `links/${l.id}`).catch(() => {}); throw e; } }
  /** Tell the record what this program made. */
  did(what: 'export' | 'deliver' | 'copy' | 'pack', film: string | null, text: string) { void this.call('POST', 'did', { what, film, text }).catch(() => {}); }
}

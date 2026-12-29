import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { Said } from '../http.ts';
import { Book } from './book.ts';

export const ROLES = ['admin', 'maker', 'viewer'] as const;
/** admin: people, the record, and all films. maker: makes films. viewer: watches, writes notes and approves. */
export type Role = (typeof ROLES)[number];
export interface Key { id: string; name: string; hash: string; at: string; used?: string }
export interface Person { id: string; name: string; email: string; role: Role; made: string; off?: true; /** Salt and hash of the password. */ lock?: string; invite?: { hash: string; until: number }; /** The second step at signing in, and the last moment a code was used, so that none works twice. */ second?: { secret: string; last: number }; /** Who they are to the studio's own sign-in service. */ sub?: string; keys?: Key[] }
interface Seat { person: string; at: number; seen: number; ip: string; /** What they have to do before anything else. */ must?: 'second' }

export const secret = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const COST = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }; let busy = 0; const queue: (() => void)[] = [];
/** A password is made slow to guess on purpose. Two at a time, so that a flood of them does not stop the studio from reading its files. */
async function stretch(password: string, salt: Buffer): Promise<Buffer> {
  if (busy >= 2) { if (queue.length >= 100) throw new Said(503, 'Too many people are signing in at once. Try again in a moment.'); await new Promise<void>((go) => queue.push(go)); } else busy++;
  try { return await new Promise<Buffer>((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, k) => (e ? no(e) : ok(k)))); } finally { const next = queue.shift(); if (next) next(); else busy--; }
}
export async function lock(password: string): Promise<string> { const salt = randomBytes(16); return `${salt.toString('base64')}:${(await stretch(password, salt)).toString('base64')}`; }
export async function fits(password: string, kept: string | undefined): Promise<boolean> { const [salt, key] = (kept ?? `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`).split(':').map((x) => Buffer.from(x, 'base64')), got = await stretch(password, salt); return timingSafeEqual(got, key) && !!kept; }
export function goodPassword(p: unknown, about: string[]): string { if (typeof p !== 'string' || p.length < 12) throw new Said(400, 'Take a password of at least 12 characters. A few words in a row are fine.'); if (p.length > 200) throw new Said(400, 'This password is too long.'); const low = p.toLowerCase(); if (new Set(low).size < 5 || about.some((a) => a.length > 3 && low.includes(a.toLowerCase())) || /^(password|passwort|1234567890|qwertyuiop)/.test(low)) throw new Said(400, 'This password is too easy to guess.'); return p; }

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const to32 = (b: Uint8Array) => { let bits = 0, v = 0, out = ''; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } return bits ? out + B32[(v << (5 - bits)) & 31] : out; };
const from32 = (s: string) => { let bits = 0, v = 0; const out: number[] = []; for (const c of s) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
/** The code of an authenticator app at one step of 30 seconds (RFC 6238). */
export function codeAt(secret32: string, step: number): string { const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', from32(secret32)).update(t).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); }
/** The step a code belongs to, when it is right and was not used before. A clock may be half a minute off. */
export function stepOf(secret32: string, code: string, last: number, now = Date.now()): number | null { const c = code.replace(/\s/g, ''), at = Math.floor(now / 30000); if (!/^\d{6}$/.test(c)) return null; for (const s of [at, at - 1, at + 1]) if (s > last && same(codeAt(secret32, s), c)) return s; return null; }

const HOUR = 3600_000;
/** People, how they prove who they are, and who is signed in. Passwords, keys and sessions are kept only as hashes. */
export class People {
  book: Book<Person[]>; private seats: Book<Record<string, Seat>>; private fails = new Map<string, number[]>(); private idle: number; private written = 0;
  constructor(dir: string, idleHours: number) { this.book = new Book<Person[]>(join(dir, 'people.json'), []); this.seats = new Book<Record<string, Seat>>(join(dir, 'signed-in.json'), {}); this.idle = idleHours * HOUR; }
  async open() { await this.book.open(); await this.seats.open(); return this; }
  get all() { return this.book.data; }
  get(id: string) { return this.all.find((p) => p.id === id) ?? null; }
  byEmail(email: string) { const e = email.trim().toLowerCase(); return this.all.find((p) => p.email === e) ?? null; }
  /** Somebody new, and the word they first come in with. */
  async invite(o: { name: string; email: string; role: Role }): Promise<{ person: Person; word: string }> {
    const email = o.email.trim().toLowerCase(), name = o.name.trim().slice(0, 80); if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) || email.length > 200) throw new Said(400, 'This is not an e-mail address.'); if (!name) throw new Said(400, 'Give a name.'); if (!ROLES.includes(o.role)) throw new Said(400, 'Choose what they may do.'); if (this.byEmail(email)) throw new Said(409, 'There is somebody with this address already.');
    const person: Person = { id: `per_${secret(9)}`, name, email, role: o.role, made: new Date().toISOString() }; this.all.push(person); return { person, word: await this.again(person) };
  }
  /** A new way in, for somebody new or somebody who forgot. It works once, for a week. Keys of their programs end with it. */
  async again(p: Person): Promise<string> { const word = secret(24); delete p.keys; p.invite = { hash: hash(word), until: Date.now() + 7 * 24 * HOUR }; await this.book.save(); return word; }
  byInvite(word: string): Person { const h = hash(String(word ?? '')), p = this.all.find((x) => x.invite?.hash === h); if (!p || p.off || p.invite!.until < Date.now()) throw new Said(410, 'This invitation was used already, or it is too old. Ask for a new one.'); return p; }
  async join(word: string, password: unknown, name?: string): Promise<Person> { const p = this.byInvite(word); p.lock = await lock(goodPassword(password, [p.email.split('@')[0], p.name])); if (this.all.find((x) => x.id === p.id)?.invite?.hash !== hash(word)) throw new Said(410, 'This invitation was used already.'); delete p.invite; if (name?.trim()) p.name = name.trim().slice(0, 80); this.out((s) => s.person === p.id); await this.book.save(); return p; }

  /** How many wrong tries there may be in a quarter of an hour, and in a day. */
  private most(k: string): [number, number] { return k.startsWith('ip:') ? [30, 400] : k.startsWith('all:') ? [40, Infinity] : k.startsWith('link:') ? [20, 60] : [6, 60]; }
  /** Refuse whoever guessed too often. */
  guard(...keys: string[]) { const now = Date.now(); if (keys.some((k) => { const f = this.fails.get(k) ?? [], [quarter, day] = this.most(k); return f.filter((t) => now - t < 15 * 60_000).length >= quarter || f.filter((t) => now - t < 24 * HOUR).length >= day; })) throw new Said(429, 'Too many wrong tries. Try again in a quarter of an hour, or later.'); }
  failed(...keys: string[]) {
    const now = Date.now(); if (this.fails.size > 20000) { for (const [k, f] of this.fails) if (now - f.at(-1)! > 24 * HOUR) this.fails.delete(k); for (const k of this.fails.keys()) { if (this.fails.size <= 15000) break; this.fails.delete(k); } }
    for (const k of keys) this.fails.set(k, [...(this.fails.get(k) ?? []).filter((t) => now - t < 24 * HOUR).slice(-500), now]);
  }
  /** A try counts as wrong from the start, so that a thousand at the same moment are still a thousand. `forgive` takes it back when it was right. */
  attempt(...keys: string[]) { this.guard(...keys); this.failed(...keys); }
  forgive(...keys: string[]) { for (const k of keys) { const f = this.fails.get(k)?.slice(0, -1); if (f?.length) this.fails.set(k, f); else this.fails.delete(k); } }
  /** Counted by address and name together, so that a stranger cannot lock somebody out by guessing badly; and all of them together, more generously. */
  async enter(email: string, password: string, code: string, ip: string): Promise<Person> {
    const name = email.trim().toLowerCase().slice(0, 200), keys = [`ip:${ip}`, `who:${name} ${ip}`, `all:${name}`]; this.attempt(...keys); const p = this.byEmail(email); let good = false; try { good = await fits(password.slice(0, 200), p?.off ? undefined : p?.lock); } catch (e) { this.forgive(...keys); throw e; }
    if (!p || !good) throw new Said(401, 'The address or the password is not right.');
    // From here on it is somebody who knows the password, so wrong codes are counted for the account itself.
    this.forgive(...keys);
    if (p.second) { if (!code) throw new Said(401, 'Type the code from your authenticator app.', { need: 'code' }); this.attempt(`code:${p.id}`); const step = stepOf(p.second.secret, code, p.second.last); if (step === null) throw new Said(401, 'This code is not right, or it was used already.', { need: 'code' }); this.forgive(`code:${p.id}`); p.second.last = step; await this.book.save(); }
    this.fails.delete(keys[1]); return p;
  }
  seat(p: Person, ip: string, must?: Seat['must']): string { const token = secret(), now = Date.now(); for (const [h, s] of Object.entries(this.seats.data)) if (now - s.seen > this.idle || now - s.at > 7 * 24 * HOUR) delete this.seats.data[h]; this.seats.data[hash(token)] = { person: p.id, at: now, seen: now, ip, ...(must && { must }) }; this.seats.later(); return token; }
  /** Who sits behind a session, unless it rested too long or is a week old. */
  who(token: string): { person: Person; must?: Seat['must'] } | null {
    const h = hash(token), s = this.seats.data[h], now = Date.now(), p = s && this.get(s.person); if (!s) return null; if (!p || p.off || now - s.seen > this.idle || now - s.at > 7 * 24 * HOUR) { delete this.seats.data[h]; this.seats.later(); return null; }
    s.seen = now; if (now - this.written > 5 * 60_000) { this.written = now; this.seats.later(); } return { person: p, must: s.must };
  }
  free(token: string) { const s = this.seats.data[hash(token)]; if (s) { delete s.must; this.seats.later(); } }
  /** End sessions: one, or all that fit. */
  out(which: (s: Seat, hash: string) => boolean) { for (const [h, s] of Object.entries(this.seats.data)) if (which(s, h)) delete this.seats.data[h]; this.seats.later(); }
  /** A key with which a program works for somebody. */
  byKey(key: string): Person | null { if (!key.startsWith('studio_')) return null; const h = hash(key); for (const p of this.all) { const k = !p.off && p.keys?.find((x) => x.hash === h); if (k) { const day = new Date().toISOString().slice(0, 10); if (k.used !== day) { k.used = day; this.book.later(); } return p; } } return null; }
}

import { createHmac } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { csv } from '../../src/deliver/papers.ts';
import { reviewPageParts } from '../../src/notes/page.ts';
import { ask, read, Said, send, TooBig } from '../http.ts';
import { Films, okId, type Meta } from './films.ts';
import { Links, plain, type Link } from './links.ts';
import { Log } from './log.ts';
import { Oidc, type OidcSettings } from './oidc.ts';
import { fits, goodPassword, hash, lock, People, ROLES, same, secret, stepOf, to32, type Person, type Role } from './people.ts';
import { Book } from './book.ts';

export interface HouseSettings {
  dir: string; /** The address people use, such as https://studio.example. */ url: string; idleHours: number; /** Everybody needs a code from an app as well. */ second: boolean; /** A proxy in front says where requests come from. */ proxy: boolean;
  oidc: OidcSettings | null; /** People with these e-mail endings get an account by themselves when they sign in with the studio's own service. */ join: { domains: string[]; role: Role } | null; /** No passwords, only the studio's own service. */ only: boolean;
}
const MOST_MATERIAL = 4 * 1024 ** 3, DID: Record<string, string> = { export: 'Made a file', deliver: 'Made a delivery', copy: 'Made a review copy', pack: 'Saved the film as a file' };
// Not `no-referrer`: with it a browser sends a form with the origin `null`, and the studio turns away what comes from nowhere. The address of a link still goes to no other site.
const HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY' };
const words = (title: string, text: string, form = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${title}</title><style>html{color-scheme:light dark}body{font:16px/1.5 Inter,"Helvetica Neue",Arial,sans-serif;max-width:26rem;margin:15vh auto;padding:0 20px}h1{font-size:22px}input,button{font:inherit;padding:8px 12px;border-radius:8px;border:1px solid #8886;box-sizing:border-box}input{width:100%;margin:6px 0 12px}</style><h1>${title}</h1><p>${text}</p>${form}</html>`;

/** The studio as a house with people in it: accounts, films that are shared, links for clients, and a record of who did what. */
export class House {
  readonly set: HouseSettings; people: People; films: Films; links: Links; log: Log; private oidc: Oidc | null; private setup = ''; private keys: Book<{ sign: string }>; private opening = new Map<string, number>();
  constructor(set: HouseSettings, http: typeof fetch = fetch) { this.set = set; this.people = new People(set.dir, set.idleHours); this.films = new Films(set.dir); this.links = new Links(set.dir); this.log = new Log(join(set.dir, 'record')); this.keys = new Book(join(set.dir, 'keys.json'), { sign: secret() }); this.oidc = set.oidc && new Oidc(set.oidc, http, () => this.keys.data.sign); }
  /** Read what is there. While nobody has an account, the word that this gives makes the first administrator. */
  async open(): Promise<{ setup: string | null }> { await mkdir(this.set.dir, { recursive: true, mode: 0o700 }); await Promise.all([this.people.open(), this.films.open(), this.links.open(), this.log.open(), this.keys.open()]); await this.keys.save(); if (!this.people.all.length) this.setup = secret(24); return { setup: this.setup || null }; }
  get address() { return this.set.url; }

  private ip(req: IncomingMessage) { const far = this.set.proxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim() : ''; return (far || req.socket.remoteAddress || '').replace(/^::ffff:/, '').slice(0, 60); }
  private secure(req: IncomingMessage) { return this.set.url.startsWith('https:') || (this.set.proxy && req.headers['x-forwarded-proto'] === 'https'); }
  private jar(req: IncomingMessage) { return Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter((c) => c.length === 2)) as Record<string, string>; }
  private name(req: IncomingMessage) { return this.secure(req) ? '__Host-studio' : 'studio-session'; }
  private cookie(req: IncomingMessage, name: string, value: string, o: { path?: string; age?: number; lax?: boolean } = {}) { return `${name}=${value}; Path=${o.path ?? '/'}; HttpOnly; SameSite=${o.lax ? 'Lax' : 'Strict'}${this.secure(req) ? '; Secure' : ''}${o.age === undefined ? '' : `; Max-Age=${o.age}`}`; }
  /** Who asks: by their session, or by a key of a program that works for them. */
  who(req: IncomingMessage): { person: Person; must?: 'second'; key?: true } | null {
    const key = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1]; if (key?.startsWith('studio_')) { const person = this.people.byKey(key); return person && { person, key: true }; } const t = this.jar(req)[this.name(req)]; return t ? this.people.who(t) : null;
  }
  /** What the page may know before anybody is signed in. */
  info(req: IncomingMessage) { const w = this.who(req); return { you: w && this.you(w.person), must: w?.must ?? null, service: this.oidc ? this.set.oidc!.name : null, password: !this.set.only, setup: !!this.setup }; }
  private you(p: Person) { return { id: p.id, name: p.name, email: p.email, role: p.role, second: !!p.second }; }
  private note(req: IncomingMessage, p: Person | null, what: string, o: { film?: string; about?: string; text?: string; said?: true; name?: string } = {}) { const { name, ...rest } = o; void this.log.add({ who: p?.id ?? '', name: (p?.name ?? name ?? '').slice(0, 120), ip: this.ip(req), what, ...rest }).catch((e) => console.error('[record]', e.message)); }
  private enter(req: IncomingMessage, res: ServerResponse, p: Person, how: string) { const must = this.set.second && !p.second && how !== 'service' ? 'second' as const : undefined, t = this.people.seat(p, this.ip(req), must); res.setHeader('set-cookie', this.cookie(req, this.name(req), t, { age: 7 * 86400 })); this.note(req, p, 'Signed in', { text: how === 'service' ? `with ${this.set.oidc!.name}` : undefined }); return { you: this.you(p), must: must ?? null }; }
  private back(req: IncomingMessage) { return `${this.set.url || `${this.secure(req) ? 'https' : 'http'}://${req.headers.host}`}/house/service/back`; }

  async handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    try { for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v); if (url.pathname.startsWith('/r/')) await this.visit(req, res, url); else await this.route(req, res, url); }
    catch (e) {
      const said = e instanceof Said ? e : e instanceof TooBig ? new Said(413, 'That is too large.') : null; if (!said) console.error('[house]', e); if (res.headersSent) { res.destroy(); return; } if (!req.complete) { res.setHeader('connection', 'close'); req.resume(); }
      if (said && url.pathname.startsWith('/r/') && req.method === 'GET' && !/\/(notes|film\.mp4)$/.test(url.pathname)) res.writeHead(said.status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(words('This link has ended', said.message)); else send(res, said?.status ?? 500, { error: said?.message ?? 'The studio server could not do that.', ...said?.more });
    }
  }

  private async route(req: IncomingMessage, res: ServerResponse, url: URL) {
    const at = url.pathname.slice('/house/'.length).split('/').map((x) => { try { return decodeURIComponent(x); } catch { throw new Said(400, 'Bad address.'); } }), m = req.method ?? 'GET', is = (method: string, ...parts: (string | null)[]) => m === method && at.length === parts.length && parts.every((p, i) => p === null || p === at[i]), ip = this.ip(req);
    // Coming in ------------------------------------------------------------------------------------------------
    if (is('GET', 'me')) return send(res, 200, this.info(req));
    if (is('POST', 'setup')) { const b = await ask(req); this.people.guard(`ip:${ip}`); if (!this.setup || !same(String(b.word), this.setup)) { this.people.failed(`ip:${ip}`); throw new Said(403, 'The first account can only be made with the address that the server printed when it started.'); } this.setup = ''; let made: Awaited<ReturnType<People['invite']>>; try { goodPassword(b.password, []); made = await this.people.invite({ name: String(b.name ?? ''), email: String(b.email ?? ''), role: 'admin' }); await this.people.join(made.word, b.password); } catch (e) { this.people.book.data = []; this.setup = String(b.word); throw e; } this.note(req, made.person, 'Set up the studio'); return send(res, 200, this.enter(req, res, made.person, 'password')); }
    if (is('POST', 'in')) { if (this.set.only) throw new Said(403, 'Sign in with the studio’s own service.'); const b = await ask(req), email = String(b.email ?? ''); let p: Person; try { p = await this.people.enter(email, String(b.password ?? ''), String(b.code ?? ''), ip); } catch (e) { if (e instanceof Said && e.status < 429 && !(e.more.need === 'code' && !b.code)) this.note(req, this.people.byEmail(email), 'Could not sign in', { name: email.slice(0, 120), text: e.message }); throw e; } return send(res, 200, this.enter(req, res, p, 'password')); }
    if (is('GET', 'join')) { const p = this.people.byInvite(url.searchParams.get('word') ?? ''); return send(res, 200, { name: p.name, email: p.email }); }
    if (is('POST', 'join')) { if (this.set.only) throw new Said(403, 'Sign in with the studio’s own service.'); const b = await ask(req); this.people.guard(`ip:${ip}`); let p: Person; try { p = await this.people.join(String(b.word ?? ''), b.password, String(b.name ?? '')); } catch (e) { if (e instanceof Said && e.status === 410) this.people.failed(`ip:${ip}`); throw e; } this.note(req, p, 'Took up an invitation'); return send(res, 200, this.enter(req, res, p, 'password')); }
    if (is('GET', 'service') && this.oidc) { const { to, way } = await this.oidc.begin(this.back(req)); res.writeHead(302, { location: to, 'cache-control': 'no-store', 'set-cookie': this.cookie(req, 'studio-way', way, { path: '/house/service', age: 600, lax: true }) }).end(); return; }
    if (is('GET', 'service', 'back') && this.oidc) { return this.service(req, res, url); }

    const w = this.who(req); if (!w) throw new Said(401, 'Sign in first.', { need: 'in' }); if (w.key) throw new Said(403, 'A key is for programs that speak MCP, at /mcp.'); const me = w.person, admin = me.role === 'admin', maker = me.role !== 'viewer';
    if (is('POST', 'out')) { const t = this.jar(req)[this.name(req)] ?? ''; this.people.out((_s, h) => h === hash(t)); this.note(req, me, 'Signed out'); return send(res, 200, {}, { 'set-cookie': this.cookie(req, this.name(req), '', { age: 0 }) }); }
    if (is('POST', 'second') && !w.key) {
      const b = await ask(req); if (b.off) { if (this.set.second) throw new Said(403, 'This studio asks everybody for a second step.'); await this.sure(me, b.password, 'The password is not right.'); delete me.second; await this.people.book.save(); this.note(req, me, 'Switched the second step off'); return send(res, 200, {}); }
      if (b.secret && b.code) { const s = String(b.secret), step = /^[A-Z2-7]{32}$/.test(s) ? stepOf(s, String(b.code), 0) : null; if (me.second) await this.sure(me, b.password, 'The password is not right.'); if (step === null) throw new Said(400, 'This code is not right. Look at the clock of your phone, and try the next one.'); me.second = { secret: s, last: step }; await this.people.book.save(); this.people.free(this.jar(req)[this.name(req)] ?? ''); this.note(req, me, 'Switched the second step on'); return send(res, 200, {}); }
      const s = to32(Buffer.from(secret(20), 'base64url')); return send(res, 200, { secret: s, address: `otpauth://totp/${encodeURIComponent(`2D Animation Studio:${me.email}`)}?secret=${s}&issuer=${encodeURIComponent('2D Animation Studio')}` });
    }
    if (w.must) throw new Said(403, 'Set up the second step first.', { need: w.must });
    if (is('POST', 'password') && !w.key) { const b = await ask(req); await this.sure(me, b.old, 'The old password is not right.'); me.lock = await lock(goodPassword(b.password, [me.email.split('@')[0], me.name])); await this.people.book.save(); const own = hash(this.jar(req)[this.name(req)] ?? ''); this.people.out((s, h) => s.person === me.id && h !== own); this.note(req, me, 'Changed the password'); return send(res, 200, {}); }
    if (at[0] === 'keys' && !w.key) { if (!maker) throw new Said(403, 'Keys are for people who make films.'); if (is('GET', 'keys')) return send(res, 200, (me.keys ?? []).map(({ hash: _h, ...k }) => k)); if (is('POST', 'keys')) { const b = await ask(req), key = `studio_${secret()}`, k = { id: `key_${secret(6)}`, name: String(b.name ?? 'Program').slice(0, 80), hash: hash(key), at: new Date().toISOString() }; if ((me.keys?.length ?? 0) >= 20) throw new Said(400, 'You have 20 keys already.'); (me.keys ??= []).push(k); await this.people.book.save(); this.note(req, me, 'Made a key for a program', { text: k.name }); return send(res, 200, { id: k.id, key }); } if (is('DELETE', 'keys', null)) { me.keys = me.keys?.filter((k) => k.id !== at[1]); await this.people.book.save(); this.note(req, me, 'Took a key away'); return send(res, 200, {}); } }

    // People ---------------------------------------------------------------------------------------------------
    if (is('GET', 'people')) return send(res, 200, this.people.all.filter((p) => admin || !p.off).map((p) => ({ id: p.id, name: p.name, role: p.role, ...(admin && { email: p.email, made: p.made, off: !!p.off, waiting: !p.lock && !p.sub, second: !!p.second }) })));
    if (is('POST', 'people')) { this.only(admin); const b = await ask(req), { person, word } = await this.people.invite({ name: String(b.name ?? ''), email: String(b.email ?? ''), role: b.role }); this.note(req, me, 'Invited somebody', { about: person.id, text: `${person.name}, ${person.role}` }); return send(res, 200, { id: person.id, word }); }
    if (is('PATCH', 'people', null)) {
      this.only(admin); const b = await ask(req), p = this.people.get(at[1]); if (!p) throw new Said(404, 'There is nobody like that here.'); const others = this.people.all.filter((x) => x.id !== p.id && x.role === 'admin' && !x.off && (x.lock || x.sub)); if (((b.role && b.role !== 'admin') || b.off) && p.role === 'admin' && !others.length) throw new Said(400, 'This is the last administrator.'); const said: string[] = []; let word: string | undefined;
      if (b.role) { if (!ROLES.includes(b.role)) throw new Said(400, 'Choose what they may do.'); p.role = b.role; said.push(`now ${b.role}`); } if (b.name) { p.name = String(b.name).trim().slice(0, 80) || p.name; } if (b.off === true) { p.off = true; delete p.invite; said.push('may no longer sign in'); } if (b.off === false) { delete p.off; said.push('may sign in again'); } if (b.second === false) { delete p.second; said.push('second step taken off'); } if (b.invite) { word = await this.people.again(p); said.push('new invitation'); }
      if (b.off || b.role || b.invite) this.people.out((s) => s.person === p.id && s.person !== me.id); await this.people.book.save(); this.note(req, me, 'Changed somebody', { about: p.id, text: `${p.name}: ${said.join(', ') || 'name'}` }); return send(res, 200, { ...(word && { word }) });
    }
    if (is('GET', 'record')) {
      this.only(admin); const q = url.searchParams, list = await this.log.find({ from: q.get('from') ?? undefined, to: q.get('to') ?? undefined, film: q.get('film') ?? undefined, who: q.get('who') ?? undefined, limit: q.get('csv') ? 200_000 : Math.min(2000, Number(q.get('limit')) || 300) }), names = new Map((await this.films.list(me)).map((f) => [f.id, f.name]));
      if (q.get('csv')) { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="record.csv"', 'cache-control': 'no-store' }).end(csv([['Number', 'When (UTC)', 'Who', 'Address', 'What', 'Film', 'More', 'Told by their program', 'Mark'], ...list.map((e) => [e.n, e.at, e.name, e.ip, e.what, e.film ? names.get(e.film) ?? e.film : '', e.text ?? '', e.said ? 'yes' : '', e.mark])])); return; } return send(res, 200, { list: list.map((e) => ({ ...e, ...(e.film && { filmName: names.get(e.film) }) })), ...(await this.log.check()) });
    }
    if (is('POST', 'did')) { const b = await ask(req); if (!Object.hasOwn(DID, b.what)) throw new Said(400, 'This is not kept in the record.'); this.note(req, me, DID[b.what], { film: b.film ? (await this.films.need(me, okId(b.film)).catch(() => null))?.id : undefined, text: String(b.text ?? '').slice(0, 300), said: true }); return send(res, 200, {}); }

    // Films ----------------------------------------------------------------------------------------------------
    if (at[0] === 'films') return this.film(req, res, at, is, me);
    if (is('GET', 'away')) { this.only(admin); return send(res, 200, await this.films.list(me, true)); } if (is('POST', 'away', null)) { this.only(admin); await this.films.back(at[1]); this.note(req, me, 'Brought a film back', { film: at[1] }); return send(res, 200, {}); }
    if (at[0] === 'links' && at[1]) {
      const l = this.links.get(at[1]); if (!l) throw new Said(404, 'There is no such link.'); await this.films.need(me, l.film); this.only(maker); if (is('PUT', 'links', null, 'film')) { if (l.ended || l.ready) throw new Said(409, 'This link has its film already.'); await this.films.take(this.links.video(l), req, MOST_MATERIAL); await this.links.ready(l); this.note(req, me, 'Made a link', { film: l.film, about: l.id, text: `for ${l.who}, ${l.version}, until ${l.until.slice(0, 10)}${l.pass ? ', with a passcode' : ''}` }); return send(res, 200, plain(l)); }
      if (is('DELETE', 'links', null)) { await this.links.end(l); this.note(req, me, 'Ended a link', { film: l.film, about: l.id, text: `for ${l.who}` }); return send(res, 200, {}); }
    }
    throw new Said(404, 'There is nothing at this address.');
  }
  /** Ask for the password again, as carefully as at the door. */
  private async sure(me: Person, password: unknown, why: string) { const key = `pass:${me.id}`; this.people.attempt(key); if (!(await fits(String(password ?? '').slice(0, 200), me.lock))) throw new Said(403, why); this.people.forgive(key); }
  /** The same thing again within a quarter of an hour is not worth another line. */
  private anew(key: string) { const now = Date.now(), was = this.opening.get(key) ?? 0; if (now - was < 15 * 60_000) return false; if (this.opening.size > 5000) this.opening.clear(); this.opening.set(key, now); return true; }
  private only(ok: boolean) { if (!ok) throw new Said(403, 'You may not do this here.'); }

  private async film(req: IncomingMessage, res: ServerResponse, at: string[], is: (method: string, ...parts: (string | null)[]) => boolean, me: Person) {
    const maker = me.role !== 'viewer', f = this.films, about = (m: Meta) => ({ ...m, ...(f.held(m.id) && { held: f.held(m.id)!.name }) }); if (is('GET', 'films')) return send(res, 200, (await f.list(me)).map(about)); const id = okId(at[1]);
    if (is('PUT', 'films', null)) { this.only(maker); const b = await ask(req, 96 * 1024 * 1024), { meta, fresh } = await f.save(id, me, { film: b.film, rev: Number(b.rev), tab: String(b.tab ?? ''), poster: b.poster }), key = `${id} ${me.id}`; if (fresh) this.note(req, me, 'Put a film on the server', { film: id, text: meta.name }); else if (this.anew(key)) this.note(req, me, 'Changed a film', { film: id }); return send(res, 200, { rev: meta.rev }); }
    const m = await f.need(me, id);
    if (is('GET', 'films', null)) { const got = await f.load(id); this.note(req, me, 'Opened a film', { film: id }); return send(res, 200, { meta: about(m), ...got }); }
    if (is('POST', 'films', null, 'hold')) { const b = await ask(req); let r: ReturnType<Films['hold']> = { mine: false }; if (maker) { r = f.hold(id, me, String(b.tab ?? ''), !!b.take); if (r.from) this.note(req, me, 'Took a film over', { film: id, text: `from ${r.from}` }); } const now = (await f.meta(id))!; return send(res, 200, { ...r, rev: now.rev, by: r.by ?? now.by, said: await f.said(id) }); }
    if (is('POST', 'films', null, 'let')) { f.let(id, String((await ask(req)).tab ?? '')); return send(res, 200, {}); }
    if (is('POST', 'films', null, 'said')) { const got = await f.say(id, await ask(req, 8 << 20), me.name); for (const n of got.notes) this.note(req, me, 'Wrote a note', { film: id, text: n.text.slice(0, 200) }); for (const a of got.approvals) this.note(req, me, a.verdict === 'approved' ? 'Approved a version' : 'Asked for changes', { film: id, text: a.version }); return send(res, 200, got); }
    if (is('PATCH', 'films', null)) { this.only(me.role === 'admin' || (maker && m.maker === me.id)); const b = await ask(req); if (b.members !== null && !Array.isArray(b.members)) throw new Said(400, 'Send a list of people.'); const who = b.members === null ? null : [...new Set((b.members as unknown[]).map(okId))].filter((x) => this.people.get(x)); await f.change(id, (x) => { x.members = who; }); this.note(req, me, 'Chose who sees a film', { film: id, text: who ? who.map((x) => this.people.get(x)!.name).join(', ') || 'only its maker' : 'everybody' }); return send(res, 200, {}); }
    if (is('DELETE', 'films', null)) { this.only(me.role === 'admin' || (maker && m.maker === me.id)); for (const l of this.links.of(id)) if (!l.ended) await this.links.end(l); await f.away(id); this.note(req, me, 'Put a film away', { film: id, text: m.name }); return send(res, 200, {}); }
    if (is('POST', 'films', null, 'lacks')) { this.only(maker); return send(res, 200, await f.lacks(id, (await ask(req)).ids)); }
    if (at[2] === 'material' && at.length === 4) { const file = f.material(id, at[3]); if (req.method === 'PUT') { this.only(maker); const h = f.held(id); if (h && h.person !== me.id) throw new Said(423, `${h.name} is working on this film.`); if ((await f.size(file)) !== null) { req.resume(); return send(res, 200, {}); } await f.take(file, req, MOST_MATERIAL); return send(res, 200, {}); } if (req.method === 'GET') return this.file(req, res, file, 'application/octet-stream', { 'content-security-policy': 'sandbox', 'cache-control': 'private, max-age=31536000, immutable' }); }
    if (is('GET', 'films', null, 'versions')) return send(res, 200, await f.versions(id)); if (is('PUT', 'films', null, 'versions', null)) { this.only(maker); const v = await f.keepVersion(id, at[3], await ask(req, 96 * 1024 * 1024), me); this.note(req, me, 'Kept a version', { film: id, text: v.name }); return send(res, 200, v); } if (is('DELETE', 'films', null, 'versions', null)) { this.only(me.role === 'admin' || (maker && m.maker === me.id)); await f.dropVersion(id, at[3]); this.note(req, me, 'Took a version away', { film: id, about: at[3] }); return send(res, 200, {}); }
    if (is('GET', 'films', null, 'links')) { this.only(maker); return send(res, 200, this.links.of(id).map(plain)); } if (is('POST', 'films', null, 'links')) { this.only(maker); const { link, token } = await this.links.make(id, me.name, await ask(req, 16 << 20)); return send(res, 200, { ...plain(link), token }); }
    throw new Said(404, 'There is nothing at this address.');
  }
  /** A file, or the part of it that a player asks for. */
  private async file(req: IncomingMessage, res: ServerResponse, file: string, type: string, more: Record<string, string>) {
    const size = await this.films.size(file); if (size === null) throw new Said(404, 'This file is not here.'); const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? '')); let from = 0, to = size - 1, part = false; if (r && (r[1] || r[2])) { from = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2])); to = r[1] && r[2] ? Math.min(to, Number(r[2])) : to; if (from > to) { res.writeHead(416, { 'content-range': `bytes */${size}` }).end(); return; } part = true; }
    res.writeHead(part ? 206 : 200, { 'content-type': type, 'content-length': to - from + 1, 'accept-ranges': 'bytes', ...(part && { 'content-range': `bytes ${from}-${to}/${size}` }), ...more }); await pipeline(this.films.stream(file, from, to), res).catch(() => {});
  }

  /** Back from the studio's own sign-in service. */
  private async service(req: IncomingMessage, res: ServerResponse, url: URL) {
    const go = (text?: string) => res.writeHead(302, { location: `/${text ? `#trouble=${encodeURIComponent(text)}` : ''}`, 'cache-control': 'no-store', 'set-cookie': [...[res.getHeader('set-cookie') ?? []].flat().map(String), this.cookie(req, 'studio-way', '', { path: '/house/service', age: 0, lax: true })] }).end();
    // Anybody can open this address, so it is counted like any other try, and only what began in this browser is worth a line in the record.
    const from = `ip:${this.ip(req)}`; let began = false; try {
      this.people.attempt(from); const way = this.oidc!.began(this.jar(req)['studio-way'] ?? '', url.searchParams.get('state') ?? ''); began = true; if (url.searchParams.get('error')) throw new Said(403, 'The sign-in service said no.');
      const c = await this.oidc!.finish(way, url.searchParams.get('code') ?? ''); let p = this.people.all.find((x) => x.sub === c.sub) ?? null;
      if (!p) { if (!c.sure) throw new Said(403, `The sign-in service does not say that ${c.email} is confirmed. Whoever runs the studio can choose to trust it, with STUDIO_OIDC_TRUST=yes.`); p = this.people.byEmail(c.email); if (p?.sub) throw new Said(403, 'This address belongs to another account of the sign-in service.'); if (!p && this.set.join?.domains.includes(c.email.split('@')[1])) p = (await this.people.invite({ name: c.name, email: c.email, role: this.set.join.role })).person; if (!p) throw new Said(403, `Nobody has invited ${c.email} yet. Ask an administrator of the studio.`); if (!p.off) { p.sub = c.sub; delete p.invite; if (this.setup && p.role === 'admin') this.setup = ''; await this.people.book.save(); } }
      if (p.off) throw new Said(403, 'This account is switched off.'); this.people.forgive(from); this.enter(req, res, p, 'service'); go();
    } catch (e) { if (!(e instanceof Said)) console.error('[house]', e); const text = e instanceof Said ? e.message : 'The sign-in did not work.'; if (began) this.note(req, null, 'Could not sign in', { text }); go(text); }
  }

  // Links -------------------------------------------------------------------------------------------------------
  private pass(l: Link) { return createHmac('sha256', this.keys.data.sign).update(l.id).digest('base64url'); }
  private async visit(req: IncomingMessage, res: ServerResponse, url: URL) {
    const [, , token, what] = url.pathname.split('/'), ip = this.ip(req), l = this.links.find(token ?? ''), base = `/r/${token}`, html = (status: number, text: string, more = {}) => res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...more }).end(text);
    if (l.pass && !same(this.jar(req)[l.id] ?? '', this.pass(l))) {
      if (what) throw new Said(401, 'Type the passcode first.'); let trouble = ''; if (req.method === 'POST') { const typed = new URLSearchParams((await read(req, 4096)).toString('utf8')).get('pass') ?? '', keys = [`ip:${ip}`, `link:${l.id}`, `who:${l.id} ${ip}`]; this.people.attempt(...keys); if (await this.links.fits(l, typed)) { this.people.forgive(...keys); res.writeHead(303, { location: base, 'cache-control': 'no-store', 'set-cookie': this.cookie(req, l.id, this.pass(l), { path: base, age: 86400 }) }).end(); return; } this.note(req, null, 'Wrong passcode', { film: l.film, about: l.id, name: `Link for ${l.who}` }); trouble = 'That was not the passcode. '; }
      html(trouble ? 403 : 200, words('A film is waiting for you', `${trouble}Type the passcode that the studio gave you.`, `<form method="post"><input name="pass" type="password" aria-label="Passcode" autocomplete="off" autofocus required><button>Open it</button></form>`), { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" }); return;
    }
    if (what === 'film.mp4' && req.method === 'GET') return this.file(req, res, this.links.video(l), 'video/mp4', { 'cache-control': 'private, no-store' });
    if (what === 'notes' && req.method === 'POST') { const b = await ask(req, 4 << 20), page = (await this.links.page(l))!, own = (x: any) => ({ ...x, version: page.version, print: page.print, by: String(x?.by ?? '').slice(0, 80) }), got = await this.films.say(l.film, { notes: (Array.isArray(b.notes) ? b.notes.slice(0, 50) : []).map(own), approvals: (Array.isArray(b.approvals) ? b.approvals.slice(0, 5) : []).map(own) }, null); if (got.notes.length) await this.links.wrote(l, got.notes.map((n) => n.id)); for (const n of got.notes) this.note(req, null, 'Wrote a note', { film: l.film, about: l.id, name: `${n.by} (link for ${l.who})`, text: n.text.slice(0, 200) }); for (const a of got.approvals) this.note(req, null, a.verdict === 'approved' ? 'Approved a version' : 'Asked for changes', { film: l.film, about: l.id, name: `${a.by} (link for ${l.who})`, text: a.version }); return send(res, 200, {}); }
    if (what === 'notes' && req.method === 'GET') { const { film, said } = await this.films.load(l.film), all = [...(film.notes ?? []), ...said.notes].filter((n) => l.notes.includes(n.id)); return send(res, 200, { notes: all.map(({ id, sceneId, frame, text, by, at, state, spot, lines, answers }) => ({ id, sceneId, frame, text, by, at, state, spot, lines, answers })) }); }
    if (!what && req.method === 'GET') { const page = await this.links.page(l); if (!page) throw new Said(410, 'This link has ended.'); this.links.opened(l); if (this.anew(`${l.id} ${ip}`)) this.note(req, null, 'Opened a link', { film: l.film, about: l.id, name: `Link for ${l.who}` }); html(200, reviewPageParts({ ...page, post: `${base}/notes` }, `${base}/film.mp4`).join(''), { 'content-security-policy': "frame-ancestors 'none'" }); return; }
    throw new Said(404, 'There is nothing at this address.');
  }
}

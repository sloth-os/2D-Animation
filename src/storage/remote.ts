import { encodePath, Shelf, ShelfError, type Place } from './shelf.ts';

/** Where the material of films is kept, as chosen in Settings. */
export interface StoreSettings { where: 'browser' | 'webdav' | 'server'; url: string; auth: 'basic' | 'token' | 'none'; user: string; secret: string; remember: boolean }
export const NO_STORE: StoreSettings = { where: 'browser', url: '', auth: 'basic', user: '', secret: '', remember: false };
/** What the studio's server can do for this. */
export interface RelayInfo { /** An address it holds itself, with its sign-in. */ set: string | null; /** Which other servers it passes requests on to. */ any: boolean; hosts: string[] }

/** The address as it will be used, or a sentence that says what is wrong with it. */
export function cleanAddress(text: string): URL {
  const t = text.trim().replace(/^dav(s?):\/\//i, 'http$1://'); let u: URL; if (!t) throw new Error('Enter the address of your WebDAV folder.');
  try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`); } catch { throw new Error('This is not an address.'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('The address starts with https:// or http://.');
  if (u.username || u.password) throw new Error('Leave the name and password out of the address. They have their own fields.');
  u.hash = ''; u.search = ''; if (!u.pathname.endsWith('/')) u.pathname += '/'; return u;
}
const home = (host: string) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(host);
/** Does the sign-in travel where others on the way can read it? */
export const readable = (s: StoreSettings) => { try { const u = cleanAddress(s.url); return s.where === 'webdav' && s.auth !== 'none' && u.protocol === 'http:' && !home(u.hostname); } catch { return false; } };
/** The sign-in is needed again: it was not kept on this device. */
export const locked = (s: StoreSettings) => s.where === 'webdav' && s.auth !== 'none' && !s.secret;
/** Names the server and folder, so that what was saved on another one is not taken for saved here. */
export const serverKey = (s: StoreSettings, relay: RelayInfo | null) => (s.where === 'server' ? relay?.set ?? '' : cleanAddress(s.url).href + (s.auth === 'basic' ? `#${s.user}` : ''));
const base64 = (text: string) => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };

/** The way to the chosen folder: straight there, or through the studio's server where the browser may not go by itself. */
export function placeFor(s: StoreSettings, relay: RelayInfo | null, page: { origin: string; protocol: string } | null): Place {
  if (s.where === 'server') { if (!relay?.set) throw new Error('The studio’s server has no WebDAV address of its own.'); return { base: '/dav-out', root: new URL(relay.set).pathname, target: (p) => ({ 'x-studio-destination': `/${encodePath(p)}` }) }; }
  const u = cleanAddress(s.url), sign: Record<string, string> = s.auth === 'basic' ? { authorization: `Basic ${base64(`${s.user}:${s.secret}`)}` } : s.auth === 'token' ? { authorization: `Bearer ${s.secret}` } : {};
  const direct: Place = { base: u.href, root: u.pathname, headers: sign, target: (p) => ({ destination: u.href + encodePath(p) }) };
  if (page?.origin === u.origin) return direct;
  if (relay && (relay.any || relay.hosts.includes(u.host.toLowerCase()))) return { base: '/dav-out', root: u.pathname, headers: { ...sign, 'x-studio-webdav': u.href }, target: (p) => ({ 'x-studio-destination': `/${encodePath(p)}` }) };
  if (page?.protocol === 'https:' && u.protocol === 'http:' && !home(u.hostname)) throw new Error('A page on https cannot reach a server on http. Use the https address of your server, or run the studio on your own computer.');
  return direct;
}

/** Try the folder the way it will be used: look, make the folders, write, read and remove a small file. */
export async function tryStore(shelf: Shelf, direct: boolean, relay: RelayInfo | null = null): Promise<void> {
  const probe = `Assets/.studio-check-${Math.random().toString(36).slice(2, 8)}`, blob = new Blob(['2D Animation Studio'], { type: 'text/plain' });
  try { if (!(await shelf.about(''))) await shelf.makeRoot(); }
  catch (e) {
    if (e instanceof ShelfError && e.status === 0 && direct) throw new Error('No answer. The server may be off, or it does not let pages from this address call it (CORS). ' + (relay ? 'The studio’s server can pass the requests on once whoever runs it adds your server’s name to STUDIO_WEBDAV_HOSTS.' : 'Run the studio on your own computer with npm start: it passes the requests on, and needs nothing from the server.'));
    if (e instanceof ShelfError && (e.status === 404 || e.status === 409)) throw new Error('There is no such folder on the server.'); throw e;
  }
  if (!(await shelf.about(''))?.folder) throw new Error('There is no such folder on the server.');
  for (const f of ['Assets/Pictures', 'Assets/Sounds', 'Assets/Videos', 'Deliverables']) await shelf.makeFolder(f);
  await shelf.put(probe, blob);
  try { if ((await (await shelf.get(probe)).blob.text()) !== '2D Animation Studio') throw new Error('The server gave back something else than was saved.'); } finally { await shelf.remove(probe).catch(() => {}); }
}

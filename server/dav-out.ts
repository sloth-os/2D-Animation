import type { IncomingMessage, ServerResponse } from 'node:http';
import { request as plain } from 'node:http';
import { request as secure } from 'node:https';
import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import type { Config } from './config.ts';

const METHODS = ['PROPFIND', 'GET', 'HEAD', 'PUT', 'MKCOL', 'MOVE', 'DELETE', 'OPTIONS'], loopback = (host: string) => ['127.0.0.1', '::1', 'localhost'].includes(host);
/** What the page may know: that there is an address here, and which others it may name. Never the sign-in. */
export const davOut = (c: Pick<Config, 'webdavUrl' | 'webdavHosts' | 'host' | 'house'>) => ({ set: c.webdavUrl || null, any: (loopback(c.host) && !c.house) || c.webdavHosts.includes('*'), hosts: c.webdavHosts });

/** Cloud machines hand out their own keys at these addresses, however they are written. */
export const forbidden = (ip: string) => /^(169\.254\.|100\.100\.100\.200$|(::ffff:|64:ff9b::)?(169\.254\.|a9fe:|6464:64c8$)|fe[89ab]|fd00:ec2::254$)/i.test(ip);

/**
 * Passes WebDAV requests of the editor on to the person's own server, which a page may seldom call by itself.
 * To an address the page names only while this server listens to this computer alone and works for one person, or when its host is on the list:
 * otherwise anyone who can open the studio could look around in the network behind it.
 */
export function relayDav(req: IncomingMessage, res: ServerResponse, path: string, c: Config): void {
  const say = (status: number, text: string, more: Record<string, string> = {}) => { req.resume(); if (!req.complete) res.setHeader('connection', 'close'); if (!res.headersSent) res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...more }).end(text); };
  const named = req.headers['x-studio-webdav'], own = !named; let base: URL;
  if (own && !c.webdavUrl) return say(404, 'The studio’s server has no WebDAV address of its own.');
  try { base = new URL(own ? c.webdavUrl : String(named)); } catch { return say(400, 'This is not an address.'); }
  if (!/^https?:$/.test(base.protocol) || base.username || base.password) return say(400, 'This address cannot be used.');
  const info = davOut(c); if (!own && !info.any && !info.hosts.includes(base.host.toLowerCase())) return say(403, `The studio’s server does not pass requests on to ${base.host}. Whoever runs it can allow that with STUDIO_WEBDAV_HOSTS.`);
  const host = base.hostname.replace(/^\[|\]$/g, ''); if (/^metadata\./i.test(host) || (isIP(host) && forbidden(host))) return say(403, 'This address cannot be used.');
  if (!METHODS.includes(req.method ?? '')) return say(405, 'This cannot be done here.');
  const under = (p: string) => { const parts = p.split('/').filter(Boolean); for (const x of parts) { let n; try { n = decodeURIComponent(x); } catch { return null; } if (n === '.' || n === '..' || /[/\\\u0000]/.test(n)) return null; } return `${base.pathname.replace(/\/*$/, '')}/${parts.join('/')}${p.endsWith('/') && parts.length ? '/' : ''}`; };
  const to = under(path), headers: Record<string, string> = { host: base.host }; if (to === null) return say(400, 'This address is not valid.');
  for (const h of ['content-type', 'content-length', 'transfer-encoding', 'depth', 'overwrite', 'if-none-match', 'if-match', 'range']) if (typeof req.headers[h] === 'string') headers[h] = req.headers[h];
  if (own) { if (c.webdavToken) headers.authorization = `Bearer ${c.webdavToken}`; else if (c.webdavUser) headers.authorization = `Basic ${Buffer.from(`${c.webdavUser}:${c.webdavPassword}`).toString('base64')}`; }
  else if (typeof req.headers.authorization === 'string' && !/^Bearer\s+studio_/i.test(req.headers.authorization)) headers.authorization = req.headers.authorization;
  if (req.method === 'MOVE') { const target = under(String(req.headers['x-studio-destination'] ?? '')); if (!target || target.endsWith('/')) return say(400, 'Where to?'); headers.destination = base.origin + target; }

  const out = (base.protocol === 'https:' ? secure : plain)({ protocol: base.protocol, hostname: host, port: base.port || undefined, path: to, method: req.method, headers,
    // A name can point there as well, so what it stands for is looked at too.
    lookup: (name, o, done) => lookup(name, o, (e, found, family) => { const all = e ? [] : Array.isArray(found) ? found.map((x) => x.address) : [found as string]; if (all.some(forbidden)) (done as (e: Error) => void)(new Error('forbidden address')); else (done as (...a: unknown[]) => void)(e, found, family); }) }, (answer) => {
    const status = answer.statusCode ?? 502, back: Record<string, string> = { 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox', 'cache-control': 'no-store' };
    if (status >= 300 && status < 400 && status !== 304) { answer.resume(); let where = ''; try { where = new URL(answer.headers.location ?? '', base).origin + new URL(answer.headers.location ?? '', base).pathname; } catch { /* nowhere */ } return say(421, `The server sends this address on to ${where || 'another one'}. Enter that one instead.`); }
    for (const h of ['content-type', 'content-length', 'etag', 'last-modified', 'dav', 'content-range', 'retry-after']) if (typeof answer.headers[h] === 'string') back[h] = answer.headers[h];
    const ways = String(answer.headers['www-authenticate'] ?? '').toLowerCase(); if (status === 401 && ways) back['x-studio-auth'] = /\bbasic\b/.test(ways) ? 'basic' : /\bdigest\b/.test(ways) ? 'digest' : 'other';
    res.writeHead(status, back); answer.on('error', () => res.destroy()).on('aborted', () => res.destroy()).pipe(res);
  });
  out.setTimeout(120_000, () => out.destroy(new Error('slow')));
  out.on('error', (e: NodeJS.ErrnoException) => { if (res.headersSent) { res.destroy(); return; } const tls = /CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO/.test(`${e.code}`); say(502, tls ? 'The server’s certificate is not one this computer trusts. (Set NODE_EXTRA_CA_CERTS for one of your own.)' : e.code === 'ENOTFOUND' ? `There is no server called ${base.hostname}, or this computer is offline.` : 'The server does not answer.', { 'x-studio-relay': tls ? 'certificate' : 'unreachable' }); });
  res.on('close', () => { if (!res.writableFinished) out.destroy(); }); req.on('aborted', () => out.destroy()); req.pipe(out);
}

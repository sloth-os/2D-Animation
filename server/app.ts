import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { allTools } from '../src/tools/registry.ts';
import { Bridge } from './bridge.ts';
import type { Config } from './config.ts';
import { davOut, relayDav } from './dav-out.ts';
import { Dav, davState } from './dav/dav.ts';
import type { Headless } from './headless.ts';
import type { House } from './house/house.ts';
import { json, read, send, TooBig } from './http.ts';
import { mcpServer, type CallTool } from './mcp.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.2dfilm': 'application/zip',
};
/** What the relay lets through to mm-gateway: making and reading material, never its management side. */
const GATEWAY_PATHS = /^\/(health|v1\/(images|videos|music|audio|voices|models|usage)(\/.*)?)$/;

export interface AppOptions { config: Config; dist?: string; bridge?: Bridge; call?: CallTool; fetch?: typeof fetch; /** The film this server works on by itself, whose material shows in the asset folder. */ film?: Headless | null; /** Accounts and shared films, when several people use this server. */ house?: House | null }

/** The companion server: the web app, an MCP endpoint for it, and relays for what a browser may not call itself. */
export function createApp(o: AppOptions) {
  const { config, house } = o, http = o.fetch ?? fetch, dav = new Dav(config, o.film), first = o.bridge ?? new Bridge();
  /** Everybody has tabs and tool clients of their own: a program that works for one person never reaches another person's film. */
  const desks = new Map<string, { bridge: Bridge; mcp: ReturnType<typeof toNodeHandler> }>(), desk = (id: string) => { let d = desks.get(id); if (!d) { const bridge = id ? new Bridge() : first, call: CallTool = o.call ?? ((n, a, s) => bridge.call(n, a, s)); d = { bridge, mcp: toNodeHandler(createMcpHandler(() => mcpServer(allTools, call), { onerror: (e) => console.error('[mcp]', e.message) })) }; desks.set(id, d); } return d; };
  /** Files that mm-gateway itself reported; the media relay fetches these and nothing else. */
  const media = new Map<string, true>();
  const remember = (uri: unknown) => { if (typeof uri === 'string' && /^https?:/.test(uri)) { media.set(uri, true); if (media.size > 2000) media.delete(media.keys().next().value!); } };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://studio'), path = url.pathname;
    const api = /^\/(mcp|studio|bridge|gateway|llm|mcp-out|dav|dav-out|house|r)(\/|$)/.test(path);
    if (!trusted(req, config)) { send(res, 403, { error: 'This address is not allowed to use the studio server.' }); return true; }
    if (house && /^\/(house|r)\//.test(path)) { await house.handle(req, res, url); return true; }
    const who = house?.who(req) ?? null, open = !house || (!!who && !who.must && who.person.role !== 'viewer' && (!who.key || path === '/mcp'));
    // Windows asks the top of the server first whether it speaks WebDAV at all.
    if (/^\/dav(\/|$)/.test(path) || (path === '/' && ['OPTIONS', 'PROPFIND'].includes(req.method ?? ''))) { if (path === '/') req.url = '/dav/'; if (house && !open && !config.davPassword) { req.resume(); send(res, 401, { error: 'Sign in first.' }); return true; } await dav.handle(req, res, !!house && open); return true; }
    if (!api) return o.dist ? serve(o.dist, path, req, res, !!house) : false;

    if (path === '/studio/info') { if (house && (!who || who.must)) { send(res, 200, { studio: '2d-animation', version: '0.1.0', source: config.source, gateway: false, llm: null, mcp: '/mcp', mcpServers: [], house: house.info(req) }); return true; } send(res, 200, { ...(house && { house: house.info(req) }), studio: '2d-animation', version: '0.1.0', source: config.source, gateway: !!config.gatewayUrl, llm: config.llmUrl ? { model: config.llmModel } : null, mcp: '/mcp', mcpServers: Object.keys(config.mcpServers), files: { ...davState(config), address: '/dav/', password: !!config.davPassword, write: config.davWrite, film: !!o.film }, webdav: davOut(config) }); return true; }
    // Everything below works for somebody, or spends money: only for people who make films.
    if (!open) { req.resume(); send(res, who ? 403 : 401, { error: who ? 'You may not do this here.' : 'Sign in first.' }, who ? {} : { 'www-authenticate': 'Bearer realm="2D Animation Studio"' }); return true; }
    const { bridge, mcp } = desk(who?.person.id ?? '');
    if (path === '/mcp') { await mcp(req, res); return true; }
    if (path === '/bridge/events') { bridge.open(url.searchParams.get('tab') ?? 'tab', req, res); return true; }
    if (path === '/bridge/focus' || path === '/bridge/result') {
      if (req.method !== 'POST' || !json(req)) { send(res, 415, { error: 'Send JSON.' }); return true; }
      const body = JSON.parse((await read(req)).toString('utf8'));
      if (path === '/bridge/focus') bridge.focus(String(body.tab));
      else bridge.result(String(body.tab), String(body.id), { text: String(body.text ?? ''), isError: !!body.isError, images: Array.isArray(body.images) ? body.images : undefined });
      res.writeHead(204).end(); return true;
    }
    if (path === '/dav-out' || path.startsWith('/dav-out/')) { relayDav(req, res, (req.url ?? '').split('?')[0].slice('/dav-out'.length), config); return true; }
    if (path === '/studio/media') {
      const target = url.searchParams.get('url') ?? '';
      if (!media.has(target)) { send(res, 403, { error: 'Only files that mm-gateway made can be fetched here.' }); return true; }
      await relay(req, res, target, FILE, http); return true;
    }
    if (path.startsWith('/gateway/')) {
      const rest = path.slice('/gateway'.length);
      if (!GATEWAY_PATHS.test(rest) || !['GET', 'POST'].includes(req.method ?? '')) { send(res, 404, { detail: 'The studio does not relay this gateway address.', code: 'not_relayed' }); return true; }
      await relay(req, res, config.gatewayUrl + rest + url.search, config.gatewayKey ? { authorization: `Bearer ${config.gatewayKey}` } : {}, http, (text) => { try { for (const out of JSON.parse(text).outputs ?? []) { remember(out.uri); remember(out.cover_uri); } } catch { /* not a task */ } });
      return true;
    }
    if (path.startsWith('/llm/v1/')) {
      const rest = path.slice('/llm/v1'.length);
      if (!config.llmUrl || !/^\/(models|chat\/completions)$/.test(rest)) { send(res, 404, { error: { message: 'This server has no language model set up (LLM_BASE_URL).' } }); return true; }
      await relay(req, res, config.llmUrl + rest, { authorization: `Bearer ${config.llmKey || 'none'}` }, http); return true;
    }
    if (path.startsWith('/mcp-out/')) {
      const server = Object.hasOwn(config.mcpServers, decodeURIComponent(path.slice(9))) ? config.mcpServers[decodeURIComponent(path.slice(9))] : null;
      if (!server) { send(res, 404, { error: 'There is no such MCP server here.' }); return true; }
      await relay(req, res, server.url, server.headers ?? {}, http); return true;
    }
    send(res, 404, { error: 'Not found.' }); return true;
  }
  return {
    bridge: first,
    /** Answers the request, or resolves false when it is not for this server (used inside the Vite dev server). */
    handler: async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
      try { return await handle(req, res); }
      catch (error) {
        if (!res.headersSent) send(res, error instanceof TooBig ? 413 : 500, { error: error instanceof TooBig ? 'That is too large.' : 'The studio server could not answer.' }); else res.destroy();
        if (!(error instanceof TooBig)) console.error(error);
        return true;
      }
    },
  };
}

/** Refuse other websites and rebound DNS names: only pages this server served, and programs, may call it. */
export function trusted(req: Pick<IncomingMessage, 'headers'>, config: Pick<Config, 'allowedHosts'>): boolean {
  const name = (host: string) => host.replace(/:\d+$/, '').toLowerCase(), host = req.headers.host ?? '';
  const known = ['localhost', '127.0.0.1', '[::1]', ...config.allowedHosts];
  if (!known.includes(name(host))) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return req.headers['sec-fetch-site'] !== 'cross-site' || req.headers['sec-fetch-mode'] === 'navigate';
  try { return new URL(origin).host.toLowerCase() === host.toLowerCase(); } catch { return false; }
}

const FORWARD = ['content-type', 'accept', 'authorization', 'idempotency-key', 'if-none-match', 'mcp-protocol-version', 'mcp-session-id', 'mcp-method', 'mcp-name', 'last-event-id'];
const FILE: Record<string, string> = {};
const RETURN = ['content-type', 'etag', 'retry-after', 'location', 'cache-control', 'x-request-id', 'mcp-session-id'];
async function relay(req: IncomingMessage, res: ServerResponse, target: string, extra: Record<string, string>, http: typeof fetch, inspect?: (text: string) => void) {
  const headers: Record<string, string> = {}, stop = new AbortController();
  for (const h of FORWARD) if (typeof req.headers[h] === 'string') headers[h] = req.headers[h];
  // A page's key is meant for the gateway or a tool server, never for wherever a finished file is stored.
  if (extra === FILE || /^Bearer\s+studio_/i.test(headers.authorization ?? '')) delete headers.authorization;
  for (const [h, v] of Object.entries(req.headers)) if (h.startsWith('mcp-param-') && typeof v === 'string') headers[h] = v;
  // The server's own credential wins over anything the page sent.
  for (const [k, v] of Object.entries(extra)) headers[k.toLowerCase()] = v;
  res.on('close', () => stop.abort());
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await read(req);
  let answer: Response;
  try { answer = await http(target, { method: req.method, headers, body: body as never, signal: stop.signal }); }
  catch { if (!res.destroyed) send(res, 502, { detail: 'The studio server is running, but the service behind it did not answer.', code: 'unreachable', error: { message: 'The service did not answer.' } }); return; }
  // What comes back is data for the page, never a page of its own.
  const out: Record<string, string> = { 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox' };
  for (const h of RETURN) { const v = answer.headers.get(h); if (v) out[h] = v; }
  if (inspect && answer.status !== 304 && /json/.test(answer.headers.get('content-type') ?? '')) { const text = await answer.text(); inspect(text); res.writeHead(answer.status, out).end(text); return; }
  res.writeHead(answer.status, out);
  if (answer.body) await pipeline(Readable.fromWeb(answer.body as never), res).catch(() => {}); else res.end();
}

async function serve(dist: string, path: string, req: IncomingMessage, res: ServerResponse, alone: boolean): Promise<boolean> {
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, { error: 'Not allowed.' }); return true; }
  let file: string;
  try { file = normalize(join(dist, decodeURIComponent(path))); } catch { send(res, 400, { error: 'Bad address.' }); return true; }
  if (file !== dist && !file.startsWith(dist + sep)) { send(res, 404, { error: 'Not found.' }); return true; }
  let info = await stat(file).catch(() => null);
  if (info?.isDirectory()) { file = join(file, 'index.html'); info = await stat(file).catch(() => null); }
  if (!info) { send(res, 404, { error: 'Not found.' }); return true; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': info.size, 'cache-control': /\/assets\//.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...(alone && { 'x-frame-options': 'DENY' }) });
  if (req.method === 'HEAD') res.end(); else await pipeline(createReadStream(file), res).catch(() => {});
  return true;
}

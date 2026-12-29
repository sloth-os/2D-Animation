import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, trusted } from '../server/app.ts';
import { readConfig } from '../server/config.ts';
import { allTools, runTool } from '../src/tools/registry.ts';
import { host } from './help.ts';

const film = host(), calls: { url: string; auth: string | null; body?: string }[] = []; let server: Server, bridged: Server, base = '', other = '';
const up = (app: ReturnType<typeof createApp>) => new Promise<Server>((done) => { const s = createServer((q, r) => void app.handler(q, r).then((ok) => ok || r.writeHead(404).end())).listen(0, '127.0.0.1', () => done(s)); });
const at = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
beforeAll(async () => {
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), auth: new Headers(init.headers).get('authorization'), body: init.body?.toString() });
    if (String(url).includes('/v1/images/')) return Response.json({ id: 't', status: 'succeeded', outputs: [{ uri: 'https://files.example/a.png' }] });
    if (String(url) === 'https://files.example/a.png') return new Response('PNG', { headers: { 'content-type': 'image/png' } });
    return Response.json({ status: 'ok' });
  }) as typeof fetch;
  const config = readConfig({ MM_GATEWAY_URL: 'http://gw:8000/', MM_GATEWAY_KEY: 'server-key', LLM_BASE_URL: 'http://llm/v1', LLM_API_KEY: 'llm-key', LLM_MODEL: 'm' });
  server = await up(createApp({ config, fetch: fetcher, call: (n, a) => runTool(allTools, n, a, film.h) })); bridged = await up(createApp({ config, fetch: fetcher })); base = at(server); other = at(bridged);
});
afterAll(() => { server.close(); server.closeAllConnections(); bridged.close(); bridged.closeAllConnections(); });
const raw = (path: string, headers: Record<string, string>) => new Promise<number>((done, no) => request(base + path, { headers }, (r) => { r.resume(); done(r.statusCode!); }).on('error', no).end());

describe('the companion server', () => {
  it('says where its source lies, as the open license asks, unless a paid one says otherwise', async () => {
    expect((await (await fetch(`${base}/studio/info`)).json()).source).toBe('https://github.com/sloth-os/2D-Animation'); expect(readConfig({ STUDIO_SOURCE: 'https://git.example/ours/' }).source).toBe('https://git.example/ours'); expect(readConfig({ STUDIO_SOURCE: 'off' }).source).toBe('');
  });
  it('serves MCP to a client, on the same film', async () => {
    const c = new Client({ name: 'test', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    expect((await c.listTools()).tools).toHaveLength(allTools.length);
    const r = await c.callTool({ name: 'add_scene', arguments: { name: 'From MCP', seconds: 2 } }); expect(r.isError).toBeFalsy(); expect(film.store.project.scenes.at(-1)!.name).toBe('From MCP');
    const look = await c.callTool({ name: 'look', arguments: { scene: 1, at: [0] } }) as any; expect(look.content.some((x: any) => x.type === 'image')).toBe(true);
    expect((await c.callTool({ name: 'delete_scene', arguments: { scene: 'nowhere' } })).isError).toBe(true); await c.close();
  });
  it('still answers clients of the 2025 protocol', async () => {
    const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'old', version: '1' } } }) });
    expect(r.status).toBe(200); expect(await r.text()).toContain('2025-06-18');
  });
  it('turns away other sites and rebound names', async () => {
    expect(await raw('/studio/info', { origin: 'https://evil.example' })).toBe(403); expect(await raw('/studio/info', { host: 'evil.example' })).toBe(403); expect(await raw('/mcp', { 'sec-fetch-site': 'cross-site' })).toBe(403); expect(await raw('/studio/info', { origin: base })).toBe(200);
    expect(trusted({ headers: { host: 'studio.lan:5178', origin: 'http://studio.lan:5178' } } as never, { allowedHosts: ['studio.lan'] })).toBe(true);
  });
  it('relays generation with its own key, and nothing of the management side', async () => {
    calls.length = 0; await fetch(`${base}/gateway/v1/images`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer page' }, body: '{"a":1}' }); expect(calls[0]).toEqual({ url: 'http://gw:8000/v1/images', auth: 'Bearer server-key', body: '{"a":1}' });
    for (const p of ['/gateway/admin/', '/gateway/v1/providers', '/gateway/v1/images/../providers', '/gateway/v1/keys', '/llm/v1/files']) expect((await fetch(base + p)).status, p).toBe(404);
  });
  it('fetches only files the gateway reported, and never sends them a key', async () => {
    const file = `${base}/studio/media?url=${encodeURIComponent('https://files.example/a.png')}`; expect((await fetch(file)).status).toBe(403);
    await fetch(`${base}/gateway/v1/images/t`); calls.length = 0; const r = await fetch(file, { headers: { authorization: 'Bearer page' } }); expect(await r.text()).toBe('PNG'); expect(r.headers.get('content-security-policy')).toBe('sandbox'); expect(calls[0].auth).toBeNull();
    expect((await fetch(`${base}/studio/media?url=${encodeURIComponent('http://169.254.169.254/')}`)).status).toBe(403);
  });
  it('sends a call to the open tab and brings back its answer', async () => {
    const c = new Client({ name: 't', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(`${other}/mcp`)));
    expect((await c.callTool({ name: 'get_film', arguments: {} }) as any).content[0].text).toMatch(/No film is open/);
    const events = await fetch(`${other}/bridge/events?tab=a`), reader = events.body!.pipeThrough(new TextDecoderStream()).getReader(); let text = '';
    const answer = c.callTool({ name: 'get_film', arguments: {} }); while (!text.includes('event: call')) text += (await reader.read()).value; const { id } = JSON.parse(/data: (.*)/.exec(text)![1]);
    await fetch(`${other}/bridge/result`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tab: 'a', id, text: 'the film' }) }); expect((await answer as any).content[0].text).toBe('the film'); await reader.cancel(); await c.close();
  });
});

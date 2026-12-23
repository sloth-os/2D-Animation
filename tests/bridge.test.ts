import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { readConfig } from '../server/config.ts';
import { registerWebMcp, startBridge } from '../src/mcp/bridge.ts';
import { allTools } from '../src/tools/registry.ts';
import { host } from './help.ts';

let server: Server, base = '';
/** Just enough of a browser: an EventSource over fetch, and addresses that start at the page's own. */
class Events extends EventTarget {
  static CLOSED = 2; readyState = 0; onopen?: () => void; onerror?: () => void; private stop = new AbortController();
  constructor(url: string) { super(); void this.read(url); }
  private async read(url: string) {
    const r = await fetch(url, { signal: this.stop.signal }).catch(() => null); if (!r) return; this.readyState = 1; this.onopen?.();
    const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader(); let text = '';
    try { for (;;) { const { value, done } = await reader.read(); if (done) return; text += value; for (let i; (i = text.indexOf('\n\n')) >= 0; text = text.slice(i + 2)) { const m = /event: (\w+)\ndata: (.*)/.exec(text.slice(0, i)); if (m) this.dispatchEvent(new MessageEvent(m[1], { data: m[2] })); } } } catch { /* closed */ }
  }
  close() { this.stop.abort(); }
}
beforeAll(async () => {
  const app = createApp({ config: readConfig({}) }); server = createServer((q, r) => void app.handler(q, r)).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const real = globalThis.fetch; vi.stubGlobal('fetch', (u: string | URL, i?: RequestInit) => real(typeof u === 'string' && u.startsWith('/') ? base + u : u, i)); vi.stubGlobal('EventSource', Events);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' })); vi.stubGlobal('window', new EventTarget());
});
afterAll(() => { vi.unstubAllGlobals(); server.close(); server.closeAllConnections(); });

it('lets an MCP client change the film that is open in a tab, and asks the person before spending', async () => {
  const film = host(), asked: string[] = [], seen: string[] = [];
  const stop = await new Promise<() => void>((done) => { const s = startBridge(film.h, (state) => { if (state === 'on') setTimeout(() => done(s)); }, async (c) => { asked.push(c.name); return false; }, (c, ok) => seen.push(`${c.name} ${ok}`)); });
  const client = new Client({ name: 't', version: '1' }); await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  const call = async (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }) as Promise<any>;
  expect((await call('add_scene', { name: 'Shore', seconds: 3 })).isError).toBeFalsy(); expect(film.store.project.scenes.at(-1)!.name).toBe('Shore');
  const no = await call('generate_image', { prompt: 'x' }); expect(no.isError).toBe(true); expect(no.content[0].text).toMatch(/declined/); expect(asked).toEqual(['generate_image']); expect(seen).toEqual(['add_scene true', 'generate_image false']);
  await client.close(); stop();
});
it('offers the same tools to a browser that has WebMCP', async () => {
  const film = host(), tools = new Map<string, any>(); (document as any).modelContext = { registerTool: (t: any) => { tools.set(t.name, t); } };
  const stop = registerWebMcp(film.h, async () => true, () => {})!; expect(tools.size).toBe(allTools.length);
  const r = await tools.get('add_prop').execute({ scene: 1, kind: 'sunset' }); expect(r.isError).toBe(false); expect(film.store.project.scenes[0].layers).toHaveLength(1); stop();
  delete (document as any).modelContext; expect(registerWebMcp(film.h, async () => true, () => {})).toBeNull();
});

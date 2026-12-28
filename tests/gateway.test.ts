import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { GatewayClient } from '../src/gateway/client.ts';
import { host } from './help.ts';

/** A stand-in that speaks mm-gateway's contract. It is not mm-gateway: scripts/gateway-check.ts tests against that. */
let server: Server, base = ''; const seen: { path: string; key?: string; auth?: string; body?: any }[] = []; let fail = false, polls = 0;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
beforeAll(async () => {
  server = createServer(async (q, r) => {
    let text = ''; for await (const c of q) text += c;
    const body = text ? JSON.parse(text) : undefined, json = (s: number, b: unknown, h = {}) => r.writeHead(s, { 'content-type': 'application/json', ...h }).end(JSON.stringify(b));
    seen.push({ path: `${q.method} ${q.url}`, key: q.headers['idempotency-key'] as string, auth: q.headers.authorization, body });
    if (q.url === '/health') return json(200, { status: 'ok' });
    if (q.method === 'POST') return fail ? json(422, { detail: 'No model can take this request', code: 'no_candidate' }) : json(202, { id: 't1', model: 'stand-in', status: 'pending', outputs: [] });
    if (++polls % 3 === 1) return json(200, { id: 't1', model: 'stand-in', status: 'running', outputs: [] }, { etag: '"a"' });
    if (q.headers['if-none-match'] === '"a"' && polls % 3 === 2) return r.writeHead(304).end();
    json(200, { id: 't1', model: 'stand-in', status: 'succeeded', outputs: [{ uri: PNG, mime_type: 'image/png' }], usage: { cost: 0.02 } });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe('mm-gateway client', () => {
  const client = () => { const c = new GatewayClient({ baseUrl: base, key: 'k' }), wait = c.wait.bind(c); c.wait = (k, i, o) => wait(k, i, { ...o, pollMs: 5 }); return c; };
  it('creates, polls, saves and places a picture, saying where it came from', async () => {
    const { ok, store } = host(undefined, client()); await ok('update_film', { style: 'gouache' });
    const r = await ok('generate_image', { prompt: 'a harbour', scene: 1 });
    expect(r).toMatchObject({ state: 'done', cost_usd: 0.02 });
    const asset = store.project.assets[0], layer = store.project.scenes[0].layers[0];
    expect(asset.provenance).toMatchObject({ origin: 'gateway', model: 'stand-in', taskId: 't1', prompt: expect.stringContaining('harbour') }); expect(layer.content).toMatchObject({ type: 'image', assetId: asset.id });
    const post = seen.find((s) => s.path === 'POST /v1/images')!; expect(post.auth).toBe('Bearer k'); expect(post.key).toMatch(/^job/); expect(JSON.stringify(post.body)).toContain('gouache');
  });
  it('uses the model that is set for the kind when a request names none, and stops asking a service that keeps failing', async () => {
    const h = host(undefined, client()); h.h.prefers = { image: 'house-model' }; seen.length = 0; const asked = () => seen.filter((s) => s.path === 'POST /v1/images').map((s) => s.body.model);
    await h.ok('generate_image', { prompt: 'x' }); await h.ok('generate_image', { prompt: 'x', model: 'default' }); await h.ok('generate_image', { prompt: 'x', model: 'other' }); expect(asked()).toEqual(['house-model', 'house-model', 'other']);
    fail = true; try { for (let i = 0; i < 4; i++) expect((await h.run('generate_image', { prompt: 'x' })).text).toMatch(/could not make it/); expect((await h.run('generate_image', { prompt: 'x' })).text).toMatch(/Do not try again/); expect(asked()).toHaveLength(7); } finally { fail = false; }
  });
  it('knows a picture by its first bytes, and asks for no provider mark when told so', async () => {
    const jpeg = await client().download({ uri: `data:image/png;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]).toString('base64')}` }); expect(jpeg.type).toBe('image/jpeg');
    expect((await client().download({ uri: PNG })).type).toBe('image/png');
    const { ok } = host(undefined, client()); seen.length = 0; await ok('generate_image', { prompt: 'x', watermark: false });
    expect(seen.find((s) => s.path === 'POST /v1/images')!.body.parameters).toMatchObject({ watermark: false });
  });
  it('passes on a refusal, and a second try asks for a new task', async () => {
    const { run, jobs } = host(undefined, client()); fail = true; seen.length = 0;
    const r = await run('generate_image', { prompt: 'x' }); expect(r.isError).toBe(true); expect(r.text).toContain('No model can take this request');
    fail = false; await jobs.start(jobs.jobs[0].id); const keys = seen.filter((s) => s.path.startsWith('POST')).map((s) => s.key); expect(keys[1]).toBe(`${keys[0]}-1`); expect(jobs.jobs[0].state).toBe('done');
  });
  it('holds a request when nobody answers, and never pretends', async () => {
    const { run, jobs, store } = host(undefined, new GatewayClient({ baseUrl: 'http://127.0.0.1:9' })); const r = await run('generate_image', { prompt: 'x' });
    expect(r.isError).toBe(true); expect(r.text).toMatch(/did not answer/); expect(jobs.jobs[0].state).toBe('held'); expect(store.project.assets).toEqual([]);
  });
  it('knows a page that is not mm-gateway', async () => { await expect(new GatewayClient({ baseUrl: base, fetch: async () => new Response('<html>') }).health()).rejects.toThrow(/not mm-gateway/); });
});

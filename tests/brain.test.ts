import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, listModels } from '../src/agents/models.ts';
import { Team } from '../src/agents/team.ts';
import { askModel } from '../src/review/look.ts';
import { allTools } from '../src/tools/registry.ts';
import { host } from './help.ts';

/** A stand-in for Ollama or LM Studio: the OpenAI chat API, streamed, with a fixed script. */
let server: Server, base = ''; const asked: any[] = [];
beforeAll(async () => {
  server = createServer(async (q, r) => {
    if (q.url === '/v1/models') { r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'small-model' }] })); return; }
    let text = ''; for await (const c of q) text += c; const body = JSON.parse(text); asked.push(body);
    const chunk = (delta: unknown, finish: string | null = null) => r.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'small-model', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    if (body.messages.at(-1).role === 'user') { chunk({ role: 'assistant', tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'add_prop', arguments: '{"scene":' } }] }); chunk({ tool_calls: [{ index: 0, function: { arguments: '"1","kind":"sunset"}' } }] }); chunk({}, 'tool_calls'); }
    else { chunk({ role: 'assistant', content: 'There is a ' }); chunk({ content: 'sunset now.' }); chunk({}, 'stop'); }
    r.end('data: [DONE]\n\n');
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => server.close());

it('runs the crew on a local model over the OpenAI chat API', async () => {
  const settings = { brain: 'local' as const, model: 'small-model', key: '', baseUrl: base, images: false };
  expect(await listModels(settings)).toEqual([{ id: 'small-model', name: 'small-model' }]);
  const h = host(), team = new Team({ brain: await connect(settings), host: h.h, tools: allTools, approve: async () => true, onChange: () => {} });
  await team.ask('Make it evening');
  expect(team.entries.filter((e) => e.kind === 'error')).toEqual([]); expect(team.entries.at(-1)!.text).toBe('There is a sunset now.'); expect(h.store.project.scenes[0].layers).toHaveLength(1);
  expect(asked[0].tools.map((t: any) => t.function.name)).toContain('delegate'); expect(asked[0].messages[0].role).toBe('system'); expect(asked[1].messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c1' });
});
it('says so when nothing is chosen', async () => { await expect(connect({ brain: 'local', model: '', key: '', baseUrl: base, images: false })).rejects.toThrow(/Choose a model/); });
it('tells a model that thinks by itself to answer at once when it only looks at a picture', async () => {
  for (const [model, off] of [['qwen3.8-max', false], ['small-model', undefined]] as const) {
    await askModel(await connect({ brain: 'local', model, key: '', baseUrl: base, images: true }))('Look.', 'What is it?', [{ data: 'AA==', mimeType: 'image/jpeg' }]);
    expect(asked.at(-1).enable_thinking).toBe(off);
  }
});

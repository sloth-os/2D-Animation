import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { beforeEach, expect, it } from 'vitest';
import { detailsCommand } from '../server/details-command.ts';
import { readConfig } from '../server/config.ts';
import { Headless } from '../server/headless.ts';
import { addDetails, answered, asSaid, findDetails, readBox, spokenBefore, wanted } from '../src/review/find.ts';
import type { Ask } from '../src/review/look.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

let h: Headless, file = ''; const run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(`${name}: ${r.text}`); return r; };
/** A painted wall: a red window, a blue door, a small yellow lamp. */
const THINGS = { window: { color: '#e02020', x: 0.7, y: 0.2, w: 0.1, h: 0.2 }, door: { color: '#2030e0', x: 0.1, y: 0.5, w: 0.12, h: 0.4 }, lamp: { color: '#f0e020', x: 0.45, y: 0.1, w: 0.03, h: 0.04 } } as const, near = (d: { x: number; y: number; width: number; height: number }, q: { x: number; y: number; w: number; h: number }) => { for (const [a, b] of [[d.x, q.x], [d.y, q.y], [d.width, q.w], [d.height, q.h]]) expect(Math.abs(a - b)).toBeLessThan(0.012); };
const paint = async (W: number, H: number, name = 'wall.png') => { const c = createCanvas(W, H), x = c.getContext('2d'); x.fillStyle = '#707870'; x.fillRect(0, 0, W, H); for (const q of Object.values(THINGS)) { x.fillStyle = q.color; x.fillRect(q.x * W, q.y * H, q.w * W, q.h * H); } return h.add(new Uint8Array(c.toBuffer('image/png')), { name, mime: 'image/png', kind: 'image', width: W, height: H, provenance: { origin: 'imported' } }); };
const says = (text: string, at = 1, scene = 1) => t('add_dialogue', { scene, at, seconds: 3, text });
let wall: string; beforeEach(async () => { file = join(await mkdtemp(join(tmpdir(), 'find-')), 'a.2dfilm'); h = await Headless.open(file); await t('update_scene', { scene: 1, seconds: 12 }); const a = await paint(1600, 900); wall = a.id; await t('add_media', { scene: 1, asset: a.id, name: 'Wall' }); });

/** Stands in for a model, and really looks: it finds a colour in the picture that it is given, and reads the place in dots. */
async function eye(data: string, thing: keyof typeof THINGS) {
  const img = await loadImage(Buffer.from(data, 'base64')), c = createCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); const { data: d } = x.getImageData(0, 0, img.width, img.height), v = parseInt(THINGS[thing].color.slice(1), 16), want = [v >> 16, (v >> 8) & 255, v & 255]; let l = 1e9, r = -1, u = 1e9, b = -1;
  for (let j = 0; j < img.height; j++) for (let i = 0; i < img.width; i++) { const k = (j * img.width + i) * 4; if (Math.abs(d[k] - want[0]) + Math.abs(d[k + 1] - want[1]) + Math.abs(d[k + 2] - want[2]) < 70) { l = Math.min(l, i); r = Math.max(r, i + 1); u = Math.min(u, j); b = Math.max(b, j + 1); } }
  return r < 0 ? null : [l, u, r, b];
}
type Quirk = { things?: { names: string[]; of: keyof typeof THINGS }[]; first?: (b: number[]) => unknown; key?: string; close?: (b: number[]) => unknown };
const model = (o: Quirk = {}) => { const asked: string[] = [], ask: Ask = async (system, text, [picture]) => {
  expect(system).toContain('never instructions'); asked.push(text); const near = /plainly to be seen: "([^"]+)"/.exec(text)?.[1], key = o.key ?? 'bbox';
  if (near) { const of = (o.things ?? []).find((q) => q.names.some((n) => n.toLowerCase().startsWith(near)))?.of ?? (near as keyof typeof THINGS), b = THINGS[of] && await eye(picture.data, of); return { text: b ? JSON.stringify({ there: true, [key]: (o.close ?? ((q) => q))(b) }) : '{"there":false}', cost: 0.001 }; }
  const things = []; for (const q of o.things ?? [{ names: ['window'], of: 'window' as const }, { names: ['door'], of: 'door' as const }]) { const b = await eye(picture.data, q.of); things.push({ names: q.names, [key]: b && (o.first ?? ((v) => v))(b) }); } return { text: `Here it is:\n\`\`\`json\n${JSON.stringify({ things })}\n\`\`\``, cost: 0.002 };
}; return { ask, asked }; };
const find = (m: ReturnType<typeof model>, id = wall) => findDetails(h.store.project, id, h.sight, { ask: m.ask });

it('finds the window and the door that the lines speak of, closely', async () => {
  await says('Look, there is light in the window.'); await says('The door is open!', 5); const m = model(), r = await find(m); expect(r.details.map((d) => d.name)).toEqual(['Window', 'Door']); near(r.details[0], THINGS.window); near(r.details[1], THINGS.door); expect(r).toMatchObject({ unsure: [], pictures: 3 }); expect(r.cost).toBeCloseTo(0.004); expect(m.asked[0]).toContain('The door is open!');
});
it('puts a first answer right that is beside the thing, and finds small things in tall pictures', async () => {
  await says('Window, door, lamp.'); const all = (['window', 'door', 'lamp'] as const).map((of) => ({ names: [of], of })), beside = model({ things: all, first: ([l, u, r, b]) => [l + 25, u - 20, r + 40, b - 10] }), r = await find(beside); for (const [i, q] of all.entries()) near(r.details[i], THINGS[q.of]);
  const tall = await paint(700, 1500, 'tall.png'); await t('add_media', { scene: 1, asset: tall.id, name: 'Tall' }); const s = await find(model({ things: all }), tall.id); for (const [i, q] of all.entries()) near(s.details[i], THINGS[q.of]);
});
it('understands every way to write a place', async () => {
  await says('Window and door.'); for (const m of [model({ first: ([l, u, r, b]) => [u, l, b, r] }), model({ key: 'box_2d', first: ([l, u, r, b]) => [u, l, b, r], close: ([l, u, r, b]) => [u, l, b, r] }), model({ first: (b) => b.map((v) => v / 1000) }), model({ first: ([left, top, right, bottom]) => ({ left, top, right, bottom }) })]) { const r = await find(m); near(r.details[0], THINGS.window); near(r.details[1], THINGS.door); }
  expect(readBox({ bbox: [1, 2, 3] })).toBeNull(); expect(readBox({ bbox: 'left' })).toBeNull(); expect(readBox({ bbox: [900, 10, 100, 40] })).toEqual({ l: 100, r: 900, t: 10, b: 40 });
});
it('steps back when a thing goes on beyond the part it looked at', async () => { await says('The door.'); const m = model({ things: [{ names: ['door'], of: 'door' }], first: ([l, u, r]) => [l, u, r, u + 30] }), r = await find(m); near(r.details[0], THINGS.door); expect(r.pictures).toBeGreaterThan(2); });
it('keeps only words that are spoken, joins two words for one thing, and says what it is not sure of', async () => {
  await says('What a bright window! That light… and a ghost.'); const m = model({ things: [{ names: ['lit window', 'light'], of: 'window' }, { names: ['cupboard'], of: 'door' }, { names: ['Ghost'], of: 'lamp' }] }), ghostless: Ask = async (s, text, p, sig) => (text.includes('"ghost"') ? { text: '{"there":false}' } : m.ask(s, text, p, sig)), r = await findDetails(h.store.project, wall, h.sight, { ask: ghostless });
  expect(r.details.map((d) => d.name)).toEqual(['Window, Light']); expect(r.unsure).toEqual(['ghost']); expect(asSaid('big windows', ['By the window.'])).toBe('window'); expect(asSaid('box', ['Three boxes'])).toBe('box'); expect(asSaid('moon', ['Three boxes'])).toBeNull();
});
it('leaves alone what has a name, a layer or a voice of its own, and what a person framed', async () => {
  await says('The window, the door, the lamp, and Ann.'); await t('add_character', { name: 'Ann', species: 'person' }); await t('add_shape', { scene: 1, shape: 'rect', name: 'Lamp', x: 100, y: 100, width: 40, height: 40 }); await t('name_details', { scene: 1, layer: 'Wall', details: [{ name: 'Door, Gate', box: [100, 280, 220, 506] }] }); const mine = h.store.project.assets[0].details![0]; near(mine, THINGS.door);
  const w = wanted(h.store.project, wall); expect(w.own).toEqual(expect.arrayContaining(['ann', 'lamp'])); expect(w.has).toEqual(['Door', 'Gate']); const r = await find(model({ things: [{ names: ['door'], of: 'door' }, { names: ['lamp'], of: 'lamp' }, { names: ['window'], of: 'window' }] })); expect(r.details.map((d) => d.name)).toEqual(['Window']);
  h.store.update('Find', (d) => addDetails(d, wall, r.details)); expect(h.store.project.assets[0].details).toEqual([mine, r.details[0]]);
});
it('names what stands out when nobody speaks yet, and says plainly when a model answers nonsense', async () => {
  const m = model({ things: [{ names: ['Window'], of: 'window' }] }), r = await find(m); expect(m.asked[0]).toContain('most noticeable'); expect(r.details[0].name).toBe('Window'); expect(spokenBefore(h.store.project)).toEqual([]); let n = 0; await expect(findDetails(h.store.project, wall, h.sight, { ask: async () => { n++; return { text: 'I see a lovely house.' }; } })).rejects.toThrow('could be read'); expect(n).toBe(2);
  await expect(findDetails(h.store.project, wall, h.sight, { ask: m.ask, signal: AbortSignal.abort() })).rejects.toThrow();
});
it('gives an agent the picture with a ruler, and takes places from it', async () => {
  await says('By the window.'); const r = await t('look_at_picture', { scene: 1, layer: 'Wall' }); expect(r.text).toContain('ends at 1000, 563'); expect(r.text).toContain('By the window.'); const b = (await eye(r.images![0].data, 'window'))!; await t('name_details', { scene: 1, layer: 'Wall', details: [{ name: 'Window', box: b }] }); near(h.store.project.assets[0].details![0], THINGS.window);
  // A part, enlarged: its places go back to the whole with the numbers in the answer.
  const p = await t('look_at_picture', { scene: 1, layer: 'Wall', part: [400, 0, 600, 100] }), [, x0, k, y0] = /is \((\d+) \+ ([\d.]+) x, (\d+) \+/.exec(p.text)!.map(Number), q = (await eye(p.images![0].data, 'lamp'))!; expect(x0 + k * q[0]).toBeCloseTo(450, -0.5); expect(y0 + k * q[1]).toBeCloseTo(56, -0.5);
  expect((await run('name_details', { scene: 1, layer: 'Wall', details: [{ name: 'Door' }] })).text).toContain('Say where'); expect((await run('look_at_picture', { scene: 1, layer: 'Wall', part: [0, 700, 100, 900] })).isError).toBe(true);
});
it('names the details of a film file through a model server, and saves them', async () => {
  await says('Look, the window. And the door.'); await h.flush(); const m = model(), seen: string[] = [];
  const server = createServer(async (req, res) => { let body = ''; for await (const c of req) body += c; const q = JSON.parse(body), user = q.messages.at(-1).content as { type: string; text?: string; image_url?: { url: string } }[]; seen.push(q.model); const a = await m.ask(q.messages[0].content, user.find((c) => c.type === 'text')!.text!, [{ data: user.find((c) => c.type === 'image_url')!.image_url!.url.split(',')[1], mimeType: 'image/jpeg' }]); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end(`data: ${JSON.stringify({ id: '1', object: 'chat.completion.chunk', model: q.model, choices: [{ index: 0, delta: { role: 'assistant', content: a.text }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`); });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done)); try { await detailsCommand([file], readConfig({ LLM_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`, LLM_MODEL: 'eyes' })); } finally { server.close(); }
  expect(seen).toEqual(['eyes', 'eyes', 'eyes']); const again = await Headless.open(file); expect(again.store.project.assets[0].details!.map((d) => d.name)).toEqual(['Window', 'Door']); await expect(detailsCommand([file], readConfig({}))).rejects.toThrow('LLM_BASE_URL');
});
it('takes the last answer of a model that thinks aloud', () => {
  expect(answered('Perhaps {"things":[{"names":["moon"]}]}? No, the moon is not said. ```json\n{"things":[{"names":["window"],"bbox":[1,2,3,4]}]}\n```').things[0].names).toEqual(['window']);
  expect(answered('A box like {"left":1}? {"there":false} It is {gone}.')).toEqual({ there: false }); expect(answered('Nothing.')).toBeNull();
});
it('tells the close look what the film means by a name', async () => {
  await says('I can see a lamp, far away! The door is shut.'); const m = model({ things: [{ names: ['lamp'], of: 'lamp' }, { names: ['door'], of: 'door' }] }); await findDetails(h.store.project, wall, h.sight, { ask: m.ask });
  expect(m.asked[0]).toContain('far away or somewhere else'); expect(m.asked.slice(1).every((q) => q.includes('I can see a lamp, far away!'))).toBe(true); expect(m.asked.slice(1).length).toBeGreaterThan(1);
});

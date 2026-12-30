/**
 * Five Lessons: a short film about looking. Each lesson happens in one painting, and is shot with a camera of its own kind. The people are staged with the action tools
 * and drawn by the studio; the five paintings were asked for once each, see places.ts; the tune is played by arithmetic, see score.ts.
 *   node films/lessons/film.ts --scene 1 --sheet /tmp/sheet.jpg --every 0.5     look at a scene
 *   node films/lessons/film.ts --render OUT.mp4                                 make it
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Headless } from '../../server/headless.ts';
import { newProject } from '../../src/engine/defaults.ts';
import { allTools, runTool } from '../../src/tools/registry.ts';
import { mixdown, toWav } from '../../src/engine/mix.ts';
import { SCENES } from './beats.ts';
import { PAINTINGS, PATHS, PLACES } from './places.ts';

const args = process.argv.slice(2), value = (n: string, d?: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d), here = join(dirname(fileURLToPath(import.meta.url)), 'material');
const h = await Headless.open(value('film', '/tmp/lessons.2dfilm')!); h.store.load(newProject());
const go = async (name: string, a: Record<string, unknown>) => { const r = await runTool(allTools, name, a, h as never); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text) as Record<string, unknown>; };
const only = Number(value('scene', '0')), made = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8')) as Record<string, { file: string; mime: string; model: string; cost_usd?: number }>;
await go('update_film', { name: 'Five Lessons', width: 1920, height: 1080, fps: 24, captions: false });
const letters = (await h.add(new Uint8Array(readFileSync(join(here, '..', 'cormorant.woff2'))), { name: 'Cormorant', kind: 'font', mime: 'font/woff2', provenance: { origin: 'upload', license: 'SIL Open Font License 1.1' } as never })).id;
for (const [i, s] of SCENES.entries()) {
  if (only && only !== i + 1) continue; if (i && !only) await go('add_scene', { name: s.name, seconds: s.seconds }); else await go('update_scene', { scene: 1, name: s.name, seconds: s.seconds });
  const m = made[s.place]; await h.add(new Uint8Array(readFileSync(join(here, m.file))), { name: s.place, kind: 'image', mime: m.mime, provenance: { origin: 'gateway', prompt: PAINTINGS[s.place], model: m.model, costUsd: m.cost_usd } });
  const place = PLACES[s.place], camera = (s.fight.camera as Record<string, unknown>[]).map((q) => (typeof q.path === 'string' ? { ...q, path: PATHS[`${s.place} ${q.path}`] ?? PATHS[s.place] } : q));
  const r = await go('stage_fight', { scene: s.name, name: 'Lesson', ...s.fight, camera }); if (r.look_at && value('sheet')) console.log(s.name, r.look_at);
  await go('update_scene', { scene: s.name, seconds: s.seconds }); const p = await go('enter_painting', { scene: s.name, picture: s.place, ...place }); if (value('sheet')) { console.log(JSON.stringify(p)); console.log(((await go('get_fight', { scene: s.name })).camera_notes as string[] | undefined)?.join('\n') ?? 'No camera notes.'); }
  for (const t of s.words ?? []) await go('add_text', { scene: s.name, ...t });
}
h.store.update('Titles in their own letters', (d) => { for (const s of d.scenes) for (const l of s.layers) if (l.content.type === 'text') l.content.font = `font-${letters}`; });
await h.flush(); const sheet = value('sheet');
if (sheet) {
  const s = h.store.project.scenes[0], every = Number(value('every', '0.5')) * 24, from = Number(value('from', '0')) * 24, to = Math.min(s.duration, Number(value('to', '999')) * 24), at: number[] = []; for (let f = from; f < to; f += every) at.push(Math.round(f)); const W = Number(value('wide', '480')), H = (W * 9) / 16, cols = Number(value('cols', '4')), c = createCanvas(W * cols, H * Math.ceil(at.length / cols)), g = c.getContext('2d');
  for (const [i, f] of at.entries()) { const { data } = await h.renderFrame(0, f, W); g.drawImage(await loadImage(Buffer.from(data, 'base64')), (i % cols) * W, Math.floor(i / cols) * H); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.font = '18px sans-serif'; const t = (f / 24).toFixed(2); g.strokeText(t, (i % cols) * W + 8, Math.floor(i / cols) * H + 22); g.fillText(t, (i % cols) * W + 8, Math.floor(i / cols) * H + 22); }
  writeFileSync(sheet, c.toBuffer('image/jpeg', 84));
}
// One scene by itself has no music, so that several can be made at once and joined; --sound writes the sound of the whole film for them.
const out = value('render'), heard = value('sound'); if (out && only) await h.render(out, Number(value('height', '1080')));
else if (out || heard) {
  const { score } = await import('./score.ts'), p = h.store.project, seconds = p.scenes.reduce((a, s) => a + s.duration, 0) / 24;
  const id = (await h.add(new Uint8Array(score(seconds)), { name: 'Five Lessons', kind: 'audio', mime: 'audio/mpeg', provenance: { origin: 'rendered' } })).id; await go('add_sound', { asset: id, track: 'music', at: 0, volume: 0.7 });
  console.log(JSON.stringify(await go('check_film', {})).slice(0, 1500)); await h.flush(); if (heard) writeFileSync(heard, toWav(mixdown(h.store.project, (id) => (h as unknown as { sounds: Map<string, never> }).sounds.get(id) ?? null)) as never); if (out) await h.render(out, Number(value('height', '1080')));
}
h.close(); process.exit(0);

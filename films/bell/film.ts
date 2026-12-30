/**
 * The Bell: a fight without weapons, in a yard that is a 3D set of its own, staged with the action tools. Nobody drew a frame of it and no model was asked for one:
 * every picture is worked out from the beats below. It plays by arithmetic too, see score.ts.
 *   node films/bell/film.ts --sheet /tmp/sheet.jpg --scene 2 --every 0.5     look at it
 *   node films/bell/film.ts --render OUT.mp4                                 make it
 */
import { writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Headless } from '../../server/headless.ts';
import { newProject } from '../../src/engine/defaults.ts';
import { allTools, runTool } from '../../src/tools/registry.ts';
import { SCENES } from './beats.ts';
import { temple } from './temple.ts';

const args = process.argv.slice(2), value = (n: string, d?: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const h = await Headless.open(value('film', '/tmp/bell.2dfilm')!); h.store.load(newProject());
const go = async (name: string, a: Record<string, unknown>) => { const r = await runTool(allTools, name, a, h as never); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text) as Record<string, unknown>; };
const only = Number(value('scene', '0'));
await h.character(temple(), 'Temple');
await go('update_film', { name: 'The Bell', width: 1920, height: 1080, fps: 24, captions: false });
for (const [i, s] of SCENES.entries()) {
  if (only && only !== i + 1) continue; if (i && !only) await go('add_scene', { name: s.name, seconds: s.seconds }); else await go('update_scene', { scene: 1, name: s.name, seconds: s.seconds });
  const r = await go('stage_fight', { scene: s.name, name: 'Fight', ...s.fight }); if (r.look_at) console.log(s.name, r.look_at);
  for (const o of s.own ?? []) { const now = await go('get_fight', { scene: s.name }) as { shots: { id: string; at: number }[] }; await go('change_fight', { scene: s.name, remove: now.shots.filter((q) => q.at >= o.from && q.at < o.to).map((q) => q.id), add_shots: o.shots }); }
  for (const t of s.words ?? []) await go('add_text', { scene: s.name, ...t });
}
await h.flush(); const sheet = value('sheet');
if (sheet) {
  const s = h.store.project.scenes[0], every = Number(value('every', '0.5')) * 24, from = Number(value('from', '0')) * 24, to = Math.min(s.duration, Number(value('to', '999')) * 24), at: number[] = []; for (let f = from; f < to; f += every) at.push(Math.round(f)); const W = 480, H = 270, cols = 4, c = createCanvas(W * cols, H * Math.ceil(at.length / cols)), g = c.getContext('2d');
  for (const [i, f] of at.entries()) { const { data } = await h.renderFrame(0, f, W); g.drawImage(await loadImage(Buffer.from(data, 'base64')), (i % cols) * W, Math.floor(i / cols) * H); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.font = '18px sans-serif'; const t = (f / 24).toFixed(2); g.strokeText(t, (i % cols) * W + 8, Math.floor(i / cols) * H + 22); g.fillText(t, (i % cols) * W + 8, Math.floor(i / cols) * H + 22); }
  writeFileSync(sheet, c.toBuffer('image/jpeg', 82));
}
const out = value('render');
if (out) {
  const { score } = await import('./score.ts'), p = h.store.project, seconds = p.scenes.reduce((a, s) => a + s.duration, 0) / 24;
  const id = (await h.add(new Uint8Array(score(seconds)), { name: 'The Bell', kind: 'audio', mime: 'audio/mpeg', provenance: { origin: 'rendered' } })).id; await go('add_sound', { asset: id, track: 'music', at: 0, volume: 0.7 });
  console.log(JSON.stringify(await go('check_film', {})).slice(0, 1500)); await h.flush(); await h.render(out, Number(value('height', '1080')));
}
h.close(); process.exit(0);

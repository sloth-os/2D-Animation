/**
 * Special Delivery: a post girl, somebody who runs on the roofs, and a parcel. The people, what they hold, the paper birds, the wind and the light are drawn by the studio; the places were painted once each, see places.ts;
 * the voices were spoken once, see lines.ts; the music is played by arithmetic, see score.ts.
 *   node films/parcel/film.ts --scene 1 --sheet /tmp/sheet.jpg --every 0.5     look at a scene
 *   node films/parcel/film.ts --scene 1 --render OUT.mp4                        one scene without music, so that several can be made at once
 *   node films/parcel/film.ts --render OUT.mp4                                 the whole film
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mixdown, toWav } from '../../src/engine/mix.ts';
import { Director } from '../director.ts';
import { LINES } from './lines.ts';
import { PICTURES } from './places.ts';
import { SCENES } from './play.ts';
import { VOICES } from './voices.ts';

type Any = Record<string, any>;
const args = process.argv.slice(2), value = (n: string, d?: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d), here = dirname(fileURLToPath(import.meta.url)), material = join(here, 'material');
const only = Number(value('scene', '0')), d = await Director.open(value('film', `/tmp/parcel${only || ''}.2dfilm`)!, material, {}), h = d.h;
const made = JSON.parse(readFileSync(join(material, 'manifest.json'), 'utf8')) as Record<string, { file: string; mime: string; model: string; cost_usd?: number }>, there = new Set<string>();
const picture = async (name: string) => { if (there.has(name)) return; there.add(name); const cut = join(here, 'pieces', `${name}.webp`); if (existsSync(cut)) await h.add(new Uint8Array(readFileSync(cut)), { name, kind: 'image', mime: 'image/webp', provenance: { origin: 'rendered' } }); else { const m = made[name]; if (!m) { const c = createCanvas(1344, 760), g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 760); f.addColorStop(0, '#8fb9d8'); f.addColorStop(0.46, '#f6e2c0'); f.addColorStop(0.48, '#8aa39a'); f.addColorStop(1, '#5f7a70'); g.fillStyle = f; g.fillRect(0, 0, 1344, 760); console.log(`There is no painting "${name}" yet, so a plain one stands in.`); await h.add(new Uint8Array(c.toBuffer('image/webp')), { name, kind: 'image', mime: 'image/webp', provenance: { origin: 'rendered' } }); return; } await h.add(new Uint8Array(readFileSync(join(material, m.file))), { name, kind: 'image', mime: m.mime, provenance: { origin: 'gateway', prompt: PICTURES[name].words, model: m.model, costUsd: m.cost_usd } }); } };
await d.do('update_film', { name: 'Special Delivery', width: 1920, height: 1080, fps: 24, captions: false });
const letters = (await h.add(new Uint8Array(readFileSync(join(here, '..', 'lessons', 'cormorant.woff2'))), { name: 'Cormorant', kind: 'font', mime: 'font/woff2', provenance: { origin: 'upload', license: 'SIL Open Font License 1.1' } as never })).id;
for (const name of ['Pip', 'Juno', 'Moss']) await d.do('add_character', { name });
for (const [i, s] of SCENES.entries()) {
  if (only && only !== i + 1) continue; if (i && !only) await d.do('add_scene', { name: s.name, seconds: s.seconds }); else await d.do('update_scene', { scene: 1, name: s.name, seconds: s.seconds });
  if (s.into && !only) await d.do('update_scene', { scene: s.name, transition: s.into });
  await picture(s.place.picture as string); for (const q of (s.place.pieces ?? []) as Any[]) await picture(q.picture);
  const r = await d.do('stage_fight', { scene: s.name, name: 'Play', ...s.fight }); await d.do('update_scene', { scene: s.name, seconds: s.seconds }); await d.do('enter_painting', { scene: s.name, ...s.place });
  if (s.things) await d.do('give_things', { scene: s.name, things: s.things }); if (s.powers) await d.do('command_powers', { scene: s.name, add: s.powers });
  for (const l of s.lines ?? []) { const t = await d.do('add_dialogue', { scene: s.name, text: LINES[l.line], at: l.at, character: l.who }); await d.voice(l.line, t.sound, VOICES[l.line[0]], LINES[l.line]); const c = h.store.project.audio.find((q) => q.id === t.sound)!; if (value('sheet')) console.log(l.line, l.at, '→', (l.at + c.duration / 24).toFixed(2)); }
  for (const [who, cues] of Object.entries(s.faces ?? {})) await d.do('act_face', { scene: s.name, layer: who, cues });
  for (const q of s.sounds ?? []) await d.do('add_sound', { scene: s.name, ...q });
  for (const t of s.words ?? []) await d.do('add_text', { scene: s.name, ...t });
  if (value('sheet')) { if (r.look_at) console.log(JSON.stringify(r.look_at).slice(0, 900)); console.log(((await d.do('get_fight', { scene: s.name })).camera_notes as string[] | undefined)?.join('\n').slice(0, 1500) ?? 'No camera notes.'); }
}
h.store.update('Titles in their own letters', (p) => { for (const s of p.scenes) for (const l of s.layers) if (l.content.type === 'text') l.content.font = `font-${letters}`; });
await h.flush(); const sheet = value('sheet');
if (sheet) {
  const s = h.store.project.scenes[0], every = Number(value('every', '0.5')) * 24, from = Number(value('from', '0')) * 24, to = Math.min(s.duration, Number(value('to', '999')) * 24), at: number[] = []; for (let f = from; f < to; f += every) at.push(Math.round(f)); const W = Number(value('wide', '480')), H = (W * 9) / 16, cols = Number(value('cols', '4')), c = createCanvas(W * cols, H * Math.ceil(at.length / cols)), g = c.getContext('2d'), t0 = Date.now();
  for (const [i, f] of at.entries()) { const { data } = await h.renderFrame(0, f, W); g.drawImage(await loadImage(Buffer.from(data, 'base64')), (i % cols) * W, Math.floor(i / cols) * H); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.font = '18px sans-serif'; const t = (f / 24).toFixed(2); g.strokeText(t, (i % cols) * W + 8, Math.floor(i / cols) * H + 22); g.fillText(t, (i % cols) * W + 8, Math.floor(i / cols) * H + 22); }
  writeFileSync(sheet, c.toBuffer('image/jpeg', 86)); console.log(`${((Date.now() - t0) / at.length / 1000).toFixed(2)} s a picture`);
}
const out = value('render'), heard = value('sound'); if (out && only) await h.render(out, Number(value('height', '1080')));
else if (out || heard) {
  const { score } = await import('./score.ts'), p = h.store.project, seconds = p.scenes.reduce((a, s) => a + s.duration, 0) / 24;
  const id = (await h.add(new Uint8Array(score(seconds)), { name: 'Special Delivery', kind: 'audio', mime: 'audio/mpeg', provenance: { origin: 'rendered' } })).id; await d.do('add_sound', { asset: id, track: 'music', at: 0, volume: 0.6 });
  console.log(JSON.stringify(await d.do('check_film', {})).slice(0, 1500)); await h.flush(); if (heard) writeFileSync(heard, toWav(mixdown(h.store.project, (q) => (h as unknown as { sounds: Map<string, never> }).sounds.get(q) ?? null)) as never); if (out) await h.render(out, Number(value('height', '1080')));
}
h.close(); process.exit(0);

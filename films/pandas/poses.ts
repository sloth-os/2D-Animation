/**
 * The biggest blows of the fight drawn as real animation, up to sixteen drawings each where the film had two to four.
 * They are bought four to a picture, so each costs a quarter. What happens in them is in blows.ts.
 *   node films/pandas/poses.ts --make --budget 4.5    make the sheets (MM_GATEWAY_URL, MM_GATEWAY_KEY)    --shots a,b  only these blows
 *   node films/pandas/poses.ts --cels DIR             the drawings cut and laid over each other, with an overview of each blow
 *   node films/pandas/poses.ts --render out.mp4       the first blow: as it was, as it is, and slowly
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { Director } from '../director.ts';
import { BLOWS, sheetName } from './blows.ts';
import { blowCels } from './cels.ts';
import { Cut } from './cut.ts';
import { sheets, STYLE } from './look.ts';

const WHERE = ['Top left', 'Top right', 'Bottom left', 'Bottom right'], SHEET = { width: 2144, height: 1206 };
/** What stays put behind the figures, where it is not the courtyard with its mountains. */
const YARD = 'the ground, the walls, the pillars and the clouds stay', GROVE = 'the bamboo stalks and the sky stay';
const PLACE: Record<string, string> = { meet: YARD, flurry: YARD, spin: YARD, sweep: YARD, cheek: YARD, grab: YARD, struck: YARD, midair: GROVE, spear: GROVE, counter: 'the moon and the clouds stay' };

/** The same moment three times: as it is in the film, with sixteen drawings, and those again at half speed with nothing over them. */
async function compare(cels: Canvas[]) {
  const make = d.generate, INK = ['#0b0a10', '#ffffff', '']; d.generate = false; await d.do('update_film', { width: 1920, height: 1080 });
  const old: Record<string, (string | null)[]> = {}; for (const id of ['hook', 'palm']) { old[id] = []; for (const k of [1, 2, 3]) old[id].push(await d.set(`${id}-${k}`, '', undefined, true)); }
  const fresh: string[] = []; for (const [i, c] of cels.entries()) fresh.push((await d.h.add(new Uint8Array(c.toBuffer('image/webp', 92)), { name: `Blow ${i + 1}`, kind: 'image', mime: 'image/webp', provenance: { origin: 'rendered' } })).id);
  d.missing = []; d.generate = make;
  const label = (c: Cut, text: string) => c.do('add_text', { text, name: 'Label', x: 960, y: 1010, size: 40, weight: 700, color: '#f3efe6', outline: '#0b0a10', pinned: true }), rain = (c: Cut) => c.do('add_prop', { kind: 'rain', name: 'Rain', opacity: 0.32, speed: 1.6, colors: ['#dfeaf5'] });
  // As in edit.ts.
  const a = await Cut.open(d, 'hook', 1.5); await a.drawn(old.hook, [[0, 0], [0.4, 1], [0.95, 2]], { cam: [[0, 1040, 540, 1.12, 'out'], [0.5, 900, 560, 1.16, 'inOut'], [1.5, 960, 540, 1.04]] }); await rain(a); await a.sound('swish', 0.3); await a.fx('speed_lines', 0.36, 0.3, { opacity: 0.6 }); await a.shake(0.4, 14, 0.25); await label(a, 'In the film now: 6 drawings');
  const b = await Cut.open(d, 'palm', 1.7); await b.drawn(old.palm, [[0, 0], [0.25, 1], [1.0, 2]], { cam: [[0, 960, 560, 1.08, 'expo'], [0.3, 1000, 560, 1.24], [0.95, 1000, 560, 1.26, 'hold'], [1.0, 960, 500, 1.02, 'linear'], [1.7, 960, 480, 1.08]] }); await rain(b); await b.hit(0.25, 960, 540, { shake: 30, ink: INK }); await label(b, 'In the film now: 6 drawings');
  // How many film frames each drawing stays: long at the ends of a move, two at its fastest.
  const hold = [9, 3, 2, 3, 2, 5, 3, 6, 3, 2, 2, 8, 4, 4, 6, 24], seq = (slow: number) => { let f = 0; return hold.map((n, i): [number, number] => { const at = (f * slow) / 24; f += n; return [at, i]; }); }, all = hold.reduce((x, y) => x + y) / 24, at = seq(1).map(([t]) => t);
  const c = await Cut.open(d, 'blow', all, { transition: 'fade', transition_seconds: 0.3 }); await c.drawn(fresh, seq(1), { blur: 0, scale: 1.05, cam: [[0, 930, 540, 1.03, 'inOut'], [at[7], 960, 530, 1.05, 'expo'], [at[11], 990, 520, 1.1, 'hold'], [at[12], 990, 520, 1.1, 'out'], [all, 960, 540, 1]] }); await rain(c);
  await c.sound('swish', at[2]); await c.fx('speed_lines', at[2], at[6] - at[2], { opacity: 0.4 }); await c.sound('swish', at[9], { volume: 0.7 }); await c.sound('splash', at[8], { volume: 0.4 }); await c.hit(at[11], 1040, 570, { shake: 34, ink: INK }); await c.sound('splash', at[14], { volume: 0.7 }); await c.shake(at[14], 12, 0.4); await label(c, 'New: 16 drawings, bought four to a picture');
  const s = await Cut.open(d, 'slow', all * 2, { transition: 'fade', transition_seconds: 0.3 }); await s.drawn(fresh, seq(2), { blur: 0, scale: 1 }); await label(s, 'The 16 drawings at half speed, with no effects');
}

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined), url = process.env.MM_GATEWAY_URL;
const d = await Director.open(value('film') ?? '/tmp/poses.2dfilm', value('material') ?? join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: has('make'), budget: Number(value('budget') ?? 0.9), pictures: value('pictures') ?? (has('make') ? undefined : 'any') });
const notes = value('retakes') ?? join(here, 'retakes.json'), again: { takes?: Record<string, number>; sheets?: Record<string, Record<string, string[]>> } = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
d.takes = again.takes ?? {}; for (const [id, sheets] of Object.entries(again.sheets ?? {})) for (const [n, poses] of Object.entries(sheets)) BLOWS[id].sheets[Number(n) - 1] = poses;
const tally = value('tally'); if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });

// What the sheets are drawn from is in the film already. It is only read, never made again here.
const make = d.generate; d.generate = false;
await d.do('update_film', { name: 'Blows, four drawings to a picture', width: 1920, height: 1080, fps: 24, style: STYLE, captions: false }); await sheets(d); for (const b of Object.values(BLOWS)) await d.set(b.ref, '', undefined, true); d.missing = [];
d.generate = make;
await d.do('update_film', { ...SHEET, style: 'a key animation sheet from a hand-drawn 2D anime action film: four finished colour drawings in a grid of two by two, each exactly a quarter of the picture, edge to edge, with no gap, no frame and no numbers. Strong tapered black ink outlines, flat cel shading in two tones, painted background, dramatic rim light, limbs stretched and smeared by speed. Drawn, never 3D, never photographic. No lettering, no speech bubbles, no watermark' });
const only = value('shots')?.split(','), ids = Object.keys(BLOWS).filter((id) => !only || only.includes(id)), jobs = [...ids];
await Promise.all(Array.from({ length: make ? Number(process.env.AT_ONCE) || 6 : 1 }, async () => {
  for (let id = jobs.shift(); id; id = jobs.shift()) for (const [i, poses] of BLOWS[id].sheets.entries()) {
    const b = BLOWS[id], refs = [b.ref, 'bao', 'kuro', ...(i ? [sheetName(id, i)] : [])], gone = poses.some((p) => /(BAO is|both are) gone|out of the picture|upper edge/.test(p));
    const who = b.where || gone ? `${b.where ?? 'BAO is always on the left and KURO always on the right'}. No drawing holds two BAOs or two KUROs${gone ? ', and one who is gone is not drawn' : ''}.` : 'In every drawing exactly one BAO on the left and exactly one KURO on the right, each whole.';
    const made = await d.set(sheetName(id, i + 1), `Picture 1 shows the shot: the place, the camera, the light and the size of the figures. Picture 2 is the model sheet of BAO, the small white panda with the red scarf and the teal jacket. Picture 3 is the model sheet of KURO, the huge panda with the scarred, violet eye, the long charcoal coat and iron bracers.${i ? ' Picture 4 is the sheet before this one: go on from its bottom right drawing.' : ''} Draw four drawings of one continuous movement, a twelfth of a second apart, in a grid of two by two. All four have the very same camera, background and light as picture 1, and ${PLACE[id] ?? 'the ground, the mountains and the bamboo stay'} in the same place in each. Only the two pandas move. ${who} ${poses.map((p, k) => `${WHERE[k]}: ${p}.`).join(' ')}`, refs, true);
    if (!made && make) break; // The next sheet goes on from this one.
  }
}));
console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);

if (value('cels')) for (const id of ids) {
  const { cels, plate, drift } = await blowCels(d, id); if (!cels.length) continue;
  const dir = value('cels')!, all = createCanvas(4 * 480, Math.ceil(cels.length / 4) * 270); mkdirSync(dir, { recursive: true }); console.log(`${id}: moved by ${drift.join(', ')} pixels.`);
  for (const [i, c] of cels.entries()) all.getContext('2d').drawImage(c, (i % 4) * 480, Math.floor(i / 4) * 270, 477, 267);
  writeFileSync(join(dir, `${id}.jpg`), all.toBuffer('image/jpeg', 88)); writeFileSync(join(dir, `${id}-background.jpg`), plate!.toBuffer('image/jpeg', 90));
  if (has('each')) for (const [i, c] of cels.entries()) writeFileSync(join(dir, `${id}-${String(i + 1).padStart(2, '0')}.jpg`), c.toBuffer('image/jpeg', 92));
}
if (value('render')) { await compare((await blowCels(d, 'hook')).cels); await d.h.render(value('render')!, Number(value('height') ?? 1080)); }
await d.h.flush(); d.h.close();
if (d.failed.length) process.exitCode = 1;

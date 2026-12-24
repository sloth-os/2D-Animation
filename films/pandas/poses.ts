/**
 * A trial: one blow of the fight drawn as real animation, sixteen drawings where the film has three. They are bought
 * four to a picture, so each costs a quarter. It is put beside the shot as it is in the film.
 *   node films/pandas/poses.ts --make --budget 0.9    make the sheets (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/pandas/poses.ts --render out.mp4       the old shot, the new one, and the new one slowly    --cels DIR  the drawings alone
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Canvas } from '@napi-rs/canvas';
import { cut, settle } from '../cels.ts';
import { Director } from '../director.ts';
import { Cut } from './cut.ts';
import { sheets, STYLE } from './look.ts';

/** Four sheets of four, read left to right, then the row below. */
export const POSES: string[][] = [
  ['KURO winds up: his whole body is twisted away, his iron fist pulled far back behind his shoulder, his weight on his back leg. BAO stands in front of him with raised guard',
    'KURO steps in and his hips turn, his elbow is high, the fist only starts to come. BAO’s eyes widen, his knees begin to bend',
    'KURO’s arm is halfway round, stretched long by its speed, the fist a big grey smear. BAO bends his knees deeper and his head goes down',
    'KURO’s fist is huge and right before BAO’s face, a finger’s width away. BAO drops under it, his ears pressed flat, his scarf lifted'],
  ['KURO’s fist sweeps through the spot where BAO’s head was a moment ago. BAO is folded low, one paw almost on the ground',
    'BAO is at his very lowest, one paw flat on the wet stone, the other drawn back. KURO’s arm passes over him with a wide grey smear, BAO’s scarf is torn along by the wind',
    'KURO’s arm has gone past and wraps across his own chest, his shoulders turn, his coat whirls round him, he leans too far. BAO, still low, turns his face up to him',
    'KURO is twisted right round by his own blow, his side is open and unguarded, one foot leaves the ground. BAO coils like a spring, his palm drawn back at his hip'],
  ['BAO pushes off with his back leg, the wet stone splashes under his paw, his body begins to stretch. KURO is still twisted',
    'BAO shoots up and forward, his whole body one long stretched diagonal line with speed lines behind him. KURO’s eye goes down to him, too late',
    'BAO’s open palm is a hand’s width from KURO’s open side, his arm straight, his scarf a straight line behind him',
    'BAO’s palm lands in KURO’s side: the fur and the belly are pushed deep in, KURO’s body bends round the blow, his mouth opens'],
  ['the force comes out on the other side: rain and water fly off KURO’s back in the shape of the blow, his coat is blown outwards, both feet leave the ground. BAO holds his arm straight',
    'KURO is pushed back through the air, bent forwards, his arms and coat trailing in front of him. BAO stands in a deep lunge, palm out',
    'KURO lands further back and slides, his feet plough two white tracks of water through the wet stone. BAO still in the lunge, the scarf falls slowly',
    'KURO has stopped, crouched low, one fist on the ground, steam and spray round him, he looks up from under his brows. BAO stands tall again with raised guard'],
];
const WHERE = ['Top left', 'Top right', 'Bottom left', 'Bottom right'], SHEET = { width: 2144, height: 1206 };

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
const notes = value('retakes') ?? join(here, 'retakes.json'), again: { takes?: Record<string, number>; sheets?: Record<string, string[]> } = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
d.takes = again.takes ?? {}; for (const [n, poses] of Object.entries(again.sheets ?? {})) POSES[Number(n) - 1] = poses;
const tally = value('tally'); if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });

// What the sheets are drawn from is in the film already. It is only read, never made again here.
const make = d.generate; d.generate = false;
await d.do('update_film', { name: 'One blow, sixteen drawings', width: 1920, height: 1080, fps: 24, style: STYLE, captions: false }); await sheets(d); await d.set('hook-1', '', undefined, true); d.missing = [];
d.generate = make;
await d.do('update_film', { ...SHEET, style: 'a key animation sheet from a hand-drawn 2D anime action film: four finished colour drawings in a grid of two by two, each exactly a quarter of the picture, edge to edge, with no gap, no frame and no numbers. Strong tapered black ink outlines, flat cel shading in two tones, painted background, dramatic rim light, limbs stretched and smeared by speed. Drawn, never 3D, never photographic. No lettering, no speech bubbles, no watermark' });
for (const [i, poses] of POSES.entries()) {
  const before = `blow-${i}`, refs = ['hook-1', 'bao', 'kuro', ...(i ? [before] : [])];
  const made = await d.set(`blow-${i + 1}`, `Picture 1 shows the shot: the place, the camera, the light and the size of the figures. Picture 2 is the model sheet of BAO, the small white panda with the red scarf and the teal jacket. Picture 3 is the model sheet of KURO, the huge panda with the scarred, violet eye, the long charcoal coat and iron bracers.${i ? ' Picture 4 is the sheet before this one: go on from its bottom right drawing.' : ''} Draw four drawings of one continuous movement, a twelfth of a second apart, in a grid of two by two. All four have the very same camera, background and light as picture 1, and the ground, the mountains and the bamboo stay in the same place in each. Only the two pandas move. In every drawing exactly one BAO on the left and exactly one KURO on the right, each whole. ${poses.map((p, k) => `${WHERE[k]}: ${p}.`).join(' ')}`, refs, true);
  if (!made && make) break;
}
console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);

if (value('cels') || value('render')) {
  const parts = []; for (let i = 0; i < POSES.length; i++) { const id = d.known(`blow-${i + 1}`); if (id) parts.push(...await cut(d.h.material.get(id)!)); }
  const { cels, plate, drift } = settle(parts); console.log(`Moved to lie over the first drawing, in pixels: ${drift.join(', ')}.`);
  if (value('cels')) { const dir = value('cels')!; mkdirSync(dir, { recursive: true }); for (const [i, c] of [...cels, plate].entries()) writeFileSync(join(dir, `${i < cels.length ? String(i + 1).padStart(2, '0') : 'background'}.jpg`), c.toBuffer('image/jpeg', 92)); }
  if (value('render')) { await compare(cels); await d.h.render(value('render')!, Number(value('height') ?? 1080)); }
}
await d.h.flush(); d.h.close();
if (d.failed.length) process.exitCode = 1;

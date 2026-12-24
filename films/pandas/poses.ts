/**
 * A trial: one blow of the fight drawn as real animation, sixteen drawings where the film has three. They are bought
 * four to a picture, so each costs a quarter. It is put beside the shot as it is in the film.
 *   node films/pandas/poses.ts --make --budget 0.9    make the sheets (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/pandas/poses.ts --cels DIR             cut the sheets into drawings, to look at them
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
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

if (value('cels')) {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas'), dir = value('cels')!; mkdirSync(dir, { recursive: true });
  for (let i = 0; i < POSES.length; i++) {
    const id = d.known(`blow-${i + 1}`); if (!id) continue; const im = await loadImage(Buffer.from(d.h.material.get(id)!)), w = im.width / 2, h = im.height / 2;
    for (let k = 0; k < 4; k++) { const c = createCanvas(Math.round(w), Math.round(h)); c.getContext('2d').drawImage(im, (k % 2) * w, (k >> 1) * h, w, h, 0, 0, c.width, c.height); writeFileSync(join(dir, `${String(i * 4 + k + 1).padStart(2, '0')}.png`), c.toBuffer('image/png')); }
  }
}
await d.h.flush(); d.h.close();
if (d.failed.length) process.exitCode = 1;

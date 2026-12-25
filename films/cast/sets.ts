/** The two character sets of the pandas, put together from their sheets in `material/`. */
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import type { Pixels } from '../../src/engine/cutout.ts';
import type { Director } from '../director.ts';
import { lit, relief, type Mood } from '../light.ts';
import { recolour } from './touch.ts';

export const SHEETS = { Sammy: ['views', 'bodies', 'limbs', 'heads', 'sides', 'paws'], Roise: ['r_views', 'r_bodies', 'r_rear', 'r_backs', 'r_limbs', 'r_heads', 'r_sides', 'r_paws'] };
const FACES = ['plain', 'joyful', 'surprised', 'sad', 'angry', 'asleep', 'talking', 'sly'], SIDE = FACES.slice(0, 4), PAWS = ['open', 'point', 'fist', 'thumb', 'relaxed', 'grip', 'offer', 'flat'], ROUND = ['front', 'side', 'back'];
const repaint = async (d: Director, key: string, fn: (p: Pixels) => void) => (await d.h.repaint(d.known(key)!, `${key} touched up`, (p: Pixels) => { fn(p); return { x: 0, y: 0, width: p.width, height: p.height }; })).id;
// Places on the sheets are given as on a copy that is 1200 dots wide.
const K = 2144 / 1200, touch = (d: Director, key: string, spots: [number, number, number, number, number, number][]) => repaint(d, key, (p) => { for (const [x, y, u, v, within, rim] of spots) recolour(p, [x * K, y * K], [u * K, v * K], within, rim); });
/** Paints the backdrop over a part of a sheet. */
const wipe = (p: Pixels, [x, y, w, h]: number[]) => { for (let j = Math.round(y * K); j < (y + h) * K; j++) for (let i = Math.round(x * K); i < (x + w) * K; i++) for (let c = 0; c < 4; c++) p.data[(j * p.width + i) * 4 + c] = p.data[(8 * p.width + 8) * 4 + c]; };

export async function sammy(d: Director) {
  const bodies = await touch(d, 'bodies', [[637, 153, 600, 190, 40, 7], [912, 156, 880, 200, 40, 7], [257, 472, 320, 480, 40, 7], [951, 478, 910, 520, 40, 7]]), limbs = await touch(d, 'limbs', [[118, 175, 105, 420, 17, 0], [317, 175, 285, 400, 17, 0], [490, 172, 520, 400, 17, 0]]);
  const loose = (n: number, seen: string) => ({ asset: bodies, figure: n, seen, without: 'limbs' });
  return d.do('make_set', {
    name: 'Sammy',
    // The one whole drawing gives the skeleton. Its shoulders were found on the waistcoat, so they are given.
    views: [{ asset: 'views', figure: 1, seen: 'front', joints: { left_shoulder: [364, 205], left_elbow: [425, 309], left_hand: [414, 477], right_shoulder: [99, 205], right_elbow: [38, 309], right_hand: [48, 477] } }, loose(1, 'front'), loose(2, 'quarter'), loose(3, 'side'), loose(4, 'quarter_back'), loose(5, 'back'),
      { asset: bodies, figure: 6, seen: 'quarter', pose: 'sit', without: 'arms', joints: { head: [272, 15], neck: [254, 154], hips: [263, 395], left_shoulder: [356, 176], left_elbow: [385, 279], left_hand: [374, 395], right_shoulder: [152, 176], right_elbow: [124, 279], right_hand: [111, 386], left_hip: [308, 377], left_knee: [263, 404], left_foot: [206, 422], right_hip: [174, 368], right_knee: [111, 377], right_foot: [49, 377] } }],
    limbs: [{ asset: limbs, limb: 'arm', seen: ['front', 'side', 'back'] }, { asset: limbs, limb: 'leg', first: 4, seen: ['front', 'side', 'back'] }],
    heads: [{ asset: 'heads', seen: 'quarter', eyes: [{ x: 90, y: 148, size: 14 }, { x: 199, y: 153, size: 21 }], names: ['plain', 'joyful', 'surprised', 'sad', 'angry', 'asleep', 'talking', 'sly'] }, { asset: 'sides', seen: 'side', names: ['plain', 'joyful', 'surprised', 'sad'] }, { asset: 'sides', seen: 'front', first: 5, names: ['plain', 'joyful', 'surprised', 'sad'] }],
    hands: [{ asset: 'paws', names: ['open', 'point', 'fist', 'thumb', 'relaxed', 'grip', 'offer', 'flat'], points: ['up', 'up', 'up', 'up', 'up', 'up', 'left', 'up'] }],
  });
}

export async function roise(d: Director) {
  // The legs were drawn as long as the arms, and would come out at the shoulders. The coat hides where they end. The sleeves have a flap on the shoulder.
  const limbs = await repaint(d, 'r_limbs', (p) => { wipe(p, [630, 170, 520, 168]); wipe(p, [90, 180, 520, 20]); }), loose = (asset: string, n: number, seen: string) => ({ asset, figure: n, seen, without: 'limbs' });
  return d.do('make_set', {
    name: 'Roise',
    views: [{ asset: 'r_views', figure: 1, seen: 'front', joints: { head: [208, 8], neck: [208, 250], hips: [210, 430], left_shoulder: [287, 268], left_elbow: [335, 345], left_hand: [373, 426], right_shoulder: [126, 268], right_elbow: [76, 345], right_hand: [42, 426], left_hip: [263, 478], left_knee: [263, 520], left_foot: [263, 565], right_hip: [158, 478], right_knee: [158, 520], right_foot: [158, 565] } },
      loose('r_bodies', 1, 'front'), loose('r_bodies', 2, 'quarter'), loose('r_bodies', 3, 'side'), loose('r_rear', 4, 'quarter_back'), loose('r_rear', 5, 'back'),
      { asset: 'r_backs', figure: 3, seen: 'quarter', pose: 'sit', without: 'arms', joints: { head: [364, 7], neck: [297, 442], hips: [319, 777], left_shoulder: [449, 470], left_elbow: [531, 610], left_hand: [547, 755], right_shoulder: [205, 470], right_elbow: [152, 590], right_hand: [141, 720], left_hip: [386, 777], left_knee: [319, 822], left_foot: [264, 833], right_hip: [208, 755], right_knee: [141, 788], right_foot: [47, 777] } }],
    limbs: [{ asset: limbs, limb: 'arm', seen: ROUND }, { asset: limbs, limb: 'leg', first: 4, seen: ROUND }],
    heads: [{ asset: 'r_heads', seen: 'quarter', names: FACES }, { asset: 'r_sides', seen: 'side', names: SIDE }, { asset: 'r_sides', seen: 'front', first: 5, names: SIDE }],
    hands: [{ asset: 'r_paws', names: PAWS, size: 1.3 }],
  });
}

/** Lights every piece of a set once, so that it plays in that light in all scenes. */
export async function light(d: Director, name: string, mood: Mood) {
  const set = d.h.store.project.sets!.find((s) => s.name === name)!, tall = set.views[0].ground[1] * set.views[0].scale;
  for (const q of structuredClone([...set.views, ...set.pieces])) { const im = await loadImage(Buffer.from(d.h.material.get(q.assetId)!)), c: Canvas = createCanvas(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); await d.h.replace(q.assetId, new Uint8Array(lit(relief(c, tall / q.scale), mood).toBuffer('image/webp', 90)), 'image/webp'); }
}
/** As evening light falls. */
export const EVENING: Mood = { air: [0.56, 0.55, 0.64], lamps: [], sky: { from: [-0.45, -0.62, 0.62], color: [1, 0.84, 0.62], power: 0.52 }, bounce: [0.1, 0.09, 0.1], dents: 0.4, brush: 0.3 };
/** What nothing in the film plays any more goes out of it. */
export function tidy(d: Director) { const used = JSON.stringify([d.h.store.project.scenes, d.h.store.project.sets]); d.h.store.update('Tidy up', (p) => { p.assets = p.assets.filter((x) => used.includes(x.id)); }); }

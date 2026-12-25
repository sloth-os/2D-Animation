/**
 * Three small scenes with Sammy, and not one drawing made for them: all comes out of the set in `material/`, on places that the
 * Christmas film has painted.
 *   node films/cast/play.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pixels } from '../../src/engine/cutout.ts';
import { spans } from '../../src/engine/film.ts';
import { Director } from '../director.ts';
import { lit, relief, type Mood } from '../light.ts';
import { recolour } from './touch.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), here = dirname(fileURLToPath(import.meta.url)), W = 1920, H = 1080;
const d = await Director.open(value('film') ?? '/tmp/sammy.2dfilm', join(here, 'material')), t = d.do;
for (const key of ['views', 'bodies', 'limbs', 'heads', 'sides', 'paws', 'dawn', 'room', 'lit']) await d.keep(key);
await t('update_film', { name: 'One set of Sammy', width: W, height: H, fps: 24 });

// Places on the sheets are given as on a copy that is 1200 dots wide.
const K = 2144 / 1200, touch = async (key: string, spots: [number, number, number, number, number, number][]) => (await d.h.repaint(d.known(key)!, `${key} touched up`, (p: Pixels) => { for (const [x, y, u, v, within, rim] of spots) recolour(p, [x * K, y * K], [u * K, v * K], within, rim); return { x: 0, y: 0, width: p.width, height: p.height }; })).id;
const bodies = await touch('bodies', [[637, 153, 600, 190, 40, 7], [912, 156, 880, 200, 40, 7], [257, 472, 320, 480, 40, 7], [951, 478, 910, 520, 40, 7]]), limbs = await touch('limbs', [[118, 175, 105, 420, 17, 0], [317, 175, 285, 400, 17, 0], [490, 172, 520, 400, 17, 0]]);
const loose = (n: number, seen: string) => ({ asset: bodies, figure: n, seen, without: 'limbs' });
const made = await t('make_set', {
  name: 'Sammy',
  // The one whole drawing gives the skeleton. Its shoulders were found on the waistcoat, so they are given.
  views: [{ asset: 'views', figure: 1, seen: 'front', joints: { left_shoulder: [364, 205], left_elbow: [425, 309], left_hand: [414, 477], right_shoulder: [99, 205], right_elbow: [38, 309], right_hand: [48, 477] } }, loose(1, 'front'), loose(2, 'quarter'), loose(3, 'side'), loose(4, 'quarter_back'), loose(5, 'back'),
    { asset: bodies, figure: 6, seen: 'quarter', pose: 'sit', without: 'arms', joints: { head: [272, 15], neck: [254, 154], hips: [263, 395], left_shoulder: [356, 176], left_elbow: [385, 279], left_hand: [374, 395], right_shoulder: [152, 176], right_elbow: [124, 279], right_hand: [111, 386], left_hip: [308, 377], left_knee: [263, 404], left_foot: [206, 422], right_hip: [174, 368], right_knee: [111, 377], right_foot: [49, 377] } }],
  limbs: [{ asset: limbs, limb: 'arm', seen: ['front', 'side', 'back'] }, { asset: limbs, limb: 'leg', first: 4, seen: ['front', 'side', 'back'] }],
  heads: [{ asset: 'heads', seen: 'quarter', eyes: [{ x: 90, y: 148, size: 14 }, { x: 199, y: 153, size: 21 }], names: ['plain', 'joyful', 'surprised', 'sad', 'angry', 'asleep', 'talking', 'sly'] }, { asset: 'sides', seen: 'side', names: ['plain', 'joyful', 'surprised', 'sad'] }, { asset: 'sides', seen: 'front', first: 5, names: ['plain', 'joyful', 'surprised', 'sad'] }],
  hands: [{ asset: 'paws', names: ['open', 'point', 'fist', 'thumb', 'relaxed', 'grip', 'offer', 'flat'], points: ['up', 'up', 'up', 'up', 'up', 'up', 'left', 'up'] }],
}); console.log(JSON.stringify(made));

// Every piece is lit once, as evening light falls on it, and then plays in all scenes.
const EVENING: Mood = { air: [0.56, 0.55, 0.64], lamps: [], sky: { from: [-0.45, -0.62, 0.62], color: [1, 0.84, 0.62], power: 0.52 }, bounce: [0.1, 0.09, 0.1], dents: 0.4, brush: 0.3 }, set = d.h.store.project.sets![0], TALL = set.views[0].ground[1] * set.views[0].scale;
for (const q of structuredClone([...set.views, ...set.pieces])) { const im = await loadImage(Buffer.from(d.h.material.get(q.assetId)!)), c: Canvas = createCanvas(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); await d.h.replace(q.assetId, new Uint8Array(lit(relief(c, TALL / q.scale), EVENING).toBuffer('image/webp', 90)), 'image/webp'); }

type Cue = Record<string, unknown>;
const scene = async (name: string, seconds: number, asset: string, first = false) => { const id = first ? d.h.store.project.scenes[0].id : (await t('add_scene', { name, seconds, transition: 'fade', transition_seconds: 0.4 })).id; if (first) await t('update_scene', { scene: id, name, seconds }); await t('add_media', { scene: id, asset: d.known(asset)!, name: 'Place', fill_picture: true }); return id as string; };
const sammy = async (s: string, place: Cue, cues: Cue[]) => {
  // A soft spot of shade goes with the feet, or lies under a figure that sits.
  const wide = (place.height as number) * (place.pose ? 0.86 : 0.56), move = cues.find((q) => q.move_to_x != null); await t('add_shape', { scene: s, shape: 'ellipse', name: 'Shade', x: place.x, y: (place.y as number) - (place.pose ? 14 : 4), width: wide, height: wide * 0.13, fill: '#0a1024', opacity: 0.4 }); if (move) await t('animate', { scene: s, layer: 'Shade', keys: [{ at: move.at, x: place.x, ease: 'linear' }, { at: (move.at as number) + (move.move_seconds as number), x: move.move_to_x }] });
  await t('place_set', { scene: s, set: 'Sammy', name: 'Sammy', ...place }); await t('direct_puppet', { scene: s, layer: 'Sammy', cues }); }, sound = (s: string, effect: string, at: number, volume = 0.5, seconds?: number) => t('add_sound', { scene: s, effect, at, volume, ...(seconds && { seconds }) });

const a = await scene('Out for a walk', 9, 'dawn', true);
await sammy(a, { x: 2060, y: 1000, height: 640, facing: 'left' }, [{ at: 0, act: 'walk', move_to_x: 1130, move_seconds: 4.4 }, { at: 4.9, turn_to: 'front', turn_seconds: 0.5 }, { at: 5.4, act: 'wave' }, { at: 7.6, act: 'breathe', turn_to: 'half_left' }]);
await t('act_face', { scene: a, layer: 'Sammy', cues: [{ at: 0, mood: 'plain' }, { at: 5.6, mood: 'happy' }] });
await t('animate', { scene: a, layer: 'camera', keys: [{ at: 0, x: 1010, y: 570, zoom: 1.08, ease: 'inOut' }, { at: 5, x: 1030, y: 590, zoom: 1.13, ease: 'inOut' }, { at: 9, x: 1060, y: 620, zoom: 1.26 }] });
await sound(a, 'wind', 0, 0.16, 9);

const b = await scene('Who is there?', 12, 'room');
await sammy(b, { x: 900, y: 1010, height: 780, facing: 'half_right' }, [{ at: 0, act: 'look' }, { at: 2.4, act: 'breathe', turn_to: 'half_right', head: 'surprised' }, { at: 3.3, turn_to: 'away', turn_seconds: 0.55 }, { at: 5, turn_to: 'half_left', turn_seconds: 0.5, head: 'auto' }, { at: 5.9, turn_to: 'front', act: 'shrug', left_hand: 'offer', right_hand: 'offer' }, { at: 7.9, turn_to: 'half_right', act: 'breathe', left_hand: 'auto', right_hand: 'thumb' }, { at: 8.4, act: 'point', head: 'sly', right_hand: 'auto' }, { at: 10.6, act: 'laugh', head: 'auto' }]);
await t('animate', { scene: b, layer: 'camera', keys: [{ at: 0, x: 960, y: 560, zoom: 1.04, ease: 'inOut' }, { at: 5, x: 940, y: 560, zoom: 1.12, ease: 'inOut' }, { at: 12, x: 930, y: 500, zoom: 1.3 }] });
await sound(b, 'door', 2, 0.7); await sound(b, 'giggle', 10.6, 0.4);

const c = await scene('By the fire', 11, 'lit');
await sammy(c, { x: 1010, y: 1015, height: 780, facing: 'half_left', pose: 'sit' }, [{ at: 0, act: 'breathe' }, { at: 1.6, act: 'laugh' }, { at: 3.8, act: 'talk', head: 'talking' }, ...[4.05, 4.25, 4.6, 4.8, 5.1, 5.35, 5.6].map((at, i) => ({ at, head: i % 2 ? 'talking' : 'plain' })), { at: 6, act: 'breathe', head: 'plain' }, { at: 7.4, head: 'asleep', act: 'breathe' }]);
await t('animate', { scene: c, layer: 'camera', keys: [{ at: 0, x: 900, y: 580, zoom: 1.1, ease: 'inOut' }, { at: 6, x: 960, y: 640, zoom: 1.3, ease: 'inOut' }, { at: 11, x: 990, y: 600, zoom: 1.6 }] });
await sound(c, 'fire', 0, 0.3, 11);
for (const s of [a, b, c]) { await t('add_prop', { scene: s, kind: 'vignette', name: 'Dark corners', opacity: 0.55 }); if (s === a) await t('add_prop', { scene: s, kind: 'snow', name: 'Snow', opacity: 0.55 }); }
await t('add_sound', { music: 'lullaby', volume: 0.4 });

// The sheets have done their work: only what plays stays in the film.
const used = JSON.stringify([d.h.store.project.scenes, d.h.store.project.sets]); d.h.store.update('Tidy up', (p) => { p.assets = p.assets.filter((x) => used.includes(x.id)); });
const film = d.h.store.project, all = spans(film), frames = value('frames'), out = value('render');
if (frames) for (const at of (value('at') ?? '1').split(',').map(Number)) { const f = Math.round(at * 24), i = all.findIndex((s, n) => f >= s.start && (n === all.length - 1 || f < all[n + 1].start)); const r = await d.h.renderFrame(i, f - all[i].start, 960); writeFileSync(`${frames}-${at}.jpg`, Buffer.from((r as { data: string }).data, 'base64')); }
if (out) await d.h.render(out, H);
await d.h.flush(); d.h.close(); process.exit(0);

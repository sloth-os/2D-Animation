/**
 * Sammy and Roise together, out of their two sets: they meet, look at the tree and end at the fire. No drawing was made for it.
 *   node films/cast/both.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { EVENING, light, roise, sammy, SHEETS } from './sets.ts';
import { stage, value } from './stage.ts';

// Roise reaches up to Sammy's belly, and the hat a little further.
const W = 1920, H = 1080, SMALL = 0.7, d = await Director.open(value('film') ?? '/tmp/both.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material')), t = d.do;
for (const key of [...SHEETS.Sammy, ...SHEETS.Roise, 'dawn', 'bigtree', 'lit']) await d.keep(key);
await t('update_film', { name: 'Two sets, one evening', width: W, height: H, fps: 24 });
console.log(JSON.stringify(await sammy(d))); console.log(JSON.stringify(await roise(d))); await light(d, 'Sammy', EVENING); await light(d, 'Roise', EVENING);
const { scene, figure, camera, sound, finish } = stage(d), prop = (s: string, kind: string, name: string, opacity: number) => t('add_prop', { scene: s, kind, name, opacity });

const a = await scene('There you are!', 8, 'dawn');
await figure(a, 'Sammy', { x: 1330, y: 985, height: 660, facing: 'half_right' }, [{ at: 0, act: 'look' }, { at: 1.5, turn_to: 'half_left', act: 'breathe', head: 'surprised' }, { at: 2.5, act: 'wave', head: 'joyful' }, { at: 4.9, act: 'laugh' }, { at: 6.8, act: 'breathe', head: 'auto' }]);
await figure(a, 'Roise', { x: -160, y: 1010, height: 660 * SMALL, facing: 'right' }, [{ at: 0.3, act: 'run', move_to_x: 830, move_seconds: 2.4 }, { at: 3, turn_to: 'half_right', act: 'wave', head: 'joyful' }, { at: 4.8, act: 'jump', head: 'joyful' }, { at: 6.2, act: 'breathe', turn_to: 'front', head: 'auto' }]);
await camera(a, [[0, 960, 540, 1.02], [3, 990, 580, 1.1], [8, 1060, 640, 1.3]]);
await sound(a, 'wind', 0, 0.14, 8); await sound(a, 'giggle', 4.9, 0.35);

const b = await scene('The tree', 10, 'bigtree');
await figure(b, 'Sammy', { x: 1500, y: 1030, height: 640, facing: 'half_away_left' }, [{ at: 0, act: 'breathe' }, { at: 3.4, turn_to: 'half_left', act: 'nod' }, { at: 5.4, act: 'point', head: 'joyful' }, { at: 7.6, turn_to: 'front', act: 'laugh' }]);
await figure(b, 'Roise', { x: 480, y: 1035, height: 640 * SMALL, facing: 'away' }, [{ at: 0, act: 'breathe' }, { at: 1.4, act: 'point' }, { at: 3.1, turn_to: 'half_right', act: 'talk', head: 'surprised' }, { at: 3.9, act: 'talk', head: 'plain' }, { at: 5.6, act: 'look', head: 'auto' }, { at: 7.2, turn_to: 'front', act: 'cheer' }]);
await camera(b, [[0, 960, 540, 1.005], [5, 968, 552, 1.06], [10, 978, 572, 1.14]]);
await sound(b, 'sparkle', 0.4, 0.4); await sound(b, 'chime', 7.2, 0.4);

const c = await scene('Warm again', 11, 'lit');
await figure(c, 'Sammy', { x: 1190, y: 1000, height: 760, facing: 'half_left', pose: 'sit' }, [{ at: 0, act: 'breathe' }, { at: 2.6, act: 'laugh' }, { at: 4.8, act: 'breathe', head: 'plain' }, { at: 6.6, act: 'nod' }, { at: 8.8, act: 'breathe', head: 'asleep' }]);
await figure(c, 'Roise', { x: 690, y: 1030, height: 760 * SMALL, facing: 'half_right', pose: 'sit' }, [{ at: 0, act: 'talk', head: 'talking' }, ...[0.3, 0.5, 0.8, 1, 1.35, 1.6, 1.9, 2.1].map((at, i) => ({ at, head: i % 2 ? 'talking' : 'plain' })), { at: 2.5, act: 'laugh' }, { at: 4.8, act: 'breathe', head: 'plain' }, { at: 6, head: 'asleep' }]);
await camera(c, [[0, 940, 560, 1.06], [5, 950, 620, 1.2], [11, 960, 640, 1.42]]);
await sound(c, 'fire', 0, 0.3, 11); await sound(c, 'giggle', 2.5, 0.35);
for (const s of [a, b, c]) { await prop(s, 'vignette', 'Dark corners', 0.5); if (s !== c) await prop(s, 'snow', 'Snow', 0.55); }
await t('add_sound', { music: 'lullaby', volume: 0.4 });
await finish(H);

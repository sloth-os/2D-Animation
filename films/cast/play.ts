/**
 * Three small scenes with Sammy, and not one drawing made for them: all comes out of the set in `material/`, on places that the
 * Christmas film has painted.
 *   node films/cast/play.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { EVENING, light, sammy, SHEETS } from './sets.ts';
import { stage, value } from './stage.ts';

const W = 1920, H = 1080, d = await Director.open(value('film') ?? '/tmp/sammy.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material')), t = d.do;
for (const key of [...SHEETS.Sammy, 'dawn', 'room', 'lit']) await d.keep(key);
await t('update_film', { name: 'One set of Sammy', width: W, height: H, fps: 24 });

console.log(JSON.stringify(await sammy(d))); await light(d, 'Sammy', EVENING);

const { scene, figure, camera, sound, finish } = stage(d);
const a = await scene('Out for a walk', 9, 'dawn');
await figure(a, 'Sammy', { x: 2060, y: 1000, height: 640, facing: 'left' }, [{ at: 0, act: 'walk', move_to_x: 1130, move_seconds: 4.4 }, { at: 4.9, turn_to: 'front', turn_seconds: 0.5 }, { at: 5.4, act: 'wave' }, { at: 7.6, act: 'breathe', turn_to: 'half_left' }]);
await t('act_face', { scene: a, layer: 'Sammy', cues: [{ at: 0, mood: 'plain' }, { at: 5.6, mood: 'happy' }] });
await camera(a, [[0, 1010, 570, 1.08], [5, 1030, 590, 1.13], [9, 1060, 620, 1.26]]);
await sound(a, 'wind', 0, 0.16, 9);

const b = await scene('Who is there?', 12, 'room');
await figure(b, 'Sammy', { x: 900, y: 1010, height: 780, facing: 'half_right' }, [{ at: 0, act: 'look' }, { at: 2.4, act: 'breathe', turn_to: 'half_right', head: 'surprised' }, { at: 3.3, turn_to: 'away', turn_seconds: 0.55 }, { at: 5, turn_to: 'half_left', turn_seconds: 0.5, head: 'auto' }, { at: 5.9, turn_to: 'front', act: 'shrug', left_hand: 'offer', right_hand: 'offer' }, { at: 7.9, turn_to: 'half_right', act: 'breathe', left_hand: 'auto', right_hand: 'thumb' }, { at: 8.4, act: 'point', head: 'sly', right_hand: 'auto' }, { at: 10.6, act: 'laugh', head: 'auto' }]);
await camera(b, [[0, 960, 560, 1.04], [5, 940, 560, 1.12], [12, 930, 500, 1.3]]);
await sound(b, 'door', 2, 0.7); await sound(b, 'giggle', 10.6, 0.4);

const c = await scene('By the fire', 11, 'lit');
await figure(c, 'Sammy', { x: 1010, y: 1015, height: 780, facing: 'half_left', pose: 'sit' }, [{ at: 0, act: 'breathe' }, { at: 1.6, act: 'laugh' }, { at: 3.8, act: 'talk', head: 'talking' }, ...[4.05, 4.25, 4.6, 4.8, 5.1, 5.35, 5.6].map((at, i) => ({ at, head: i % 2 ? 'talking' : 'plain' })), { at: 6, act: 'breathe', head: 'plain' }, { at: 7.4, head: 'asleep', act: 'breathe' }]);
await camera(c, [[0, 900, 580, 1.1], [6, 960, 640, 1.3], [11, 990, 600, 1.6]]);
await sound(c, 'fire', 0, 0.3, 11);
for (const s of [a, b, c]) { await t('add_prop', { scene: s, kind: 'vignette', name: 'Dark corners', opacity: 0.55 }); if (s === a) await t('add_prop', { scene: s, kind: 'snow', name: 'Snow', opacity: 0.55 }); }
await t('add_sound', { music: 'lullaby', volume: 0.4 });

// The sheets have done their work.
await finish(H);

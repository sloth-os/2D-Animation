/**
 * Sammy and Roise hold things: a lantern, a mug and a present, all three drawn in code. No drawing was made for it.
 *   node films/cast/hands.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { EVENING, light, roise, sammy, SHEETS } from './sets.ts';
import { stage, value } from './stage.ts';

const W = 1920, H = 1080, SMALL = 0.7, d = await Director.open(value('film') ?? '/tmp/hands.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material')), t = d.do;
for (const key of [...SHEETS.Sammy, ...SHEETS.Roise, 'yard', 'room', 'lit']) await d.keep(key);
await t('update_film', { name: 'Hold this', width: W, height: H, fps: 24 });
console.log(JSON.stringify(await sammy(d))); console.log(JSON.stringify(await roise(d))); await light(d, 'Sammy', EVENING); await light(d, 'Roise', EVENING);
const { scene, figure, camera, sound, finish } = stage(d), prop = (s: string, kind: string, name: string, more: Record<string, unknown> = {}) => t('add_prop', { scene: s, kind, name, ...more });
const hold = async (s: string, layer: string, cues: Record<string, unknown>[], more: Record<string, unknown> = {}) => { const r = await t('hold_object', { scene: s, layer, cues, ...more }); if (r.warnings) console.log(layer, r.warnings); };

// The lantern swings along, and goes up when somebody comes.
const a = await scene('Who comes there?', 10, 'yard');
await figure(a, 'Roise', { x: -190, y: 1000, height: 640 * SMALL, facing: 'right' }, [{ at: 3.9, act: 'run', move_to_x: 860, move_seconds: 2.3 }, { at: 6.5, turn_to: 'half_right', act: 'wave', head: 'joyful' }, { at: 8.6, act: 'breathe', head: 'auto' }]);
await figure(a, 'Sammy', { x: 2090, y: 985, height: 640, facing: 'left' }, [{ at: 0, act: 'walk', move_to_x: 1330, move_seconds: 3.2 }, { at: 3.5, turn_to: 'half_left', act: 'look', head: 'surprised' }, { at: 6.3, act: 'breathe', head: 'joyful' }, { at: 7.6, act: 'laugh' }, { at: 9, act: 'breathe', head: 'auto' }]);
await prop(a, 'lantern', 'Lantern', { x: 1700, y: 900, scale: 0.86 });
await hold(a, 'Lantern', [{ at: 0, by: 'Sammy', hand: 'left', way: 'low' }, { at: 4, by: 'Sammy', hand: 'right', way: 'high', takes: 0.45 }, { at: 8.6, by: 'Sammy', hand: 'right', way: 'out', takes: 0.7 }]);
await camera(a, [[0, 1010, 560, 1.06], [4, 1010, 590, 1.12], [10, 1060, 640, 1.34]]);
await sound(a, 'footsteps', 0, 0.35, 3.2); await sound(a, 'wind', 0, 0.12, 10); await sound(a, 'giggle', 7.6, 0.3);

// A mug is taken from the bench, carried over and handed on.
const b = await scene('Something hot', 13, 'room');
await figure(b, 'Roise', { x: 560, y: 1010, height: 780 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'shiver' }, { at: 2.6, act: 'breathe', head: 'surprised' }, { at: 4.4, act: 'cheer' }, { at: 5.4, act: 'breathe', head: 'auto' }, { at: 9.6, head: 'joyful' }, { at: 10.6, head: 'plain' }]);
await figure(b, 'Sammy', { x: 1200, y: 1000, height: 780, facing: 'right' }, [{ at: 0, act: 'breathe' }, { at: 2.3, turn_to: 'half_left' }, { at: 2.7, act: 'walk', move_to_x: 940, move_seconds: 1.8 }, { at: 4.6, turn_to: 'half_left', act: 'breathe' }, { at: 9.7, act: 'laugh' }, { at: 11.4, act: 'breathe' }]);
await prop(b, 'mug', 'Mug', { x: 1500, y: 640, scale: 1.2, colors: ['#a63a2a', '#d8c29a', '#4a2a1c'] });
await hold(b, 'Mug', [{ at: 1.4, by: 'Sammy', hand: 'left', takes: 0.6 }, { at: 5.9, by: 'Roise', hand: 'right', takes: 0.6 }, { at: 7.6, by: 'Roise', hand: 'right', way: 'mouth', takes: 0.6 }, { at: 9.4, by: 'Roise', hand: 'right', way: 'front' }]);
await camera(b, [[0, 1000, 560, 1.06], [2.4, 1000, 560, 1.08], [6, 860, 610, 1.3], [13, 800, 640, 1.48]]);
await sound(b, 'fire', 0, 0.25, 13); await sound(b, 'footsteps', 2.7, 0.3, 1.7);

// A present needs both hands.
const c = await scene('For you', 13, 'lit');
await figure(c, 'Sammy', { x: 1160, y: 1000, height: 610, facing: 'half_left' }, [{ at: 0, act: 'breathe' }, { at: 1.4, act: 'look', head: 'surprised' }, { at: 3, act: 'breathe', head: 'joyful' }, { at: 7.4, turn_to: 'front', head: 'auto' }, { at: 9.4, act: 'laugh' }]);
await figure(c, 'Roise', { x: -200, y: 1030, height: 610 * SMALL, facing: 'right' }, [{ at: 0.4, act: 'walk', move_to_x: 835, move_seconds: 3.6 }, { at: 4.2, turn_to: 'half_right', act: 'breathe' }, { at: 6.6, act: 'cheer' }, { at: 9.4, act: 'jump' }, { at: 11.4, act: 'breathe', head: 'joyful' }]);
await prop(c, 'gift', 'Present', { x: 300, y: 800, scale: 1.15, colors: ['#8f2b2f', '#dcb765'] });
await hold(c, 'Present', [{ at: 0, by: 'Roise' }, { at: 5.6, by: 'Sammy', takes: 0.6 }, { at: 8.2, by: 'Sammy', way: 'high', takes: 0.6 }, { at: 10.6, by: 'Sammy', way: 'front', takes: 0.6 }]);
await camera(c, [[0, 930, 560, 1.04], [4.4, 960, 570, 1.1], [7.6, 970, 535, 1.1], [13, 980, 560, 1.13]]);
await sound(c, 'fire', 0, 0.25, 13); await sound(c, 'sparkle', 8.3, 0.4); await sound(c, 'giggle', 9.5, 0.35);
for (const s of [a, b, c]) { await prop(s, 'vignette', 'Dark corners', { opacity: 0.5 }); if (s === a) await prop(s, 'snow', 'Snow', { opacity: 0.55 }); }
await t('add_sound', { music: 'lullaby', volume: 0.4 });
await finish(H);

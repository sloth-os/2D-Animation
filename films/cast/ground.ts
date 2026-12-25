/**
 * Sammy and Roise bend down: a present in the snow, a candy cane on the floor, and both put down under the tree. No drawing was made for it.
 *   node films/cast/ground.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { EVENING, light, roise, sammy, SHEETS } from './sets.ts';
import { stage, value } from './stage.ts';

const W = 1920, H = 1080, SMALL = 0.7, d = await Director.open(value('film') ?? '/tmp/ground.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material')), t = d.do;
for (const key of [...SHEETS.Sammy, ...SHEETS.Roise, 'yard', 'room', 'lit']) await d.keep(key);
await t('update_film', { name: 'Down in the snow', width: W, height: H, fps: 24 });
await sammy(d); await roise(d); await light(d, 'Sammy', EVENING); await light(d, 'Roise', EVENING);
const { scene, figure, camera, sound, finish } = stage(d), prop = (s: string, kind: string, name: string, more: Record<string, unknown> = {}) => t('add_prop', { scene: s, kind, name, ...more });
const hold = async (s: string, layer: string, cues: Record<string, unknown>[], more: Record<string, unknown> = {}) => { const r = await t('hold_object', { scene: s, layer, cues, ...more }); if (r.warnings) console.log(layer, r.warnings); };
const turn = (s: string, layer: string, keys: [number, number][]) => t('animate', { scene: s, layer, keys: keys.map(([at, rotation]) => ({ at, rotation, ease: 'inOut' })) });
const RED = ['#8f2b2f', '#dcb765'];

// Something lies in the snow.
const a = await scene('What is that?', 10, 'yard');
await figure(a, 'Roise', { x: -170, y: 985, height: 640 * SMALL, facing: 'right' }, [{ at: 0.3, act: 'run', move_to_x: 850, move_seconds: 2.4 }, { at: 2.8, turn_to: 'half_right', act: 'breathe', head: 'surprised' }, { at: 5.6, head: 'joyful' }, { at: 6.3, turn_to: 'front' }, { at: 8.4, act: 'laugh' }]);
await prop(a, 'gift', 'Present', { x: 975, y: 952, scale: 0.85, colors: RED });
await hold(a, 'Present', [{ at: 4.4, by: 'Roise', hand: 'both', takes: 0.9 }]);
await camera(a, [[0, 925, 560, 1.06], [2.6, 930, 640, 1.3], [5, 920, 700, 1.6], [10, 880, 680, 1.55]]);
await sound(a, 'footsteps', 0.3, 0.35, 2.4); await sound(a, 'wind', 0, 0.12, 10); await sound(a, 'giggle', 8.4, 0.35);

// Sammy picks up what fell down, and bends once more to give it.
const b = await scene('You dropped this', 12, 'room');
await figure(b, 'Roise', { x: 520, y: 1010, height: 780 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'sad', head: 'sad' }, { at: 4, act: 'breathe', head: 'surprised' }, { at: 8, head: 'joyful' }, { at: 9.4, act: 'cheer' }, { at: 11, act: 'breathe' }]);
await figure(b, 'Sammy', { x: 1640, y: 1000, height: 780, facing: 'left' }, [{ at: 0, act: 'walk', move_to_x: 1115, move_seconds: 1.7 }, { at: 1.8, act: 'breathe', turn_to: 'half_left' }, { at: 4.9, act: 'walk', turn_to: 'left', move_to_x: 890, move_seconds: 1.3 }, { at: 6.3, turn_to: 'half_left', act: 'breathe' }, { at: 9.2, act: 'laugh' }]);
await prop(b, 'candy_cane', 'Candy cane', { x: 1030, y: 955, scale: 0.8, rotation: 78 });
await hold(b, 'Candy cane', [{ at: 3.2, by: 'Sammy', takes: 0.9 }, { at: 7.4, by: 'Roise', takes: 0.6 }, { at: 9.3, by: 'Roise', way: 'high', takes: 0.4 }]);
await turn(b, 'Candy cane', [[3.2, 78], [4, 6]]);
await camera(b, [[0, 1000, 560, 1.06], [2.6, 1020, 620, 1.2], [5, 960, 610, 1.18], [7.4, 760, 600, 1.28], [12, 740, 600, 1.32]]);
await sound(b, 'fire', 0, 0.25, 12); await sound(b, 'footsteps', 0, 0.3, 1.7); await sound(b, 'footsteps', 4.9, 0.3, 1.3); await sound(b, 'giggle', 9.5, 0.35);

// Both are put down under the tree.
const c = await scene('Under the tree', 12, 'lit');
await figure(c, 'Sammy', { x: 2060, y: 1000, height: 610, facing: 'left' }, [{ at: 0, act: 'walk', move_to_x: 1490, move_seconds: 2.4 }, { at: 2.5, turn_to: 'half_left', act: 'breathe' }, { at: 6.2, act: 'breathe', head: 'joyful' }, { at: 8.8, act: 'laugh' }]);
await figure(c, 'Roise', { x: 520, y: 1020, height: 610 * SMALL, facing: 'right' }, [{ at: 0, act: 'breathe' }, { at: 2.6, act: 'walk', move_to_x: 1050, move_seconds: 1.9 }, { at: 4.6, turn_to: 'half_right', act: 'breathe' }, { at: 7.6, act: 'jump', head: 'joyful' }, { at: 10, act: 'breathe' }]);
await prop(c, 'gift', 'Present', { x: 1330, y: 950, scale: 1.05, colors: RED }); await prop(c, 'candy_cane', 'Candy cane', { x: 1120, y: 945, scale: 0.66 });
await hold(c, 'Present', [{ at: 0, by: 'Sammy', hand: 'both' }, { at: 4, by: 'nobody', to_x: 1330, to_y: 950, takes: 0.9 }]); await hold(c, 'Candy cane', [{ at: 0, by: 'Roise' }, { at: 6, by: 'nobody', to_x: 1140, to_y: 985, takes: 0.8 }]);
await turn(c, 'Candy cane', [[5.3, 0], [6, 78]]);
await camera(c, [[0, 980, 560, 1.05], [3, 1105, 620, 1.2], [6.6, 1170, 660, 1.32], [12, 1100, 610, 1.2]]);
await sound(c, 'fire', 0, 0.25, 12); await sound(c, 'footsteps', 0, 0.3, 2.4); await sound(c, 'footsteps', 2.6, 0.25, 1.9); await sound(c, 'sparkle', 7.6, 0.4);
for (const s of [a, b, c]) { await prop(s, 'vignette', 'Dark corners', { opacity: 0.5 }); if (s === a) await prop(s, 'snow', 'Snow', { opacity: 0.55 }); }
await t('add_sound', { music: 'lullaby', volume: 0.4 });
await finish(H);

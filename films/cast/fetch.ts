/**
 * Sammy and Roise fetch things by themselves: a lantern from the snow, a mug from the bench, a present from under the tree. The script only
 * says who takes what and when. Where they stand, when they set off and how they bend is worked out by the studio. No drawing was made for it.
 *   node films/cast/fetch.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { EVENING, light, roise, sammy, SHEETS } from './sets.ts';
import { stage, value } from './stage.ts';

const W = 1920, H = 1080, SMALL = 0.7, d = await Director.open(value('film') ?? '/tmp/fetch.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material')), t = d.do;
for (const key of [...SHEETS.Sammy, ...SHEETS.Roise, 'yard', 'room', 'lit']) await d.keep(key);
await t('update_film', { name: 'Go and get it', width: W, height: H, fps: 24 });
await sammy(d); await roise(d); await light(d, 'Sammy', EVENING); await light(d, 'Roise', EVENING);
const { scene, figure, camera, sound, finish, shades } = stage(d), prop = (s: string, kind: string, name: string, more: Record<string, unknown> = {}) => t('add_prop', { scene: s, kind, name, ...more });
const hold = async (s: string, layer: string, cues: Record<string, unknown>[], more: Record<string, unknown> = {}) => { const r = await t('hold_object', { scene: s, layer, cues, ...more }); console.log(layer, JSON.stringify(r.holds.map((q: any) => [q.at, q.by, q.hand])), r.warnings ?? ''); };

// A lantern was left in the snow.
const a = await scene('The lantern', 10, 'yard');
await figure(a, 'Sammy', { x: 420, y: 985, height: 640, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'surprised' }, { at: 5.4, head: 'joyful' }, { at: 7.6, turn_to: 'front' }]);
await prop(a, 'lantern', 'Lantern', { x: 1330, y: 925, scale: 0.8 });
await hold(a, 'Lantern', [{ at: 4.8, by: 'Sammy', walks: 'taker', takes: 0.9 }, { at: 7.4, by: 'Sammy', way: 'high', takes: 0.7 }]);
await camera(a, [[0, 925, 560, 1.06], [1.4, 925, 575, 1.1], [4.6, 1180, 640, 1.3], [10, 1160, 600, 1.35]]);
await sound(a, 'wind', 0, 0.12, 10);

// Something hot stands on the bench. Sammy gets it, and brings it to Roise.
const b = await scene('The mug', 12, 'room');
await figure(b, 'Roise', { x: 520, y: 1010, height: 780 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'sad' }, { at: 5.6, head: 'surprised' }, { at: 8, head: 'joyful' }]);
await figure(b, 'Sammy', { x: 860, y: 1000, height: 780, facing: 'half_left' }, [{ at: 0, act: 'breathe' }]);
await prop(b, 'mug', 'Mug', { x: 1500, y: 600, scale: 1.15, colors: ['#a63a2a', '#d8c29a', '#4a2a1c'] });
await hold(b, 'Mug', [{ at: 3.4, by: 'Sammy', walks: 'taker', takes: 0.6 }, { at: 7.6, by: 'Roise', walks: 'giver', takes: 0.6 }, { at: 9.4, by: 'Roise', way: 'mouth', takes: 0.6 }]);
await camera(b, [[0, 980, 560, 1.06], [3.2, 1070, 580, 1.14], [7.2, 830, 610, 1.22], [12, 760, 640, 1.3]]);
await sound(b, 'fire', 0, 0.25, 12);

// Roise finds a present under the tree, and brings it to Sammy.
const c = await scene('The present', 12, 'lit');
await figure(c, 'Sammy', { x: 1620, y: 1000, height: 610, facing: 'half_left' }, [{ at: 0, act: 'breathe' }, { at: 6.4, head: 'joyful' }, { at: 9.4, act: 'laugh' }]);
await figure(c, 'Roise', { x: 260, y: 1020, height: 610 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'surprised' }, { at: 8, head: 'joyful' }, { at: 9.2, act: 'cheer' }]);
await prop(c, 'gift', 'Present', { x: 900, y: 958, scale: 0.85, colors: ['#8f2b2f', '#dcb765'] });
await hold(c, 'Present', [{ at: 4, by: 'Roise', hand: 'both', walks: 'taker', takes: 0.9 }, { at: 8.2, by: 'Sammy', hand: 'both', walks: 'giver', takes: 0.7 }]);
await camera(c, [[0, 960, 560, 1.04], [4, 1000, 580, 1.12], [8, 1090, 610, 1.18], [12, 1090, 620, 1.26]]);
await sound(c, 'fire', 0, 0.25, 12); await sound(c, 'sparkle', 8.9, 0.4); await sound(c, 'giggle', 9.6, 0.3);
for (const s of [a, b, c]) { await shades(s); await prop(s, 'vignette', 'Dark corners', { opacity: 0.5 }); if (s === a) await prop(s, 'snow', 'Snow', { opacity: 0.55 }); }
await t('add_sound', { music: 'lullaby', volume: 0.4 });
await finish(H);

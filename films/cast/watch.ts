/**
 * The camera finds its own way. The script says who does what, and how near the camera should be, and never where it looks.
 * No drawing was made for it.
 *   node films/cast/watch.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { EVENING, light, roise, sammy, SHEETS } from './sets.ts';
import { stage, value } from './stage.ts';

const W = 1920, H = 1080, SMALL = 0.7, d = await Director.open(value('film') ?? '/tmp/watch.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material')), t = d.do;
for (const key of [...SHEETS.Sammy, ...SHEETS.Roise, 'yard', 'room', 'lit']) await d.keep(key);
await t('update_film', { name: 'Follow that present', width: W, height: H, fps: 24 });
await sammy(d); await roise(d); await light(d, 'Sammy', EVENING); await light(d, 'Roise', EVENING);
const { scene, figure, sound, finish, shades } = stage(d), prop = (s: string, kind: string, name: string, more: Record<string, unknown> = {}) => t('add_prop', { scene: s, kind, name, ...more });
const hold = async (s: string, layer: string, cues: Record<string, unknown>[], more: Record<string, unknown> = {}) => { const r = await t('hold_object', { scene: s, layer, cues, ...more }); console.log(layer, JSON.stringify(r.holds.map((q: any) => [q.at, q.by, q.hand])), r.warnings ?? ''); };
const camera = async (s: string, close: string, more: Record<string, unknown> = {}) => { const r = await t('follow_with_camera', { scene: s, close, ...more }); for (const q of r.stays) console.log('  camera', q.from, q.until, String(q.on), q.x, q.y, q.zoom); };
const RED = ['#8f2b2f', '#dcb765'];

// Somebody lost a present in the snow. Roise finds it, and takes it home.
const a = await scene('Lost in the snow', 9.2, 'yard');
await figure(a, 'Roise', { x: 330, y: 1000, height: 640 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'surprised' }, { at: 5.6, head: 'joyful' }, { at: 6.6, act: 'walk', move_to_x: 2150, move_seconds: 3.4 }]);
await prop(a, 'gift', 'Present', { x: 1240, y: 965, scale: 0.8, colors: RED });
await hold(a, 'Present', [{ at: 4.8, by: 'Roise', hand: 'both', walks: 'taker', takes: 0.9 }]);
await sound(a, 'wind', 0, 0.12, 9.2); await sound(a, 'giggle', 5.6, 0.3);

// Sammy drinks something hot at the bench. Roise runs in and asks whose it is.
const b = await scene('Whose is it?', 12, 'room');
await figure(b, 'Sammy', { x: 1330, y: 1000, height: 780, facing: 'half_left' }, [{ at: 0, act: 'breathe' }, { at: 5.4, head: 'surprised' }, { at: 8.6, head: 'joyful' }, { at: 9.8, act: 'laugh' }]);
await figure(b, 'Roise', { x: 330, y: 1010, height: 780 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'joyful' }]);
await prop(b, 'mug', 'Mug', { x: 1600, y: 600, scale: 1.15, colors: ['#a63a2a', '#d8c29a', '#4a2a1c'] }); await prop(b, 'gift', 'Present', { x: 330, y: 700, scale: 0.95, colors: RED });
await hold(b, 'Mug', [{ at: 0, by: 'Sammy', hand: 'left' }, { at: 1.5, by: 'Sammy', way: 'mouth', takes: 0.5 }, { at: 2.9, by: 'Sammy', way: 'front', takes: 0.5 }, { at: 4.4, by: 'nobody', to_x: 1590, to_y: 600, takes: 0.7 }]);
await hold(b, 'Present', [{ at: 0, by: 'Roise', hand: 'both' }, { at: 7.2, by: 'Sammy', hand: 'both', walks: 'giver', takes: 0.7 }]);
await sound(b, 'fire', 0, 0.25, 12); await sound(b, 'sparkle', 8.4, 0.4);

// It goes under the tree, with the others that are still to come.
const c = await scene('Under the tree', 12, 'lit');
await figure(c, 'Roise', { x: 700, y: 1020, height: 610 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'surprised' }, { at: 6, act: 'cheer', head: 'joyful' }, { at: 8.4, act: 'breathe' }]);
await figure(c, 'Sammy', { x: 1900, y: 1000, height: 610, facing: 'left' }, [{ at: 0, act: 'walk', move_to_x: 1300, move_seconds: 2.6 }, { at: 2.7, turn_to: 'half_left', act: 'breathe' }, { at: 6, head: 'joyful' }, { at: 8.6, act: 'laugh' }]);
await prop(c, 'gift', 'Present', { x: 1060, y: 950, scale: 0.95, colors: RED });
await hold(c, 'Present', [{ at: 0, by: 'Sammy', hand: 'both' }, { at: 4.4, by: 'nobody', to_x: 1130, to_y: 950, takes: 0.9 }]);
await sound(c, 'fire', 0, 0.25, 12); await sound(c, 'sparkle', 6, 0.4); await sound(c, 'giggle', 8.8, 0.3);

for (const s of [a, b, c]) { await shades(s); await prop(s, 'vignette', 'Dark corners', { opacity: 0.5 }); if (s === a) await prop(s, 'snow', 'Snow', { opacity: 0.55 }); }
await camera(a, 'medium'); await camera(b, 'close', { open_wide: false }); await camera(c, 'medium');
await t('add_sound', { music: 'lullaby', volume: 0.4 });
await finish(H);

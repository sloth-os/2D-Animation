/**
 * Sammy and Roise talk about the last candy cane. The script says who says what and who does what. Where the camera is, when it cuts and
 * to whom, is worked out by the studio. No drawing was made for it, and the lines are captions: nobody has recorded them.
 *   node films/cast/talk.ts --render OUT.mp4 | --film OUT.2dfilm | --frames PREFIX --at 1.5,4,12
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { EVENING, light, roise, sammy, SHEETS } from './sets.ts';
import { stage, value } from './stage.ts';

const W = 1920, H = 1080, SMALL = 0.7, d = await Director.open(value('film') ?? '/tmp/talk.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material')), t = d.do;
for (const key of [...SHEETS.Sammy, ...SHEETS.Roise, 'room', 'lit']) await d.keep(key);
await t('update_film', { name: 'The last candy cane', width: W, height: H, fps: 24, captions: true });
await sammy(d); await roise(d); await light(d, 'Sammy', EVENING); await light(d, 'Roise', EVENING);
for (const name of ['Sammy', 'Roise']) await t('add_character', { name, species: 'bear' });
const { scene, figure, sound, finish, shades } = stage(d), prop = (s: string, kind: string, name: string, more: Record<string, unknown> = {}) => t('add_prop', { scene: s, kind, name, ...more });
const hold = async (s: string, layer: string, cues: Record<string, unknown>[]) => { const r = await t('hold_object', { scene: s, layer, cues }); console.log(layer, JSON.stringify(r.holds.map((q: any) => [q.at, q.by, q.hand])), r.warnings ?? ''); };
/** A line moves the mouth of whoever says it. */
const speaks = async (s: string) => { for (const name of ['Sammy', 'Roise']) await t('direct_puppet', { scene: s, layer: name, speaks_for: name }); };
const says = (s: string, character: string, at: number, seconds: number, text: string) => t('add_dialogue', { scene: s, character, at, seconds, text });
const camera = async (s: string, close: string) => { const r = await t('follow_with_camera', { scene: s, close, cuts: true }); for (const q of r.stays) console.log('  view', q.from, q.until, String(q.on), q.x, q.y, q.zoom); };

const a = await scene('Only one', 16, 'room');
await figure(a, 'Sammy', { x: 1230, y: 1000, height: 780, facing: 'half_left' }, [{ at: 0, act: 'breathe' }, { at: 4.9, act: 'talk', head: 'surprised' }, { at: 7.4, act: 'breathe' }, { at: 11.7, act: 'talk', head: 'joyful' }, { at: 14.9, act: 'laugh' }]);
await figure(a, 'Roise', { x: 620, y: 1010, height: 780 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe' }, { at: 1.9, act: 'point' }, { at: 4.4, act: 'breathe' }, { at: 7.7, act: 'talk' }, { at: 11.2, act: 'breathe' }, { at: 13.4, head: 'surprised' }]);
await prop(a, 'candy_cane', 'Candy cane', { x: 1590, y: 610, scale: 0.62 });
await says(a, 'Roise', 2, 2.3, 'Sammy! There is only one candy cane left.'); await says(a, 'Sammy', 4.9, 2.3, 'Only one? And there are two of us.');
await says(a, 'Roise', 7.8, 3.2, 'You take it. You are bigger, so you are hungrier.'); await says(a, 'Sammy', 11.7, 3.1, 'You take it. You still have to grow.');
await sound(a, 'fire', 0, 0.25, 16);

const b = await scene('Here you are', 13, 'room');
await figure(b, 'Sammy', { x: 1230, y: 1000, height: 780, facing: 'half_left' }, [{ at: 0, act: 'breathe', head: 'joyful' }, { at: 8.4, act: 'breathe' }]);
await figure(b, 'Roise', { x: 480, y: 1010, height: 780 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'surprised' }, { at: 7.4, head: 'joyful' }, { at: 9.6, act: 'talk', head: 'joyful' }]);
await prop(b, 'candy_cane', 'Candy cane', { x: 1590, y: 610, scale: 0.62 });
await hold(b, 'Candy cane', [{ at: 2.6, by: 'Sammy', walks: 'taker', takes: 0.6 }, { at: 6.6, by: 'Roise', walks: 'giver', takes: 0.7 }]);
await says(b, 'Sammy', 7.7, 1.6, 'Here you are.'); await says(b, 'Roise', 9.7, 2.6, 'Then I will save half of it for you.');
await sound(b, 'fire', 0, 0.25, 13); await sound(b, 'sparkle', 6.7, 0.35);

const c = await scene('Next year', 11, 'lit');
await figure(c, 'Sammy', { x: 1330, y: 1000, height: 640, facing: 'half_left' }, [{ at: 0, act: 'breathe' }, { at: 2, act: 'talk' }, { at: 4.4, act: 'breathe', head: 'joyful' }, { at: 7.4, act: 'laugh' }]);
await figure(c, 'Roise', { x: 780, y: 1020, height: 640 * SMALL, facing: 'half_right' }, [{ at: 0, act: 'breathe', head: 'joyful' }, { at: 4.7, act: 'cheer', head: 'joyful' }, { at: 7.4, act: 'laugh' }]);
await prop(c, 'candy_cane', 'Candy cane', { x: 780, y: 800, scale: 0.55 }); await hold(c, 'Candy cane', [{ at: 0, by: 'Roise' }]);
await says(c, 'Sammy', 2, 2.2, 'Next year we buy two.'); await says(c, 'Roise', 4.7, 2.2, 'Next year we buy ten!');
await sound(c, 'fire', 0, 0.25, 11); await sound(c, 'giggle', 7.6, 0.35);

for (const s of [a, b, c]) { await speaks(s); await shades(s); await prop(s, 'vignette', 'Dark corners', { opacity: 0.5 }); await camera(s, 'close'); }
await t('add_sound', { music: 'lullaby', volume: 0.35 });
await finish(H);

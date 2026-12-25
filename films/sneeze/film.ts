/**
 * The Snowflake: ten seconds with Sammy and Roise, made to see what bending saves. Only key poses are bought, two sheets of four.
 * The studio bends each pose into the next. The model sheets and the painted porch come from the Christmas film.
 *   node films/sneeze/film.ts --make --budget 0.9     draw the sheets (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/sneeze/film.ts --render OUT.mp4        put the scene together
 */
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FLAT, ROISE, SAMMY, WALL } from '../christmas/look.ts';
import { Director } from '../director.ts';
import { lit, relief, type Colour, type Mood } from '../light.ts';
import { shadow } from '../stage.ts';

const WHERE = ['Top left', 'Top right', 'Bottom left', 'Bottom right'];
const VIEW = 'Seen from the front, full bodies, both sit side by side on a step that is not drawn, close enough that they touch, ROISE on the left, SAMMY on the right, legs towards us. Each holds a plain round cream enamel mug in the lap with both paws. In all four drawings both paws of both characters stay on their mug and are fully seen, and the mugs, paws, legs and feet stay in exactly the same spot. Only heads, shoulders and faces move';
const SHEETS: Record<string, string[]> = {
  1: [
    'both look straight ahead, calm and content, eyes half closed, small smiles',
    'ROISE has noticed something high above, eyes wide, head tilted up a little, mouth a little open. SAMMY as before',
    'a single small white snowflake sits on the tip of the nose of ROISE, who squints at it, cross-eyed, head level. SAMMY looks down sideways at ROISE with a small smile',
    'ROISE is about to sneeze: head tilted far back, eyes squeezed shut, nose wrinkled, mouth wide open, no snowflake any more. SAMMY leans away a little with raised brows',
  ],
  2: [
    'the sneeze itself: ROISE is thrown forward over the mug, eyes squeezed shut, cheeks puffed out, the bobble hat slips forward. SAMMY leans back, startled, eyes wide',
    'ROISE sits upright again, but the hat has slipped down over both eyes and hides them, the mouth a small surprised o. SAMMY bends the head down towards ROISE, worried',
    'ROISE lifts the chin and peeks out from under the edge of the hat with a sheepish smile. SAMMY starts to smile',
    'ROISE leans against the side of SAMMY, the hat still crooked. Both laugh with closed eyes and open mouths',
  ],
};
const args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const here = dirname(fileURLToPath(import.meta.url)), url = process.env.MM_GATEWAY_URL, make = has('make');
const d = await Director.open(value('film') ?? '/tmp/sneeze.2dfilm', join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: make, budget: Number(value('budget') ?? 0.9), pictures: value('pictures') ?? (make ? undefined : 'any') });
// What somebody who looked at the drawings wants drawn again, and in which words.
const notes = join(here, 'retakes.json');
const again: { takes?: Record<string, number>; view?: string; sheets?: Record<string, string[]> } = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
d.takes = again.takes ?? {}; Object.assign(SHEETS, again.sheets ?? {});
const tally = value('tally'); if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });

for (const key of ['cast', 'sammy', 'roise', 'step']) await d.keep(key);
await d.do('update_film', { name: 'The Snowflake', width: 2144, height: 1206, fps: 24, captions: false, style: `an animation sheet: four drawings in a grid of two by two, each exactly a quarter of the picture, with no lines, frames or numbers between them. ${FLAT}` });
for (const [n, poses] of Object.entries(SHEETS)) {
  const before = Number(n) > 1 ? `pose-${Number(n) - 1}` : null; if (before && !d.known(before)) break;
  await d.set(`pose-${n}`, `Picture 1 shows the two characters and how large they are beside each other. Picture 2 is the model sheet of the big one, ${SAMMY}. Picture 3 is the model sheet of the small one, ${ROISE}.${before ? ' Picture 4 is the sheet before this one: keep the same view, the same sizes, the same mugs and the same places, and go on from its bottom right drawing.' : ''} Draw four drawings of one continuous scene, one after another, in a grid of two by two, ${WALL}. ${again.view ?? VIEW}. The camera and the size of the characters are the same in all four. In every drawing exactly one SAMMY and exactly one ROISE, whole and not touching the edge of their quarter. ${poses.map((p, k) => `${WHERE[k]}: ${p}.`).join(' ')}`, ['cast', 'sammy', 'roise', ...(before ? [before] : [])], true);
}
console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
if (make) { await d.h.flush(); d.h.close(); process.exit(d.failed.length ? 1 : 0); }

// The scene. Every pose is cut out and lit once for the porch, as the figures of the Christmas film are. The rest is done by the studio's tools.
const out = value('render') ?? value('frames'); if (!out || d.missing.length) { d.h.close(); process.exit(0); }
const S = 1.38, FOOT = 807, AT: [number, number] = [212, 153], AMBER: Colour = [1, 0.64, 0.3], W = 1920, H = 1080;
const porch: Mood = { air: [0.33, 0.34, 0.5], lamps: [{ x: 620, y: 300, z: 420, color: AMBER, power: 0.92, reach: 900 }, { x: 1300, y: 480, z: 160, color: AMBER, power: 0.42, reach: 460 }], sky: { from: [0.4, -0.6, 0.5], color: [0.45, 0.64, 1], power: 0.2 }, bounce: [0.14, 0.1, 0.1], rim: { from: [0.7, -0.6], color: [1, 0.72, 0.4], power: 0.6, width: 6 }, dents: 0.46, brush: 0.32 };
const paint = async (id: string) => loadImage(Buffer.from(d.h.material.get(id)!)), keep = (name: string, c: Canvas) => d.h.add(new Uint8Array(c.toBuffer('image/webp', 92)), { name, kind: 'image', mime: 'image/webp', provenance: { origin: 'rendered' } });
await d.do('update_film', { width: W, height: H, style: '' });
const poses: string[] = []; let size = [0, 0];
for (const n of Object.keys(SHEETS)) for (const { asset } of (await d.do('cut_sheet', { asset: d.known(`pose-${n}`), name: `Cut ${n}` })).drawings as { asset: string }[]) {
  const im = await paint(asset), c = createCanvas(Math.round(im.width * S), Math.round(im.height * S)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); size = [c.width, c.height];
  poses.push((await keep(`Pose ${poses.length + 1}`, lit(relief(c, c.height * 0.95), porch, AT))).id);
}
const back = createCanvas(W, H), b = back.getContext('2d'); b.drawImage(await paint(d.known('step')!), 0, 0, W, H); shadow(b, AT[0] + 470, AT[1] + 800, 300, [0.04, 0.04, 0.13], 0.7); shadow(b, AT[0] + 1000, AT[1] + 800, 430, [0.04, 0.04, 0.13], 0.7); const porchId = (await keep('Porch', back)).id;

const film = d.h.store.project, scene = film.scenes[0].id, SECONDS = 10.5, X = AT[0] + size[0] / 2, Y = AT[1] + size[1] / 2, t = (name: string, a: Record<string, unknown>) => d.do(name, { scene, ...a });
await t('update_scene', { name: 'The Snowflake', seconds: SECONDS, note: 'A snowflake lands on the nose of Roise.' });
await t('add_media', { asset: porchId, name: 'Porch', fill_picture: true });
await t('add_prop', { kind: 'snow', name: 'Snow behind', opacity: 0.6 }); await t('add_media', { asset: poses[0], name: 'The two', x: X, y: Y, width: size[0] });
// When each pose is up, and how long the way to it takes.
const SNEEZE = 5.35, UP: [number, number, string][] = [[0, 0, 'inOut'], [1.7, 0.42, 'out'], [3.15, 0.5, 'inOut'], [4.75, 0.95, 'in'], [SNEEZE, 0.13, 'in'], [6.35, 0.4, 'out'], [7.6, 0.6, 'inOut'], [8.75, 0.5, 'inOut']];
await t('set_poses', { layer: 'The two', poses: UP.map(([at], i) => ({ at, asset: poses[i] })) });
const { bent } = await t('bend_poses', { layer: 'The two', changes: UP.slice(1).map(([at, seconds, ease], i) => ({ at, seconds, ease, ...(i === 3 && { hold: 1 }) })) }); for (const q of bent) console.log(q.at, q.jump, q.result, JSON.stringify(q.most_at ?? ''));
// They breathe: the feet stay, the shoulders rise by two or three dots.
const breath = Array.from({ length: 8 }, (_, i) => ({ at: i * 1.5, scale_y: i % 2 ? 1.007 : 1, y: Y - (i % 2 ? 0.007 : 0) * (FOOT - size[1] / 2), ease: 'inOut' })); await t('animate', { layer: 'The two', keys: breath });
// The one flake that matters falls from above to the nose, and goes down with it until the next drawing has a flake of its own.
const NOSE = [AT[0] + 363 * S, AT[1] + 239 * S]; await t('add_shape', { shape: 'ellipse', name: 'The flake', x: NOSE[0], y: -20, width: 19, height: 19, fill: '#ffffff', start: 0.5, end: 2.88 });
await t('animate', { layer: 'The flake', keys: [{ at: 0.5, x: NOSE[0] + 120, y: -20, ease: 'inOut' }, { at: 1.2, x: NOSE[0] + 50, y: 150, ease: 'inOut' }, { at: 1.9, x: NOSE[0] + 95, y: 300, ease: 'inOut' }, { at: 2.66, x: NOSE[0], y: NOSE[1] - 8, ease: 'inOut' }, { at: 2.92, x: NOSE[0], y: NOSE[1] + 40 }] });
await t('add_prop', { kind: 'snow', name: 'Snow in front', opacity: 0.32, scale: 1.4 }); await t('add_prop', { kind: 'vignette', name: 'Dark corners', opacity: 0.7 });
await t('animate', { layer: 'camera', keys: [{ at: 0, x: 960, y: 560, zoom: 1.04, ease: 'inOut' }, { at: 4.6, x: 880, y: 590, zoom: 1.2, ease: 'inOut' }, { at: SNEEZE - 0.05, x: 880, y: 590, zoom: 1.2, shake: 0, ease: 'linear' }, { at: SNEEZE, shake: 16, zoom: 1.16, ease: 'out' }, { at: SNEEZE + 0.45, shake: 0 }, { at: 7, x: 900, y: 580, zoom: 1.14, ease: 'inOut' }, { at: SECONDS, x: 920, y: 585, zoom: 1.2 }] });
for (const [effect, at, volume, seconds] of [['wind', 0, 0.18, SECONDS], ['chime', 2.85, 0.14], ['sneeze', SNEEZE - 1.13, 0.95], ['pop', 6.2, 0.3], ['giggle', 8.65, 0.6]] as [string, number, number, number?][]) await t('add_sound', { effect, at, volume, ...(seconds && { seconds }) });
await t('add_sound', { music: 'lullaby', at: 0, volume: 0.42 });
console.log(JSON.stringify(await d.do('check_film')));
// The sheets have done their work, and are not kept in the film.
const used = JSON.stringify(d.h.store.project.scenes) + JSON.stringify(d.h.store.project.audio); d.h.store.update('Tidy up', (p) => { p.assets = p.assets.filter((a) => used.includes(a.id)); }); for (const id of [...d.h.material.keys()]) if (!used.includes(id)) d.h.material.delete(id);
await d.h.flush();
if (value('frames')) for (const at of (value('at') ?? '0.5,1.6,2.6,3.05,3.5,4.5,4.8,5.25,5.3,5.4,6.1,6.2,7.2,7.4,8.5,8.6,9.5').split(',')) { const { data } = await d.h.renderFrame(0, Math.round(Number(at) * 24), 960); writeFileSync(`${out}-${at}.jpg`, Buffer.from(data, 'base64')); }
else await d.h.render(out, Number(value('height') ?? 1080));
d.h.close(); process.exit(0);

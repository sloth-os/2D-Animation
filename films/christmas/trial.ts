/**
 * Four trial shots of The Long Red Scarf: the cast, four painted places, and the actors in flat colours, four drawings to a picture.
 *   node films/christmas/trial.ts --make --budget 1.8    make the pictures (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *     --shots a,b  only these shots    --retakes FILE  what to draw again
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { CAST, FLAT, PAINTED, PLACES, ROISE, SAMMY, WALL } from './look.ts';

const WHERE = ['Top left', 'Top right', 'Bottom left', 'Bottom right'];
export interface Acting { place: string; view: string; sheets: string[][] }
/** The shots. Every pose is one drawing; a sheet goes on where the one before it stops. */
export const SHOTS: Record<string, Acting> = {
  valley: { place: 'valley', view: '', sheets: [] },
  tree: { place: 'room', view: 'Seen from the front, full bodies. SAMMY stands in the middle, facing us, both arms round the thick trunk of a huge bushy dark-green fir tree that lies level and points at us; its tip and branches stick out past both sides of SAMMY. ROISE stands in front of it on the left, seen from the side, and pulls at its tip with both paws, towards the left', sheets: [
    ['SAMMY looks out over the branches, squeezed and embarrassed, ROISE grips the tip and leans back a little', 'ROISE leans far back, heels dug in, eyes shut tight, SAMMY pushes with the belly, cheeks puffed', 'ROISE hangs nearly level from the tip, both feet off the ground, SAMMY pushes harder, glasses askew', 'both stop, exhausted, ROISE lies draped over the tip, SAMMY blows a twig away from the nose'],
    ['ROISE has an idea, one finger up, eyes wide, SAMMY looks down, puzzled', 'ROISE has turned the back to the tip and holds it over one shoulder like a rope, crouching to run, SAMMY takes a huge breath', 'the tree shoots forward to the left with needles flying, ROISE is flung along holding the tip, SAMMY tips forward, arms wide, mouth open', 'all lie in a heap: the tree at the bottom, SAMMY flat on top of it, laughing, ROISE on top of SAMMY, hat over the eyes, arms up in triumph'],
  ] },
  gift: { place: 'porch', view: 'Close shot from the waist up. ROISE on the left, seen in profile, faces right. SAMMY on the right, much larger, bends down and faces left. Between them, in SAMMY\'s big cupped paws, a small round glass lantern with a brass ring', sheets: [
    ['ROISE stares ahead past SAMMY, small and stiff, ears low, afraid, SAMMY watches ROISE with a tender look, the paws still closed round the lantern', 'SAMMY holds out the closed paws, shy, ROISE turns the eyes to them', 'the paws open a little, the dark lantern shows, ROISE leans closer, curious', 'the paws are open, ROISE looks up at SAMMY\'s face with big wet eyes, SAMMY shrugs with a crooked smile'],
    ['the lantern has a tiny flame now, ROISE looks down into it with the mouth a little open', 'ROISE takes the lantern in both paws and lifts it to the chest, SAMMY lets go', 'ROISE smiles slowly with closed eyes, the cheek against the lantern, SAMMY pushes the glasses up with one finger', 'ROISE has the forehead against SAMMY\'s belly in a hug, the lantern held out to one side, SAMMY hugs back with both arms, eyes closed'],
  ] },
  thread: { place: 'pass', view: 'Seen exactly from the side, full bodies, both walk to the right against a strong wind, knee-deep steps. ROISE walks in front on the right, leaning into the wind, and holds a small round glass lantern forward on a short stick. SAMMY walks close behind on the left, one paw on ROISE\'s shoulder, the other holds a small ball of red wool behind the back. Coat, waistcoat and tuft blow to the left. A walk that can be repeated: the bodies keep the same place and size, only legs, arms and cloth change', sheets: [
    ['ROISE and SAMMY put the right foot forward, legs furthest apart', 'both sink onto the right foot, bodies lowest, knees bent', 'the left feet pass the right ones, bodies upright', 'both rise on the right toes, the left knees up in front, bodies highest'],
    ['ROISE and SAMMY put the left foot forward, legs furthest apart', 'both sink onto the left foot, bodies lowest, knees bent', 'the right feet pass the left ones, bodies upright', 'both rise on the left toes, the right knees up in front, bodies highest'],
  ] },
};
export const sheetName = (id: string, n: number) => `${id}-s${n}`;

const main = process.argv[1] === fileURLToPath(import.meta.url), args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
if (main) {
  const here = dirname(fileURLToPath(import.meta.url)), url = process.env.MM_GATEWAY_URL, make = has('make');
  const d = await Director.open(value('film') ?? '/tmp/christmas-trial.2dfilm', value('material') ?? join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: make, budget: Number(value('budget') ?? 1.8), pictures: value('pictures') ?? (make ? undefined : 'any') });
  const notes = value('retakes') ?? join(here, 'trial-retakes.json'), again: { takes?: Record<string, number>; places?: Record<string, string>; sheets?: Record<string, Record<string, string[]>> } = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
  d.takes = again.takes ?? {}; for (const [id, text] of Object.entries(again.places ?? {})) if (CAST[id]) CAST[id][0] = text; else PLACES[id] = text;
  for (const [id, all] of Object.entries(again.sheets ?? {})) for (const [n, poses] of Object.entries(all)) SHOTS[id].sheets[Number(n) - 1] = poses;
  const tally = value('tally'); if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0; process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });
  const only = value('shots')?.split(','), ids = Object.keys(SHOTS).filter((id) => !only || only.includes(id));
  // The tools take the style from the film, so each kind of picture is made under its own.
  await d.do('update_film', { name: 'The Long Red Scarf, trial', width: 1920, height: 1080, fps: 24, style: FLAT, captions: false });
  await d.set('cast', ...CAST.cast, true); await Promise.all(['sammy', 'roise'].map((id) => d.set(id, ...CAST[id], true)));
  await d.do('update_film', { style: PAINTED }); await Promise.all(ids.map((id) => d.set(SHOTS[id].place, PLACES[SHOTS[id].place], undefined, true)));
  await d.do('update_film', { width: 2144, height: 1206, style: `an animation sheet: four drawings in a grid of two by two, each exactly a quarter of the picture, with no lines, frames or numbers between them. ${FLAT}` });
  await Promise.all(ids.map(async (id) => {
    const { view, sheets } = SHOTS[id];
    for (const [i, poses] of sheets.entries()) {
      const made = await d.set(sheetName(id, i + 1), `Picture 1 shows the two characters and how large they are beside each other. Picture 2 is the model sheet of the big one, ${SAMMY}. Picture 3 is the model sheet of the small one, ${ROISE}.${i ? ' Picture 4 is the sheet before this one: go on from its bottom right drawing, with the same view and the same sizes.' : ''} Draw four drawings of one continuous scene, one after another, in a grid of two by two, ${WALL}. ${view}. The camera and the size of the characters are the same in all four. In every drawing exactly one SAMMY and exactly one ROISE, whole and not touching the edge of their quarter. ${poses.map((p, k) => `${WHERE[k]}: ${p}.`).join(' ')}`, ['cast', 'sammy', 'roise', ...(i ? [sheetName(id, i)] : [])], true);
      if (!made && make) break;
    }
  }));
  console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`); await d.h.flush(); d.h.close(); if (d.failed.length) process.exitCode = 1;
}

/**
 * The Snowflake: ten seconds with Sammy and Roise, made to see what bending saves. Only key poses are bought, two sheets of four.
 * The studio bends each pose into the next. The model sheets and the painted porch come from the Christmas film.
 *   node films/sneeze/film.ts --make --budget 0.9     draw the sheets (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/sneeze/film.ts --render OUT.mp4        put the scene together
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FLAT, ROISE, SAMMY, WALL } from '../christmas/look.ts';
import { Director } from '../director.ts';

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

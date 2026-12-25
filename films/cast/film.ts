/**
 * Sammy as a set: its views, sixteen heads and eight paws, each drawn once. The studio puts them together, so that one set
 * plays any number of scenes. The model sheets come from the Christmas film.
 *   node films/cast/film.ts --make --budget 0.9     draw the sheets (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FLAT, SAMMY, WALL } from '../christmas/look.ts';
import { Director } from '../director.ts';

const LOOK = `Picture 1 is the model sheet of ${SAMMY}. Picture 2 shows SAMMY from three-quarters, on the left. Same character, same clothes, same proportions, same colours and same line in every drawing`;
const HEADS = 'Only heads, with nothing below them: each head is whole, with both round ears and the small round brass glasses, and ends at the bottom in the short cream cable-knit rolled collar, cut off cleanly there, with no shoulders, no waistcoat and no body. All eight are the same size, upright, and do not touch each other';
const SHEETS: Record<string, string> = {
  views: `${LOOK}. Draw a turnaround for animation ${WALL}: five drawings of SAMMY standing in one row, all exactly the same height, on the same ground line, with clear gaps between them. From left to right: 1. seen straight from the front. 2. turned three-quarters to the left of the picture, face and belly still seen. 3. exactly from the side, facing left. 4. turned three-quarters away, seen from behind, facing away to the left, only the edge of a cheek seen. 5. exactly from the back. In all five SAMMY stands in the same relaxed upright pose, both feet flat on the ground a little apart, arms hanging a little away from the body with a gap between arm and belly, empty paws, calm face with a small shut smile, both eyes open. Exactly five drawings`,
  heads: `${LOOK}. Draw eight heads of SAMMY for animation ${WALL}, in two rows of four, all turned three-quarters to the left of the picture. ${HEADS}. Only the faces differ. Top row: 1. calm, small shut smile, eyes open. 2. laughing out loud, eyes shut in upward arcs, mouth wide open. 3. amazed, eyes wide open, brows high, mouth a round o. 4. sad, inner brows raised, eyes looking down, mouth corners down. Bottom row: 5. cross, brows low, eyes narrow, mouth pressed shut. 6. asleep, eyes shut in downward arcs, mouth a little open. 7. speaking, mouth half open, brows raised, friendly. 8. a sly crooked grin, one eye winking`,
  sides: `${LOOK}. Draw eight heads of SAMMY for animation ${WALL}, in two rows of four. ${HEADS}. Top row: four heads exactly from the side, facing left, only one eye seen: 1. calm, small shut smile. 2. laughing out loud, eye shut in an upward arc, mouth wide open. 3. amazed, eye wide open, mouth a round o. 4. sad, looking down, mouth corner down. Bottom row: four heads seen exactly straight from the front: 5. calm, small shut smile. 6. laughing out loud, eyes shut in upward arcs, mouth wide open. 7. amazed, eyes wide open, mouth a round o. 8. sad, inner brows raised, looking down, mouth corners down`,
  paws: `${LOOK}. Draw eight paws of SAMMY for animation ${WALL}, in two rows of four, large, all the same size, with clear gaps. Only one paw with its wrist in each drawing: warm charcoal-brown fur, four short thick fingers and a thumb, and at the bottom the ribbed cream cuff of the sleeve, cut off straight there, with no arm. The wrist is always at the bottom and the fingers point up. Top row: 1. open, fingers spread wide, as in waving, seen from the palm. 2. the forefinger points straight up, the other fingers are curled in. 3. a closed fist. 4. thumb up, the other fingers curled in. Bottom row: 5. relaxed, fingers together and slightly bent, seen from the back. 6. gripping round an invisible upright stick, fingers curled round it, seen from the side. 7. flat, palm up, as if something small lay on it, seen from the side. 8. open and flat, fingers together, seen from the back`,
  // Looked at after the first round: the fourth view was a second side, and legs that hide each other cannot walk.
  more: `${LOOK}. Draw three drawings of SAMMY for animation ${WALL}, side by side, whole from the ears to the feet, all in the same scale, on the same ground line, with wide clear gaps between them. 1. Left: exactly from the side, walking to the left of the picture in a wide calm stride: the front leg stretched forward with the heel on the ground, the back leg stretched back on its toes, a clear triangle of background between the two legs. The near arm hangs swung back behind the belly, the far arm is swung forward and is seen in front of the chest, both paws empty and fully seen. 2. Middle: standing with the back to us, turned a little to the left, a three-quarter view from behind: we see the broad back of the rust-brown waistcoat, the back of the head, both ears, and only the rim of the left cheek. The face, the eyes, the glasses and the nose are not seen at all. Both arms hang a little away from the body. 3. Right: sitting on the ground, turned three-quarters to the left, seen from the front, legs stretched out towards us with both soles seen, arms hanging loosely beside the belly, empty paws, calm face with a small shut smile. Exactly three drawings`,
};
const args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const here = dirname(fileURLToPath(import.meta.url)), url = process.env.MM_GATEWAY_URL, make = has('make');
const d = await Director.open(value('film') ?? '/tmp/cast.2dfilm', join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: make, budget: Number(value('budget') ?? 0.9), pictures: value('pictures') ?? (make ? undefined : 'any') });
// What somebody who looked at the drawings wants drawn again, and in which words.
const notes = join(here, 'retakes.json'), again: { takes?: Record<string, number>; sheets?: Record<string, string> } = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
d.takes = again.takes ?? {}; for (const [k, more] of Object.entries(again.sheets ?? {})) if (SHEETS[k]) SHEETS[k] += `. ${more}`;
const tally = value('tally'); if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });

for (const key of ['cast', 'sammy']) await d.keep(key);
await d.do('update_film', { name: 'Sammy, one set', width: 2144, height: 1206, fps: 24, captions: false, style: `an animation model sheet. ${FLAT}` });
await Promise.all(Object.entries(SHEETS).map(([key, words]) => d.set(key, words, ['sammy', 'cast'], true)));
console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
if (make) { await d.h.flush(); d.h.close(); process.exit(d.failed.length ? 1 : 0); }
d.h.close();

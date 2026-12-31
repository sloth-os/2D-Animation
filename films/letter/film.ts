/**
 * The Letter: a girl, her grandfather, a cat, and an envelope that nobody dares to open. A minute that is told by faces.
 * One painting and the voices are bought, once each. All acting is done by the studio.
 *   node films/letter/film.ts --make --budget 1        the painting and the voices (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/letter/film.ts --film X.2dfilm          put the film together
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';

const args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const here = dirname(fileURLToPath(import.meta.url)), url = process.env.MM_GATEWAY_URL, make = has('make');
export const KITCHEN = 'Hand-painted background for an animated feature film: gouache and watercolour with a little dry brush, large calm shapes, a few fine dark ink lines close by, rich but quiet warm colours, strong light and shadow. Seen straight on from the eye height of somebody who sits, symmetrical one-point perspective. The inside of an old, small, cosy kitchen on a rainy evening. The back wall is parallel to the picture and lies in the middle: a large window with dark blue rain and blurred street lights outside, below it a counter with a kettle and a few cups, a shelf with jars, copper pans on hooks. The left wall has a tall wooden cupboard, the right wall an old green stove and a closed door. A warm lamp hangs from the ceiling in the middle above. The wooden floor in front is wide, flat and completely empty, its boards run towards the back, and there is no table and no chair. No people, no animals, no writing, no signs, no frame, no border.';
/** What is said, and by whom: n is Nora, o is Otto. */
export const LINES: Record<string, string> = {
  n1: 'It came.',
  o1: 'Then open it.',
  n2: 'I can’t. What if they say no?',
  o2: 'Then you will play again tomorrow, and I will complain about the noise.',
  n3: 'You never complain!',
  o3: 'I complain every morning. Very quietly.',
  n4: 'Oh.',
  o4: 'Nora?',
  n5: 'They don’t want me in the autumn.',
  n6: 'They want me now. On Monday!',
  o5: 'Ha! I knew it!',
  n7: 'Grandpa? Are you crying?',
  o6: 'No. It is the onions.',
  n8: 'We are having soup from a can.',
  o7: 'Very strong onions.',
  n9: 'I love you.',
};
export const VOICES: Record<string, Record<string, unknown>> = { n: { voice: 'lovely_girl' }, o: { voice: 'deep_voiced_man', speed: 0.92 } };
const gateway = url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined;
const d = await Director.open(value('film') ?? '/tmp/letter.2dfilm', join(here, 'material'), { gateway, generate: make, budget: Number(value('budget') ?? 1), pictures: value('pictures') ?? 'any' });
const tally = value('tally');
if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });
/** Somebody speaks. Answers when they are done, in seconds of the scene. */
export const speak = async (scene: string | number, key: string, at: number, who?: string) => {
  const r = await d.do('add_dialogue', { scene, text: LINES[key], at, ...(who && { character: who }) });
  await d.voice(key, r.sound, VOICES[key[0]], LINES[key]);
  const p = d.h.store.project, c = p.audio.find((q) => q.id === r.sound)!;
  return at + c.duration / p.fps;
};
await d.do('update_film', { name: 'The Letter', width: 1920, height: 1080, fps: 24, captions: has('captions') });
if (make) {
  await d.set('kitchen', KITCHEN, undefined, true);
  const scene = d.h.store.project.scenes[0].id;
  await d.do('update_scene', { scene, seconds: 120 });
  let at = 0;
  for (const k of Object.keys(LINES)) at = (await speak(scene, k, at)) + 0.4;
  console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
  await d.h.flush();
  d.h.close();
  process.exit(d.failed.length ? 1 : 0);
}
const { build } = await import('./play.ts');
await build(d, speak, { value, has });

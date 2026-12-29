/**
 * The Fox Who Painted the World: one minute, drawn frame by frame with the studio's own drawing tools. No picture model was used.
 * The key drawings are in fox.ts, the brush strokes of her world in scenes.ts. The drawings between are made by the studio.
 * Only the storyteller's voice and the music are bought.
 *   node films/fox/film.ts --make --budget 0.6     make the voices and the music (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/fox/film.ts --render OUT.mp4        put the film together
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';

const args = process.argv.slice(2);
const has = (n: string) => args.includes(`--${n}`);
const value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const here = dirname(fileURLToPath(import.meta.url));
const url = process.env.MM_GATEWAY_URL;
const make = has('make');
const cast = JSON.parse(readFileSync(join(here, '../voices.json'), 'utf8')) as Record<string, string>;
/** What is said. */
export const LINES: Record<string, string> = {
  n1: 'Once, there was a fox on a sheet of white paper.',
  n2: 'There was nothing else. Not even a colour.',
  n3: 'Then something fell.',
  n4: 'It was orange. And so, it turned out, was she.',
  n5: 'Her tail had become a paintbrush.',
  n6: 'So she painted a hill, to walk on.',
  n7: 'A sea, to look at. A tree, for shade. And a sun, because why not.',
  n8: 'It was a fine world. But when evening came, it was very quiet.',
  n9: 'So she painted one thing more.',
  f1: 'Hello!',
  n10: 'After that, there was always somebody to pass the paint.',
};
const TUNE = 'A tender, playful storybook waltz for a short hand-drawn film. Felt piano, pizzicato strings, clarinet and a little glockenspiel. It begins with a few lonely piano notes and much silence, becomes curious and bouncy after fifteen seconds, warm and full in the middle, thin and lonely again at forty seconds, then tender and happy to a clear, soft last chord. Instrumental, no voices, no drums.';
const gateway = url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined;
const d = await Director.open(value('film') ?? '/tmp/fox.2dfilm', join(here, 'material'), { gateway, generate: make, budget: Number(value('budget') ?? 0.6), pictures: 'any' });
const tally = value('tally');
if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });
/** Somebody speaks. Answers when they are done, in seconds of the scene. */
const speak = async (scene: string | number, key: string, at: number) => {
  const r = await d.do('add_dialogue', { scene, text: LINES[key], at });
  const how = key[0] === 'f' ? { voice: cast.lovely_girl, instructions: 'A small, shy, friendly creature says its first word.' } : { voice: cast.narrator, speed: 0.94, instructions: 'A warm storyteller by the fire, unhurried, with a smile.' };
  await d.voice(key, r.sound, how, LINES[key]);
  const p = d.h.store.project;
  const c = p.audio.find((q) => q.id === r.sound)!;
  return at + c.duration / p.fps;
};
await d.do('update_film', { name: 'The Fox Who Painted the World', width: 1920, height: 1080, fps: 24, captions: false });
if (make) {
  const scene = d.h.store.project.scenes[0].id;
  await d.do('update_scene', { scene, seconds: 120 });
  let at = 0;
  for (const k of Object.keys(LINES)) at = (await speak(scene, k, at)) + 0.5;
  await d.music('waltz', TUNE, 66);
  console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
  await d.h.flush();
  d.h.close();
  process.exit(d.failed.length ? 1 : 0);
}
const { build } = await import('./scenes.ts');
await build(d, speak, { value, has });

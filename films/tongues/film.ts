/**
 * Nine lines in nine languages, spoken once, to see that mouths and feelings hold on real voices.
 *   node films/tongues/film.ts --make --budget 0.5     the voices (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/tongues/film.ts --film X.2dfilm         put them on heads, each in its own scene
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { LINES } from './lines.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), here = dirname(fileURLToPath(import.meta.url)), url = process.env.MM_GATEWAY_URL, make = args.includes('--make');
const d = await Director.open(value('film') ?? '/tmp/tongues.2dfilm', join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: make, budget: Number(value('budget') ?? 0.5), pictures: 'any' }), tally = value('tally');
if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });
await d.do('update_film', { name: 'Nine languages', width: 1280, height: 720, fps: 24, captions: true });
const HEADS = ['girl', 'boy', 'woman', 'hero', 'granny', 'scholar', 'girl', 'woman', 'boy'];
for (const [i, [lang, text]] of Object.entries(LINES).entries()) {
  const who = `Speaker ${lang}`;
  if (i) await d.do('add_scene', { name: lang, seconds: 8 }); else await d.do('update_scene', { scene: 1, name: lang, seconds: 8 });
  await d.do('add_character', { name: who });
  await d.do('design_face', { who, like: HEADS[i] });
  await d.do('place_character', { scene: i + 1, character: who, x: 640, y: 1130, scale: 2.4 });
  await d.do('update_film', { language: lang });
  const r = await d.do('add_dialogue', { scene: i + 1, text, at: 0.5, character: who });
  await d.voice(lang, r.sound, { voice: i % 2 ? 'deep_voiced_man' : 'lovely_girl', language: lang }, text);
  if (!make) await d.do('play_line', { scene: i + 1 });
}
console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
await d.h.flush();
d.h.close();
process.exit(d.failed.length ? 1 : 0);

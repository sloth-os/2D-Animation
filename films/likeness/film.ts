/**
 * Six painted portraits in one picture, to see whether a head can take after a picture that somebody else drew.
 *   node films/likeness/film.ts --make --budget 0.2     the picture (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), here = dirname(fileURLToPath(import.meta.url)), url = process.env.MM_GATEWAY_URL;
const PORTRAITS = 'Character design sheet for an animated film, clean flat 2D cartoon drawing with ink lines and simple cel shading, plain light grey background. A grid of three columns and two rows, six different original characters, each only head and neck, every one looking straight at the viewer with a calm face, mouth shut, eyes open, same size, well apart from each other, nothing overlapping, no text, no letters, no frames. Top row, from left to right: a girl of eight with a round face, big green eyes and a short black bob with a straight fringe; an old man with a long narrow face, small eyes, a big grey beard and bushy eyebrows, nearly bald; a young woman with dark brown skin, brown eyes, full red lips and long wavy black hair. Bottom row, from left to right: a strong man with a broad square jaw, short blond hair and small blue eyes; a teenage boy with spiky red hair, freckles and large blue eyes; a woman of fifty with a thin face, sharp cheekbones and dark hair combed back tightly.';
const d = await Director.open(value('film') ?? '/tmp/likeness.2dfilm', join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: args.includes('--make'), budget: Number(value('budget') ?? 0.2), pictures: value('pictures') ?? 'any' }), tally = value('tally');
if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });
await d.do('update_film', { name: 'Likeness', width: 1920, height: 1280, fps: 24 });
await d.set('portraits', PORTRAITS, undefined, true);
console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
await d.h.flush();
d.h.close();
process.exit(d.failed.length ? 1 : 0);

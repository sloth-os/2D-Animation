/**
 * The Town Musicians of Bremen, after the Brothers Grimm.
 *   node films/bremen/film.ts                      put the film together from the material in this folder
 *   node films/bremen/film.ts --render out.mp4     and render it (--height 720 for a smaller one)
 *   node films/bremen/film.ts --make --budget 1    make missing voices, music and pictures (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/bremen/film.ts --voices             list the voices to choose from
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const out = value('film') ?? '/tmp/bremen.2dfilm', url = process.env.MM_GATEWAY_URL;
const d = await Director.open(out, join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: has('make'), budget: Number(value('budget') ?? 1) });
if (has('voices')) { for (const m of await d.do('list_models')) console.log(JSON.stringify(m).slice(0, 700)); for (const v of await d.do('list_voices')) console.log(JSON.stringify(v)); process.exit(0); }

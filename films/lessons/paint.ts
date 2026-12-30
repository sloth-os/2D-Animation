/**
 * Asks for the five paintings, once each. What is there already is not asked for again.
 *   node films/lessons/paint.ts --make --budget 0.9     (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { PAINTINGS } from './places.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), url = process.env.MM_GATEWAY_URL;
const d = await Director.open('/tmp/lessons-paint.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: args.includes('--make'), budget: Number(value('budget') ?? 0.9), pictures: value('pictures') ?? 'any' });
await d.do('update_film', { width: 2144, height: 1206 });
for (const [key, prompt] of Object.entries(PAINTINGS)) await d.set(key, prompt, undefined, true);
console.log(`Spent $${d.spent.toFixed(3)}.`, d.missing.length ? `Missing: ${d.missing.join(', ')}` : 'All there.'); d.h.close(); process.exit(d.missing.length ? 1 : 0);

/**
 * Asks for the painted places, once each. What is there already is not asked for again.
 *   node films/parcel/paint.ts --make --budget 1     (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { PICTURES } from './places.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), url = process.env.MM_GATEWAY_URL;
const d = await Director.open('/tmp/parcel-paint.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: args.includes('--make'), budget: Number(value('budget') ?? 1), pictures: value('pictures') ?? 'any' });
for (const [key, w] of Object.entries(PICTURES)) {
  await d.do('update_film', { width: w.size[0], height: w.size[1] });
  try { await d.set(key, w.words, undefined, true); } catch (e) { console.log(`${key}: ${e instanceof Error ? e.message : e}`); d.missing.push(key); }
}
console.log(`Spent $${d.spent.toFixed(3)}.`, d.missing.length ? `Missing: ${d.missing.join(', ')}` : 'All there.'); d.h.close(); process.exit(d.missing.length ? 1 : 0);

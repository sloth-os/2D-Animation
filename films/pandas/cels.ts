import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { cut, settle } from '../cels.ts';
import type { Director } from '../director.ts';
import { BLOWS, sheetName } from './blows.ts';

const here = dirname(fileURLToPath(import.meta.url));
/** The drawings of one blow in order, laid over each other. This takes some seconds, so it is kept until a sheet changes. */
export async function blowCels(d: Director, id: string): Promise<{ cels: Canvas[]; plate?: Canvas; drift: number[] }> {
  const sheets = BLOWS[id].sheets.map((_, i) => d.known(sheetName(id, i + 1))); if (sheets.some((x) => !x)) return { cels: [], drift: [] };
  const bytes = sheets.map((x) => d.h.material.get(x!)!), key = createHash('sha1').update(readFileSync(join(here, '../cels.ts'))); for (const b of bytes) key.update(b);
  const dir = join(tmpdir(), `cels-${id}-${key.digest('hex').slice(0, 12)}`), note = join(dir, 'drift.json'), file = (i: number | string) => join(dir, `${i}.webp`), n = sheets.length * 4;
  if (existsSync(note)) {
    const read = async (f: string) => { const im = await loadImage(f), c = createCanvas(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); return c; };
    return { cels: await Promise.all(Array.from({ length: n }, (_, i) => read(file(i)))), plate: await read(file('plate')), drift: JSON.parse(readFileSync(note, 'utf8')) };
  }
  const parts: Canvas[] = []; for (const b of bytes) parts.push(...await cut(b));
  const { cels, plate, drift } = settle(parts); mkdirSync(dir, { recursive: true });
  for (const [i, c] of cels.entries()) writeFileSync(file(i), c.toBuffer('image/webp', 95));
  writeFileSync(file('plate'), plate.toBuffer('image/webp', 95)); writeFileSync(note, JSON.stringify(drift));
  return { cels, plate, drift };
}

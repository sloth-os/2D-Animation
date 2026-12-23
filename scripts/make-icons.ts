/** Draws the PNG icons from public/icon.svg. Run: node scripts/make-icons.ts */
import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
const dir = new URL('../public/', import.meta.url), svg = readFileSync(new URL('icon.svg', dir), 'utf8');
for (const [name, size, pad] of [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['icon-maskable.png', 512, 0.12]] as const) {
  const c = createCanvas(size, size), ctx = c.getContext('2d');
  if (pad) { ctx.fillStyle = '#1c1925'; ctx.fillRect(0, 0, size, size); }
  const img = await loadImage(Buffer.from(svg.replace('viewBox', `width="${size}" height="${size}" viewBox`)));
  ctx.drawImage(img, size * pad, size * pad, size * (1 - 2 * pad), size * (1 - 2 * pad));
  writeFileSync(new URL(name, dir), c.toBuffer('image/png'));
}

import { createCanvas } from '@napi-rs/canvas';
import { expect, test } from 'vitest';
import { cut, settle } from '../films/cels.ts';

/** Four drawings of one place on a sheet, each put down a little elsewhere, with a red figure that walks. */
const W = 480, H = 270, SHIFT = [[0, 0], [3, -2], [-4, 2], [2, 3]];
function sheet() {
  const s = createCanvas(W * 2, H * 2), x = s.getContext('2d');
  SHIFT.forEach(([dx, dy], k) => {
    x.save(); x.beginPath(); x.rect((k % 2) * W, Math.floor(k / 2) * H, W, H); x.clip(); x.translate((k % 2) * W + dx, Math.floor(k / 2) * H + dy);
    x.fillStyle = '#9fb4c8'; x.fillRect(-10, -10, W + 20, H + 20);
    for (let i = 0; i < 60; i++) { x.fillStyle = `hsl(${(i * 47) % 360} 30% ${25 + ((i * 31) % 50)}%)`; x.beginPath(); x.arc((i * 97) % W, (i * 61) % H, 6 + (i % 5) * 5, 0, 7); x.fill(); }
    x.fillStyle = '#e01010'; x.fillRect(40 + k * 100, 90, 60, 110); x.restore();
  });
  return new Uint8Array(s.toBuffer('image/png'));
}

test('drawings from one sheet are laid over each other, over one background', async () => {
  const parts = await cut(sheet()); expect(parts.map((c) => [c.width, c.height])).toEqual(Array(4).fill([W, H]));
  const { cels, plate } = settle(parts, W, H), px = (c: typeof plate) => c.getContext('2d').getImageData(0, 0, W, H).data;
  // Away from the figure every drawing shows the same place: far closer than the drawings as they came.
  const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let s = 0, n = 0; for (let y = 215; y < H - 8; y++) for (let x = 8; x < W - 8; x++, n++) s += Math.abs(a[(y * W + x) * 4] - b[(y * W + x) * 4]); return s / n; };
  for (let k = 1; k < 4; k++) expect(apart(px(cels[0]), px(cels[k]))).toBeLessThan(apart(px(parts[0]), px(parts[k])) / 3);
  // The figure is in its own place in each, and not in the background.
  const red = (d: Uint8ClampedArray, x: number) => { const o = (145 * W + x) * 4; return d[o] > 180 && d[o + 1] < 70; };
  cels.forEach((c, k) => { for (let j = 0; j < 4; j++) expect(red(px(c), 70 + j * 100)).toBe(j === k); });
  for (let j = 0; j < 4; j++) expect(red(px(plate), 70 + j * 100)).toBe(false);
}, 30000);

test('a white rim round a drawing is cut off, and a drawing without one stays as it is', async () => {
  const s = createCanvas(W * 2, H * 2), x = s.getContext('2d'); x.fillStyle = '#203050'; x.fillRect(0, 0, W * 2, H * 2); x.fillStyle = '#ffffff'; x.fillRect(W - 4, 0, 4, H); x.fillRect(0, H - 5, W, 5); x.fillRect(W + 40, 40, 200, 120);
  const [rimmed, plain] = await cut(new Uint8Array(s.toBuffer('image/png'))), px = (c: typeof rimmed, i: number, j: number) => c.getContext('2d').getImageData(i, j, 1, 1).data[0];
  expect([px(rimmed, W - 1, 100), px(rimmed, 100, H - 1), px(rimmed, 5, 5)].every((v) => v < 60)).toBe(true);
  expect([px(plain, 100, 100), px(plain, W - 1, 100)]).toEqual([255, 0x20]);
});

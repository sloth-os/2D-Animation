import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { expect, test } from 'vitest';
import { Pulled, Shapes } from '../films/rig.ts';

/** A red block with a blue spot, cut out: everything round it is clear. */
function layer() { const c = createCanvas(160, 120), x = c.getContext('2d'); x.fillStyle = '#c02020'; x.fillRect(40, 30, 60, 60); x.fillStyle = '#2040c0'; x.beginPath(); x.arc(70, 60, 12, 0, 7); x.fill(); return c; }
const at = (c: Canvas, x: number, y: number) => [...c.getContext('2d').getImageData(x, y, 1, 1).data], red = (p: number[]) => p[3] > 200 && p[0] > 150 && p[2] < 80, blue = (p: number[]) => p[3] > 200 && p[2] > 150 && p[0] < 80, clear = (p: number[]) => p[3] < 20;

for (const [name, make] of [['shapes', (c: Canvas) => new Shapes(c)], ['pixels', (c: Canvas) => new Pulled(c)]] as const) test(`a layer bent as ${name} goes where it is told, at any size`, () => {
  const l = make(layer()), out = (bend: (x: number, y: number) => [number, number], scale = 1) => { const c = createCanvas(160 * scale, 120 * scale); l.draw(c.getContext('2d'), bend, scale); return c; };
  const same = out(() => [0, 0]); expect(red(at(same, 45, 35)) && blue(at(same, 70, 60)) && clear(at(same, 30, 60))).toBe(true);
  // Twice as large, and 20 to the right.
  const moved = out(() => [20, 0], 2); expect(blue(at(moved, 180, 120)) && red(at(moved, 130, 70)) && clear(at(moved, 100, 120))).toBe(true);
  // The top leans over and the foot stays.
  const lean = out((_x, y) => [Math.max(0, 90 - y) * 0.5, 0]); expect(red(at(lean, 125, 35)) && clear(at(lean, 50, 35)) && red(at(lean, 45, 87))).toBe(true);
});

import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { lit, relief, type Mood } from '../films/light';
import { cutOut } from '../src/engine/cutout';

const ball = () => { const c = createCanvas(200, 200), x = c.getContext('2d'); x.fillStyle = '#d8d0c4'; x.beginPath(); x.arc(100, 100, 70, 0, 7); x.fill(); return c; };
const dot = (c: Canvas, x: number, y: number) => [...c.getContext('2d').getImageData(x, y, 1, 1).data];
const mood = (x: number): Mood => ({ air: [0.2, 0.25, 0.4], lamps: [{ x, y: 100, z: 60, color: [1, 0.6, 0.3], power: 1.4 }], brush: 0 });

it('lights a flat drawing from where the lamp is', () => {
  const r = relief(ball()), left = lit(r, mood(-100)), right = lit(r, mood(300));
  expect(dot(left, 45, 100)[0]).toBeGreaterThan(dot(left, 155, 100)[0] + 60);
  expect(dot(right, 155, 100)[0]).toBeGreaterThan(dot(right, 45, 100)[0] + 60);
  // The lit side is warm, the other has the blue of the air, and what was clear stays clear.
  const [a, , b] = dot(left, 45, 100), [c, , d] = dot(left, 155, 100); expect(a).toBeGreaterThan(b); expect(d).toBeGreaterThan(c); expect(dot(left, 5, 5)[3]).toBe(0);
});

it('takes a magenta wall away without a pink rim', () => {
  const c = createCanvas(200, 200), x = c.getContext('2d'); x.fillStyle = '#ff00ff'; x.fillRect(0, 0, 200, 200); x.drawImage(ball(), 0, 0);
  const I = x.getImageData(0, 0, 200, 200), box = cutOut(I as never); expect(box.width).toBeGreaterThan(136); expect(box.width).toBeLessThan(150);
  for (let i = 0; i < I.data.length; i += 4) if (I.data[i + 3] > 120) expect(Math.min(I.data[i], I.data[i + 2]) - I.data[i + 1]).toBeLessThan(40);
});

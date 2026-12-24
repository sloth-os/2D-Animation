import { describe, expect, it } from 'vitest';
import { drop, type Cel } from '../films/christmas/cels.ts';
import { clock, paintings, type Part } from '../films/christmas/play.ts';
import { reel } from '../films/christmas/reel.ts';
import { SHOTS } from '../films/christmas/shots.ts';

const cel = (pose: number, way = 0): Cel => ({ file: '', pose, way, lamps: [] });

describe('The Long Red Scarf', () => {
  it('holds a main pose, hurries through the drawings between, and holds the next one', () => {
    const all = [cel(0), cel(0, 0.25), cel(0, 0.5), cel(0, 0.75), cel(1)], part = { seconds: 3, place: 'x', beats: [[1, 0.6], [2, 0]] } as Part, seen = Array.from({ length: 36 }, (_, f) => { const c = all[clock(all, part, f / 12).i]; return c.pose + c.way; });
    expect(seen.slice(0, 12)).toEqual(Array(12).fill(0)); expect(new Set(seen)).toEqual(new Set([0, 0.25, 0.5, 0.75, 1])); expect([...seen].sort((a, b) => a - b)).toEqual(seen); expect(seen.at(-1)).toBe(1);
  });
  it('goes round and round in a walk', () => { const all = [cel(0), cel(0, 0.5), cel(1), cel(1, 0.5)], part = { seconds: 9, place: 'x', round: 1 } as Part; expect([0, 0.3, 0.6, 0.9, 1.1].map((t) => clock(all, part, t).i)).toEqual([0, 1, 2, 3, 0]); });
  it('takes crumbs away and leaves the figure', () => { const w = 200, h = 120, d = new Uint8ClampedArray(w * h * 4), put = (x: number, y: number) => { d[(y * w + x) * 4 + 3] = 255; }; for (let y = 30; y < 90; y++) for (let x = 60; x < 120; x++) put(x, y); put(20, 20); put(21, 20); drop({ d, w, h }); expect(d[(20 * w + 20) * 4 + 3]).toBe(0); expect(d[(60 * w + 90) * 4 + 3]).toBe(255); });
  it('runs for about five minutes, and every act has its drawings and beats that fit', async () => {
    paintings.empty = true; const parts = await reel(), all = parts.reduce((a, [, p]) => a + p.seconds, 0); expect(all).toBeGreaterThan(290); expect(all).toBeLessThan(330); expect(new Set(parts.map(([id]) => id)).size).toBe(parts.length);
    for (const [id, p] of parts) { if (!p.act) continue; const shot = SHOTS[p.act]; expect(shot, id).toBeTruthy(); if (p.beats) { expect((p.from ?? 0) + p.beats.length, id).toBeLessThanOrEqual(shot.sheets.length * 4); expect(p.beats.slice(0, -1).reduce((a, [h, m]) => a + h + m, 0), id).toBeLessThan(p.seconds); } }
  });
});

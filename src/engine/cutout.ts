import { clamp } from './anim.ts';

/** Takes the plain colour behind a drawing away, as cel paint on clear film: the drawing stays, its soft edges stay soft. */
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Crop { x: number; y: number; width: number; height: number }

const chroma = (r: number, g: number, b: number): [number, number, number] => [0.299 * r + 0.587 * g + 0.114 * b, -0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];
/** The colour that most of the border has. */
export function backdrop({ data, width, height }: Pixels): [number, number, number] {
  const count = new Map<number, { n: number; sum: [number, number, number] }>(), see = (x: number, y: number) => { const i = (y * width + x) * 4, key = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5), c = count.get(key) ?? { n: 0, sum: [0, 0, 0] }; c.n++; for (let k = 0; k < 3; k++) c.sum[k] += data[i + k]; count.set(key, c); };
  for (let x = 0; x < width; x += 2) { see(x, 0); see(x, height - 1); } for (let y = 0; y < height; y += 2) { see(0, y); see(width - 1, y); }
  const best = [...count.values()].sort((a, b) => b.n - a.n)[0]; return best.sum.map((v) => Math.round(v / best.n)) as [number, number, number];
}

/** Makes `color` clear in place and returns the box that still holds something. `reach` is how unlike the colour a dot may be, 1 is usual. */
export function cutOut(p: Pixels, color = backdrop(p), reach = 1): Crop {
  const { data, width, height } = p, n = width * height, [ky, kb, kr] = chroma(...color), vivid = Math.hypot(kb, kr) > 45, lo = (vivid ? 34 : 16) * reach, hi = (vivid ? 74 : 40) * reach;
  const solid = new Uint8Array(n); // 0 clear … 255 kept
  for (let i = 0; i < n; i++) { const q = i * 4, [y, b, r] = chroma(data[q], data[q + 1], data[q + 2]), d = vivid ? Math.hypot(b - kb, r - kr) + Math.max(0, Math.abs(y - ky) - 90) * 0.5 : Math.hypot(y - ky, b - kb, r - kr), k = clamp((d - lo) / (hi - lo), 0, 1); solid[i] = Math.round(k * k * (3 - 2 * k) * 255); }
  if (!vivid) {
    // Grey, white and black are inside drawings too, so only what can be reached from the border goes.
    const out = new Uint8Array(n), stack: number[] = [], go = (i: number) => { if (!out[i]) { out[i] = 1; if (solid[i] < 128) stack.push(i); } };
    for (let x = 0; x < width; x++) { go(x); go((height - 1) * width + x); } for (let y = 0; y < height; y++) { go(y * width); go(y * width + width - 1); }
    while (stack.length) { const i = stack.pop()!, x = i % width; if (x) go(i - 1); if (x < width - 1) go(i + 1); if (i >= width) go(i - width); if (i < n - width) go(i + width); }
    for (let i = 0; i < n; i++) if (!out[i]) solid[i] = 255;
  }
  let x0 = width, y0 = height, x1 = -1, y1 = -1; const main = color.indexOf(Math.max(...color)), others = [0, 1, 2].filter((k) => k !== main);
  // A magenta, yellow or cyan wall throws two colours at once: both come down to the third by as much as they stand above it together.
  const third = color.indexOf(Math.min(...color)), pair = [0, 1, 2].filter((k) => k !== third), double = vivid && Math.min(...pair.map((k) => color[k])) - color[third] > 90 && Math.abs(color[pair[0]] - color[pair[1]]) < 90;
  for (let i = 0; i < n; i++) {
    const q = i * 4, a = solid[i], x = i % width, y = (i / width) | 0;
    // Light from a green wall also falls on the edges: take it off where the drawing meets it.
    if (vivid && a) { const most = Math.max(data[q + others[0]], data[q + others[1]]); let near = a < 255; if (!near) for (const j of [i - 2, i + 2, i - 2 * width, i + 2 * width]) if (j >= 0 && j < n && solid[j] < 200) { near = true; break; } if (near && double) { const spill = Math.min(data[q + pair[0]], data[q + pair[1]]) - data[q + third]; if (spill > 0) for (const k of pair) data[q + k] -= spill; } else if (near && data[q + main] > most) data[q + main] = most; }
    data[q + 3] = Math.min(data[q + 3], a); if (a > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return { x: 0, y: 0, width: 0, height: 0 };
  x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); return { x: x0, y: y0, width: Math.min(width, x1 + 3) - x0, height: Math.min(height, y1 + 3) - y0 };
}

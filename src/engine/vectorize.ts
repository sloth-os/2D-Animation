import type { Pixels } from './cutout.ts';

/**
 * Turns a picture made of pixels into one made of shapes, with no library and no network.
 *
 * 1. Flat patches of colour are found, then joined two by two, always the pair whose joining costs the picture least
 *    for the length of outline it saves (Mumford and Shah's idea, as Koepfler, Lopez and Morel solve it).
 *    A patch may hold an even run of colour, not only one colour, so a painted sky stays a few shapes.
 * 2. Where two patches meet, their outline is fitted once with Bézier curves, and both use it. So nothing gapes.
 * 3. Shapes are stacked from the largest to the smallest, each without holes, which keeps the file small.
 */
export interface VectorOptions {
  /** How much is kept. 1 is usual, 0.25 is a poster, 4 keeps nearly every brush mark. */
  detail?: number;
  /** Look for outlines between the pixels, at twice the size. Thin lines stay whole, and it takes four times as long. Left out: yes, up to 2.7 million pixels. */
  fine?: boolean;
}
export interface Vector { svg: string; shapes: number; curves: number }

type Rgb = [number, number, number];
const N = 16; // Sums kept for each patch: n, x, y, xx, xy, yy, then for each channel c, cx, cy, and cc over all of them.

export function vectorize(p: Pixels, options: VectorOptions = {}): Vector {
  const { width: w, height: h } = p; if (!(w > 0 && h > 0)) throw new Error('The picture is empty.');
  const detail = Math.max(0.25, Math.min(4, options.detail ?? 1)), fine = options.fine ?? w * h <= 2.7e6, large = fine ? doubled(p) : p, calm = still(large, fine ? 4 : 2), k = fine ? 2 : 1, { label, count, clear } = patches(calm, detail);
  const joined = join(label, count, add(calm, label, count, SEEN), w * k, h * k, (1100 * k * Math.max(0.3, Math.min(2, Math.sqrt(w * h) / 1440))) / (detail * detail), clear, k);
  // Colours are taken from inside each shape, where nothing of its neighbours is mixed in. One with hardly any inside keeps all it has.
  const inside = joined.label.slice(), W = w * k, all = add(calm, joined.label, joined.count);
  for (let i = 0, l = joined.label; i < l.length; i++) { const x = i % W; if ((x && l[i - 1] !== l[i]) || (x < W - 1 && l[i + 1] !== l[i]) || (i >= W && l[i - W] !== l[i]) || (i < l.length - W && l[i + W] !== l[i])) inside[i] = -1; }
  const pure = add(calm, inside, joined.count); for (let q = 0; q < joined.count; q++) if (pure[q * N] < Math.max(6, all[q * N] * 0.12)) pure.set(all.subarray(q * N, q * N + N), q * N);
  return draw(joined.label, pure, large, clear, k);
}

/** Colour as it is judged while patches are joined: differences in the dark weigh more than their numbers say. */
const SEEN = Float64Array.from({ length: 256 }, (_, v) => 255 * (v / 255) ** 0.75), SAME = Float64Array.from({ length: 256 }, (_, v) => v);

/** Take out grain and the noise of JPEG, and leave edges alone: of every two pixels on opposite sides, only the one more like the middle counts. */
function still(p: Pixels, turns: number): Pixels {
  const { width: w, height: h } = p; let from = p.data;
  for (let turn = 0; turn < turns; turn++) {
    const d = from, out = new Uint8ClampedArray(d);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2]; let sr = r, sg = g, sb = b;
      for (let k = 0; k < 4; k++) {
        const o = k === 0 ? 4 : k === 1 ? w * 4 : k === 2 ? w * 4 + 4 : w * 4 - 4, m = i - o, n = i + o, am = Math.abs(d[m] - r) + Math.abs(d[m + 1] - g) + Math.abs(d[m + 2] - b), an = Math.abs(d[n] - r) + Math.abs(d[n + 1] - g) + Math.abs(d[n + 2] - b), q = am < an ? m : n;
        sr += d[q]; sg += d[q + 1]; sb += d[q + 2];
      }
      out[i] = sr / 5; out[i + 1] = sg / 5; out[i + 2] = sb / 5;
    }
    from = out;
  }
  return { data: from, width: w, height: h };
}

/** The picture at twice its size, with soft steps in between (Catmull-Rom), so that an outline can run between two pixels. */
function doubled(p: Pixels): Pixels {
  const { data: d, width: w, height: h } = p, W = w * 2, H = h * 2, wide = new Float32Array(W * h * 4), out = new Uint8ClampedArray(W * H * 4), K = [-0.0703125, 0.8671875, 0.2265625, -0.0234375];
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
    const m = x >> 1, s = x & 1 ? 1 : -1, o = (y * W + x) * 4;
    for (let j = 0; j < 4; j++) { const q = (y * w + Math.max(0, Math.min(w - 1, m + s * (j - 1)))) * 4, f = K[j]; wide[o] += d[q] * f; wide[o + 1] += d[q + 1] * f; wide[o + 2] += d[q + 2] * f; wide[o + 3] += d[q + 3] * f; }
  }
  const line = new Float32Array(W * 4);
  for (let y = 0; y < H; y++) {
    const m = y >> 1, s = y & 1 ? 1 : -1; line.fill(0);
    for (let j = 0; j < 4; j++) { const q = Math.max(0, Math.min(h - 1, m + s * (j - 1))) * W * 4, f = K[j]; for (let x = 0; x < W * 4; x++) line[x] += wide[q + x] * f; }
    out.set(line, y * W * 4);
  }
  return { data: out, width: W, height: H };
}

/** Patches of nearly one colour. Patch 0 is what cannot be seen, when there is any. */
function patches(p: Pixels, detail: number) {
  const { data: d, width: w, height: h } = p, all = w * h, label = new Int32Array(all).fill(-1), stack = new Int32Array(all), reach = 9 / Math.sqrt(detail);
  let count = 0, clear = false;
  for (let i = 0; i < all; i++) if (d[i * 4 + 3] < 128) { label[i] = 0; clear = true; }
  if (clear) count = 1;
  for (let from = 0; from < all; from++) {
    if (label[from] >= 0) continue;
    const id = count++, r = d[from * 4], g = d[from * 4 + 1], b = d[from * 4 + 2]; let top = 0; stack[top++] = from; label[from] = id;
    const visit = (i: number) => { if (label[i] < 0 && Math.abs(d[i * 4] - r) <= reach && Math.abs(d[i * 4 + 1] - g) <= reach && Math.abs(d[i * 4 + 2] - b) <= reach) { label[i] = id; stack[top++] = i; } };
    while (top) { const i = stack[--top], x = i % w; if (x) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < all - w) visit(i + w); }
  }
  return { label, count, clear };
}

function add(p: Pixels, label: Int32Array, count: number, scale = SAME) {
  const { data: d, width: w } = p, s = new Float64Array(count * N);
  for (let i = 0; i < label.length; i++) {
    if (label[i] < 0) continue; const o = label[i] * N, x = i % w, y = (i / w) | 0; s[o] += 1; s[o + 1] += x; s[o + 2] += y; s[o + 3] += x * x; s[o + 4] += x * y; s[o + 5] += y * y;
    for (let k = 0; k < 3; k++) { const c = scale[d[i * 4 + k]], q = o + 6 + k * 3; s[q] += c; s[q + 1] += c * x; s[q + 2] += c * y; s[o + 15] += c * c; }
  }
  return s;
}

/** What is left over when a patch is painted as well as it can be: with one colour, or with an even run when it is large enough for one. */
function left(s: Float64Array, a: number, t: Float64Array | null = null, b = 0) {
  const v = (k: number) => s[a + k] + (t ? t[b + k] : 0), n = v(0), x = v(1), y = v(2); let e = v(15);
  const xx = v(3) - x * x / n, xy = v(4) - x * y / n, yy = v(5) - y * y / n, det = xx * yy - xy * xy, run = n >= 40 && det > n * n;
  for (let k = 6; k < 15; k += 3) {
    const c = v(k); e -= c * c / n;
    if (run) { const cx = v(k + 1) - x * c / n, cy = v(k + 2) - y * c / n; e -= (cx * cx * yy - 2 * cx * cy * xy + cy * cy * xx) / det; }
  }
  return Math.max(0, e);
}

function join(label: Int32Array, count: number, s: Float64Array, w: number, h: number, limit: number, clear: boolean, k: number) {
  // Neighbours are kept in small maps: patch → length of outline they share.
  const near: Map<number, number>[] = Array.from({ length: count }, () => new Map());
  const touch = (a: number, b: number) => { if (a !== b) { near[a].set(b, (near[a].get(b) ?? 0) + 1); near[b].set(a, (near[b].get(a) ?? 0) + 1); } };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (x < w - 1) touch(label[i], label[i + 1]); if (y < h - 1) touch(label[i], label[i + w]); }
  const own = new Float64Array(count), into = new Int32Array(count).map((_, i) => i), heap = new Heap();
  for (let i = 0; i < count; i++) own[i] = left(s, i * N);
  const root = (i: number) => { while (into[i] !== i) i = into[i] = into[into[i]]; return i; }, price = (a: number, b: number) => Math.max(0, left(s, a * N, s, b * N) - own[a] - own[b]) / near[a].get(b)!;
  const offer = (a: number, b: number) => { if (clear && (a === 0 || b === 0)) return; const cost = price(a, b); if (cost < limit) heap.push(cost, a, b); };
  for (let a = 0; a < count; a++) for (const b of near[a].keys()) if (a < b) offer(a, b);
  const merge = (a: number, b: number) => {
    if (near[a].size < near[b].size) [a, b] = [b, a];
    for (let k = 0; k < N; k++) s[a * N + k] += s[b * N + k];
    into[b] = a; own[a] = left(s, a * N); near[a].delete(b);
    for (const [c, length] of near[b]) { if (c === a) continue; near[c].delete(b); const sum = (near[a].get(c) ?? 0) + length; near[a].set(c, sum); near[c].set(a, sum); offer(a, c); }
    near[b].clear();
  };
  const settle = () => { while (heap.pop()) {
    // Prices go stale as patches grow. One is worked out afresh when its turn comes, and waits again if it has gone up.
    const a = root(heap.a), b = root(heap.b); if (a === b) continue;
    const cost = price(a, b); if (cost > heap.price * 1.02 + 1e-6) { if (cost < limit) heap.push(cost, a, b); } else merge(a, b);
  } };
  settle();
  // The soft pixels of an edge are no patch of their own: a sliver whose colour lies between those on its two sides goes to the nearer one. An inked line is darker than both, so it stays.
  const colour = (a: number, x: number, y: number) => {
    const o = a * N, n = s[o], mx = s[o + 1] / n, my = s[o + 2] / n, xx = s[o + 3] - mx * mx * n, xy = s[o + 4] - mx * my * n, yy = s[o + 5] - my * my * n, det = xx * yy - xy * xy, run = n >= 150 && det > n * n;
    return [6, 9, 12].map((k) => { const c = s[o + k], cx = s[o + k + 1] - mx * c, cy = s[o + k + 2] - my * c; return c / n + (run ? ((cx * yy - cy * xy) * (x - mx) + (cy * xx - cx * xy) * (y - my)) / det : 0); });
  };
  for (let turn = 0; turn < 3; turn++) {
    let found = 0;
    for (let q = clear ? 1 : 0; q < count; q++) {
      if (into[q] !== q || near[q].size < 2) continue;
      const n = s[q * N]; let edge = 0, a = -1, b = -1, la = 0, lb = 0; for (const [c, length] of near[q]) { edge += length; if (clear && c === 0) continue; if (length > la) { b = a; lb = la; a = c; la = length; } else if (length > lb) { b = c; lb = length; } }
      if (b < 0 || n / edge > 0.9 * k || la + lb < edge * 0.55) continue;
      const x = s[q * N + 1] / n, y = s[q * N + 2] / n, me = [6, 9, 12].map((c) => s[q * N + c] / n), A = colour(a, x, y), B = colour(b, x, y), D = B.map((v, i) => v - A[i]), long = D[0] ** 2 + D[1] ** 2 + D[2] ** 2; if (long < 100) continue;
      const t = me.reduce((v, c, i) => v + (c - A[i]) * D[i], 0) / long, off = Math.sqrt(me.reduce((v, c, i) => v + (c - A[i] - t * D[i]) ** 2, 0)); if (t < 0.04 || t > 0.96 || off > 10 + 0.15 * Math.sqrt(long)) continue;
      merge(t < 0.5 ? a : b, q); found++;
    }
    if (!found) break; settle();
  }
  const names = new Int32Array(count).fill(-1), out = new Int32Array(label.length); let kept = clear ? 1 : 0; if (clear) names[0] = 0;
  for (let i = 0; i < out.length; i++) { const r = root(label[i]); if (names[r] < 0) names[r] = kept++; out[i] = names[r]; }
  return { label: out, count: kept };
}

/** A heap in flat arrays: a large picture offers millions of pairs. */
class Heap {
  a = 0; b = 0; price = 0;
  private cost = new Float64Array(1 << 16); private who = new Int32Array(2 << 16); private size = 0;
  push(cost: number, a: number, b: number) {
    if (this.size === this.cost.length) { const c = new Float64Array(this.size * 2); c.set(this.cost); this.cost = c; const q = new Int32Array(this.size * 4); q.set(this.who); this.who = q; }
    let i = this.size++; while (i) { const up = (i - 1) >> 1; if (this.cost[up] <= cost) break; this.move(up, i); i = up; }
    this.cost[i] = cost; this.who[i * 2] = a; this.who[i * 2 + 1] = b;
  }
  pop() {
    if (!this.size) return false;
    this.a = this.who[0]; this.b = this.who[1]; this.price = this.cost[0];
    const n = --this.size, cost = this.cost[n]; let i = 0;
    for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && this.cost[c + 1] < this.cost[c]) c++; if (this.cost[c] >= cost) break; this.move(c, i); i = c; }
    if (n) this.move(n, i); return true;
  }
  private move(from: number, to: number) { this.cost[to] = this.cost[from]; this.who[to * 2] = this.who[from * 2]; this.who[to * 2 + 1] = this.who[from * 2 + 1]; }
}

// Outlines -------------------------------------------------------------------------------------------------------
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];

function draw(label: Int32Array, s: Float64Array, p: Pixels, clear: boolean, k: number): Vector {
  const { data: ink, width: w, height: h } = p;
  const W = w + 1, at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : label[y * w + x]);
  /** A corner of the pixel grid where three patches meet, or the corner of the picture: outlines end there. */
  const knot = (v: number) => {
    const x = v % W, y = (v / W) | 0, a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x, y), d = at(x - 1, y);
    return (a !== b ? 1 : 0) + (b !== c ? 1 : 0) + (c !== d ? 1 : 0) + (d !== a ? 1 : 0) > 2 || ((x === 0 || x === w) && (y === 0 || y === h));
  };
  /** Follow a patch around from the upper left corner of a pixel, keeping the patch on the right. */
  const seen = new Uint8Array(W * (h + 1));
  const follow = (x: number, y: number, id: number) => {
    const x0 = x, y0 = y, loop: number[] = [], turns: number[] = []; let dir = 0, area = 0;
    do {
      const v = y * W + x; loop.push(v); turns.push(dir); if (dir === 0) seen[v] = 1; area += x * DY[dir] - y * DX[dir]; x += DX[dir]; y += DY[dir];
      const right = dir === 0 ? at(x, y) : dir === 1 ? at(x - 1, y) : dir === 2 ? at(x - 1, y - 1) : at(x, y - 1), ahead = dir === 0 ? at(x, y - 1) : dir === 1 ? at(x, y) : dir === 2 ? at(x - 1, y) : at(x - 1, y - 1);
      if (right !== id) dir = (dir + 1) & 3; else if (ahead === id) dir = (dir + 3) & 3;
    } while (x !== x0 || y !== y0 || dir !== 0);
    return { loop, turns, area: area / 2 };
  };

  /** Where an edge truly runs: how far from the line between two pixels the colour is half that of one side and half that of the other. */
  const exact = (x: number, y: number, upright: boolean) => {
    const step = upright ? 1 : w, i = y * w + x; if (upright ? x === 0 || x === w : y === 0 || y === h) return 0;
    const far = (from: number, way: number, room: number, other: number) => { let best = from, most = -1; for (let j = 0; j < 4 && j < room && label[from + way * j] === label[from]; j++) { const q = (from + way * j) * 4, d = Math.abs(ink[q] - ink[other]) + Math.abs(ink[q + 1] - ink[other + 1]) + Math.abs(ink[q + 2] - ink[other + 2]) + Math.abs(ink[q + 3] - ink[other + 3]); if (d > most) { most = d; best = from + way * j; } } return best; };
    const at0 = upright ? x : y, a = far(i - step, -step, at0, i * 4), b = far(i, step, (upright ? w : h) - at0, (i - step) * 4), D = [0, 1, 2, 3].map((c) => ink[b * 4 + c] - ink[a * 4 + c]), long = D[0] ** 2 + D[1] ** 2 + D[2] ** 2 + D[3] ** 2; if (long < 400) return 0;
    let was = 0, best = 0, near = 9; const n = (b - a) / step, zero = (i - a) / step;
    for (let j = 1; j <= n; j++) { const q = (a + j * step) * 4; let t = 0; for (let c = 0; c < 4; c++) t += (ink[q + c] - ink[a * 4 + c]) * D[c]; t /= long; if (was < 0.5 && t >= 0.5) { const place = j - 1 + (0.5 - was) / (t - was) + 0.5 - zero; if (Math.abs(place) < near) { near = Math.abs(place); best = place; } } was = t; }
    return near <= 2 ? best : 0;
  };

  interface Shape { id: number; area: number; loops: number[][] }
  const shapes = new Map<number, Shape>(), fits = new Map<number, number[]>();
  /** An outline between two knots, as curves of six numbers each after a starting point. Fitted once, whoever asks first. */
  const arc = (loop: number[], turns: number[], from: number, to: number, round: boolean): number[] => {
    const n = loop.length, crack = (i: number) => { const v = loop[i % n], d = turns[i % n]; return (d === 0 ? v : d === 2 ? v - 1 : d === 1 ? v : v - W) * 2 + (d & 1); };
    const first = crack(from), last = crack(to - 1), key = Math.min(first, last), back = round ? turns[from % n] > 1 : first > last;
    let fit = fits.get(key);
    if (!fit) {
      const mid = (i: number): [number, number] => { const v = loop[i % n], d = turns[i % n], x = v % W, y = (v / W) | 0, off = exact(d & 1 ? x : x - (d === 2 ? 1 : 0), d & 1 ? y - (d === 3 ? 1 : 0) : y, (d & 1) === 1); return [x + DX[d] / 2 + (d & 1 ? off : 0), y + DY[d] / 2 + (d & 1 ? 0 : off)]; };
      const end = (i: number): [number, number] => { const v = loop[i % n]; return [v % W, (v / W) | 0]; };
      const line: [number, number][] = []; if (!round) line.push(end(from)); for (let i = from; i < to; i++) line.push(mid(i)); line.push(round ? mid(from) : end(to));
      if (back) line.reverse(); fit = curves(line, round); fits.set(key, fit);
    }
    return back ? reversed(fit) : fit;
  };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const id = label[i]; if ((clear && id === 0) || at(x, y - 1) === id || seen[y * W + x]) continue;
    const known = shapes.get(id); if (known && !clear) continue; // Its first outline is the outer one. Holes are covered by what lies in them.
    const { loop, turns, area } = follow(x, y, id), n = loop.length, knots: number[] = []; for (let k = 0; k < n; k++) if (knot(loop[k])) knots.push(k);
    let path: number[] = [];
    if (!knots.length) {
      let start = 0, low = Infinity; for (let k = 0; k < n; k++) { const d = turns[k], c = (d === 0 || d === 1 ? loop[k] : d === 2 ? loop[k] - 1 : loop[k] - W) * 2 + (d & 1); if (c < low) { low = c; start = k; } }
      path = arc(loop, turns, start, start + n, true);
    } else for (let k = 0; k < knots.length; k++) { const part = arc(loop, turns, knots[k], k + 1 < knots.length ? knots[k + 1] : knots[0] + n, false); if (path.length) for (let q = 2; q < part.length; q++) path.push(part[q]); else path = part.slice(); }
    if (known) known.loops.push(path); else shapes.set(id, { id, area, loops: [path] });
  }

  const order = [...shapes.values()].sort((a, b) => b.area - a.area), body: string[] = [], runs = gradients(order.map((q) => q.id), label, s, w), defs: string[] = []; let count = 0;
  for (const q of order) {
    const run = runs.get(q.id); let fill = '';
    if (typeof run === 'string') fill = run; else if (run) { fill = `url(#g${defs.length})`; defs.push(`<linearGradient id="g${defs.length}" gradientUnits="userSpaceOnUse" x1="${run.x1}" y1="${run.y1}" x2="${run.x2}" y2="${run.y2}"><stop stop-color="${run.from}"/><stop offset="1" stop-color="${run.to}"/></linearGradient>`); }
    // A hair of its own colour goes under the shapes that come later, or what lies beneath would shine through where two edges are softened.
    for (const l of q.loops) count += (l.length - 2) / 6;
    body.push(`<path d="${q.loops.map(written).join('')}" fill="${fill}" stroke="${fill}"/>`);
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w / k}" height="${h / k}" viewBox="0 0 ${w} ${h}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}<g stroke-width="${0.25 * k}" stroke-linejoin="round"${clear ? ' fill-rule="evenodd"' : ''}>${body.join('')}</g></svg>`, shapes: order.length, curves: count };
}

/** The colour of each patch, or the run of colour through it. */
function gradients(ids: number[], label: Int32Array, s: Float64Array, w: number) {
  type Run = { mx: number; my: number; dx: number; dy: number; base: Rgb; slope: Rgb; low: number; high: number };
  const out = new Map<number, string | { x1: number; y1: number; x2: number; y2: number; from: string; to: string }>(), runs = new Map<number, Run>();
  for (const id of ids) {
    const o = id * N, n = s[o], x = s[o + 1], y = s[o + 2], base = [6, 9, 12].map((k) => s[o + k] / n) as Rgb; out.set(id, hex(base));
    const xx = s[o + 3] - x * x / n, xy = s[o + 4] - x * y / n, yy = s[o + 5] - y * y / n, det = xx * yy - xy * xy; if (n < 150 || det <= n * n) continue;
    let gain = 0, a = 0, b = 0, c = 0; const slopes = [6, 9, 12].map((k) => { const cx = s[o + k + 1] - x * s[o + k] / n, cy = s[o + k + 2] - y * s[o + k] / n, gx = (cx * yy - cy * xy) / det, gy = (cy * xx - cx * xy) / det; gain += gx * cx + gy * cy; a += gx * gx; b += gx * gy; c += gy * gy; return [gx, gy]; });
    if (gain / n < 3) continue;
    const turn = Math.atan2(2 * b, a - c) / 2, dx = Math.cos(turn), dy = Math.sin(turn);
    runs.set(id, { mx: x / n, my: y / n, dx, dy, base, slope: slopes.map(([gx, gy]) => gx * dx + gy * dy) as Rgb, low: Infinity, high: -Infinity });
  }
  if (runs.size) for (let i = 0; i < label.length; i++) { const r = runs.get(label[i]); if (r) { const t = (i % w - r.mx) * r.dx + (((i / w) | 0) - r.my) * r.dy; if (t < r.low) r.low = t; if (t > r.high) r.high = t; } }
  for (const [id, r] of runs) {
    // A run may leave the colours there are. It is cut where the first channel would.
    let { low, high } = r; for (let k = 0; k < 3; k++) { const g = r.slope[k]; if (Math.abs(g) < 1e-6) continue; const t0 = -r.base[k] / g, t1 = (255 - r.base[k]) / g; low = Math.max(low, Math.min(t0, t1)); high = Math.min(high, Math.max(t0, t1)); }
    if (high - low < 1) continue; const p = (t: number) => hex(r.base.map((v, k) => v + r.slope[k] * t) as Rgb), q = (v: number) => Math.round(v * 10) / 10 + 0;
    out.set(id, { x1: q(r.mx + r.dx * low + 0.5), y1: q(r.my + r.dy * low + 0.5), x2: q(r.mx + r.dx * high + 0.5), y2: q(r.my + r.dy * high + 0.5), from: p(low), to: p(high) });
  }
  return out;
}
const hex = (c: Rgb) => { const h = `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`; return h[1] === h[2] && h[3] === h[4] && h[5] === h[6] ? `#${h[1]}${h[3]}${h[5]}` : h; };

function reversed(c: number[]) { const out: number[] = []; for (let i = c.length - 2; i >= 0; i -= 2) out.push(c[i], c[i + 1]); return out; }

/** As short as SVG allows: one decimal, relative to the point before, straight pieces as lines. */
function written(c: number[]) {
  const t = (v: number) => Math.round(v * 10); let x = t(c[0]), y = t(c[1]), out = '', was = '';
  const put = (op: string, v: number[]) => { if (op !== was) { out += op; was = op; } else if (v[0] >= 0) out += ' '; v.forEach((n, i) => { const a = Math.abs(n), whole = (a / 10) | 0, part = a % 10; out += `${i && n >= 0 ? ' ' : ''}${n < 0 ? '-' : ''}${whole || !part ? whole : ''}${part ? `.${part}` : ''}`; }); };
  put('M', [x, y]);
  for (let i = 2; i < c.length; i += 6) {
    const v = [0, 1, 2, 3, 4, 5].map((k) => t(c[i + k])), ex = v[4], ey = v[5];
    if (Math.abs((v[0] - x) * (ey - y) - (v[1] - y) * (ex - x)) <= 3 * Math.hypot(ex - x, ey - y) && Math.abs((v[2] - x) * (ey - y) - (v[3] - y) * (ex - x)) <= 3 * Math.hypot(ex - x, ey - y)) { if (ex !== x || ey !== y) put('l', [ex - x, ey - y]); } else put('c', [v[0] - x, v[1] - y, v[2] - x, v[3] - y, ex - x, ey - y]);
    x = ex; y = ey;
  }
  return `${out}z`;
}

// Curves ---------------------------------------------------------------------------------------------------------
type P = [number, number];
/** Fit curves to a stepped line: find its corners, smooth out the steps between them, then fit (Schneider's way). */
function curves(line: P[], round: boolean): number[] {
  const n = line.length, k = 5, sharp: number[] = [0], bend = new Float64Array(n);
  for (let i = 2; i < n - 2; i++) { const a = line[Math.max(0, i - k)], b = line[i], c = line[Math.min(n - 1, i + k)], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1]; bend[i] = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)); }
  for (let i = 2; i < n - 2; i++) { if (bend[i] < 1.05) continue; let top = true; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) if (bend[j] > bend[i] || (bend[j] === bend[i] && j < i)) top = false; if (top && i - sharp[sharp.length - 1] > 2) sharp.push(i); }
  sharp.push(n - 1);
  const out: number[] = [line[0][0], line[0][1]];
  // A closed line without corners goes on smoothly over its own start.
  const whole = round && sharp.length === 2 && n > 8, over: P | null = whole ? unit([line[1][0] - line[n - 2][0], line[1][1] - line[n - 2][1]]) : null;
  for (let q = 0; q + 1 < sharp.length; q++) {
    let part = line.slice(sharp[q], sharp[q + 1] + 1);
    for (let turn = 0; turn < SMOOTH && part.length > 3; turn++) part = part.map((v, i): P => (i === 0 || i === part.length - 1 ? v : [(part[i - 1][0] + 2 * v[0] + part[i + 1][0]) / 4, (part[i - 1][1] + 2 * v[1] + part[i + 1][1]) / 4]));
    fit(part, 0, part.length - 1, over ?? tangent(part, 0, 1), over ? [-over[0], -over[1]] : tangent(part, part.length - 1, -1), out);
  }
  return out;
}
const unit = (v: P): P => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const tangent = (p: P[], i: number, step: number): P => { const j = Math.max(0, Math.min(p.length - 1, i + step * Math.min(4, p.length - 1))); return unit([p[j][0] - p[i][0], p[j][1] - p[i][1]]); };
const TOLERANCE = 0.75, SMOOTH = 4;

function fit(p: P[], a: number, b: number, t0: P, t1: P, out: number[]) {
  const A = p[a], B = p[b], n = b - a, long = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (n < 2) { out.push(A[0] + (B[0] - A[0]) / 3, A[1] + (B[1] - A[1]) / 3, B[0] - (B[0] - A[0]) / 3, B[1] - (B[1] - A[1]) / 3, B[0], B[1]); return; }
  let split = a + (n >> 1);
  if (n <= 400) {
    const u = new Float64Array(n + 1); for (let i = 1; i <= n; i++) u[i] = u[i - 1] + Math.hypot(p[a + i][0] - p[a + i - 1][0], p[a + i][1] - p[a + i - 1][1]); for (let i = 1; i <= n; i++) u[i] /= u[n] || 1;
    for (let turn = 0; turn < 4; turn++) {
      let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
      for (let i = 0; i <= n; i++) {
        const t = u[i], m = 1 - t, b0 = m * m * m, b1 = 3 * t * m * m, b2 = 3 * t * t * m, b3 = t * t * t, ax = t0[0] * b1, ay = t0[1] * b1, bx = t1[0] * b2, by = t1[1] * b2, rx = p[a + i][0] - A[0] * (b0 + b1) - B[0] * (b2 + b3), ry = p[a + i][1] - A[1] * (b0 + b1) - B[1] * (b2 + b3);
        c00 += ax * ax + ay * ay; c01 += ax * bx + ay * by; c11 += bx * bx + by * by; x0 += ax * rx + ay * ry; x1 += bx * rx + by * ry;
      }
      const det = c00 * c11 - c01 * c01; let l = det ? (x0 * c11 - x1 * c01) / det : 0, r = det ? (c00 * x1 - c01 * x0) / det : 0; if (!(l > long * 1e-3 && r > long * 1e-3) || l > long * 4 || r > long * 4) l = r = long / 3;
      const c1: P = [A[0] + t0[0] * l, A[1] + t0[1] * l], c2: P = [B[0] + t1[0] * r, B[1] + t1[1] * r]; let worst = 0;
      for (let i = 1; i < n; i++) {
        const t = u[i], m = 1 - t, q = (k: 0 | 1) => m * m * m * A[k] + 3 * t * m * m * c1[k] + 3 * t * t * m * c2[k] + t * t * t * B[k], ex = q(0) - p[a + i][0], ey = q(1) - p[a + i][1], e = ex * ex + ey * ey; if (e > worst) { worst = e; split = a + i; }
        const d = (k: 0 | 1) => 3 * (m * m * (c1[k] - A[k]) + 2 * m * t * (c2[k] - c1[k]) + t * t * (B[k] - c2[k])), dd = (k: 0 | 1) => 6 * (m * (c2[k] - 2 * c1[k] + A[k]) + t * (B[k] - 2 * c2[k] + c1[k])), dx = d(0), dy = d(1), low = dx * dx + dy * dy + ex * dd(0) + ey * dd(1); if (low) u[i] = Math.max(0, Math.min(1, t - (ex * dx + ey * dy) / low));
      }
      if (worst <= TOLERANCE * TOLERANCE) { out.push(c1[0], c1[1], c2[0], c2[1], B[0], B[1]); return; }
      if (worst > 16 * TOLERANCE * TOLERANCE) break;
    }
  }
  const i = Math.max(a, split - 2), j = Math.min(b, split + 2), mid = unit([p[i][0] - p[j][0], p[i][1] - p[j][1]]);
  fit(p, a, split, t0, mid, out); fit(p, split, b, [-mid[0], -mid[1]], t1, out);
}

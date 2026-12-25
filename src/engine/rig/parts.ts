import type { Pixels } from '../cutout.ts';
import { angle, dist, isArm, type Dab, type Face, LIMB_JOINTS, LIMBS, mid, smooth, tall, toBone, type Joint, type Limb, type Point, type Rig } from './bones.ts';
import { closed, depth, distanceTo, shrink, spread, without, type Small, pieces } from './mask.ts';

/** The bones a dot can follow. `tail0`, `tail1`… come after them. */
export const BONES = ['hips', 'chest', 'head', 'leftArm', 'leftFore', 'rightArm', 'rightFore', 'leftThigh', 'leftShin', 'leftSole', 'rightThigh', 'rightShin', 'rightSole'] as const;
export const boneOf = (l: Limb, end: 0 | 1 | 2) => BONES.indexOf((l.replace(/Arm|Leg/, '') + (isArm(l) ? ['Arm', 'Fore', 'Fore'] : ['Thigh', 'Shin', 'Sole'])[end]) as (typeof BONES)[number]);

/** A part of the drawing cut loose along its lines, with a net over it: each knot of the net follows one bone or a few. */
export interface Part {
  name: string; /** Its picture, premultiplied, smaller copies after it. */ skin: Skin[];
  /** Knots of the net as x, y in the drawing, and three of them for each triangle. */ at: Float32Array; tri: Uint16Array | Uint32Array;
  /** Up to four bones for each knot, and how much it follows each. */ bone: Int8Array; pull: Float32Array;
}
export interface Skin { x: number; y: number; w: number; h: number; k: number; data: Float32Array | Uint8ClampedArray }
export interface Parts { parts: Part[]; /** Which part each dot of a small copy went to, for showing it. */ map: { w: number; h: number; label: Int8Array } }

/** How thick a limb is: from its bone to the nearest line or edge on either side. */
function girth(s: Small, a: Point, b: Point, deep: Float32Array): number {
  const n: number[] = [], way = angle(a, b), side: Point = [Math.cos(way), -Math.sin(way)], i3 = (x: number, y: number) => (Math.round(y) * s.w + Math.round(x));
  for (let t = 0.25; t <= 0.9; t += 0.08) { const q = mid(a, b, t), both: number[] = []; for (const d of [-1, 1]) { let l = 1; for (; l < 200; l++) { const x = q[0] + side[0] * d * l, y = q[1] + side[1] * d * l; if (x < 1 || y < 1 || x >= s.w - 1 || y >= s.h - 1 || !s.inside[i3(x, y)]) break; const p = i3(x, y) * 3, o = i3(q[0] + side[0] * d * (l - 2), q[1] + side[1] * d * (l - 2)) * 3; if (l > 3 && Math.hypot(s.rgb[p] - s.rgb[o], s.rgb[p + 1] - s.rgb[o + 1], s.rgb[p + 2] - s.rgb[o + 2]) > 70) break; } both.push(l); } n.push((both[0] + both[1]) / 2, Math.max(1, deep[i3(...q)] ?? 1)); }
  return n.sort((x, y) => x - y)[n.length >> 1];
}

/** Cuts a drawing into body, limbs and tails, fills what the limbs covered, and lays a net over each. */
export function cutParts(p: Pixels, rig: Rig): Parts {
  const s = shrink(p, 560), { w, h, k } = s, n = w * h, J = (j: Joint): Point => [rig.joints[j][0] * k, rig.joints[j][1] * k], H = tall(rig) * k, deep = depth(s.inside, w, h);
  const limbs = rig.kind === 'thing' ? [] : LIMBS.filter((l) => !rig.still.includes(l)), tails = rig.tails.map((t) => ({ base: [t.base[0] * k, t.base[1] * k] as Point, tip: [t.tip[0] * k, t.tip[1] * k] as Point }));
  // Label 0 is the body, then the limbs, then the tails.
  const names = ['body', ...limbs, ...tails.map((_, i) => `tail${i}`)], chain = [[J('hips'), J('neck'), J('head')], ...limbs.map((l) => LIMB_JOINTS[l].map(J)), ...tails.map((t) => [t.base, t.tip])];
  const thick = chain.map((c, i) => (i === 0 ? H : i <= limbs.length ? Math.max(H * 0.018, Math.min(H * (isArm(limbs[i - 1]) ? 0.1 : 0.14), girth(s, c[1], c[2], deep) * 1.15)) : Math.max(3, dist(c[0], c[1]) * 0.45)));
  const away = (x: number, y: number, c: Point[]) => { let d = 1e9; for (let i = 1; i < c.length; i++) d = Math.min(d, toBone(x, y, c[i - 1], c[i])[0]); return d; };
  const seeds = new Int8Array(n).fill(-1), over = new Float32Array(n * names.length);
  const stroke = (l: number, a: Point, b: Point, r: number, clear = false) => { for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r)); y <= Math.min(h - 1, Math.max(a[1], b[1]) + r); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r)); x <= Math.min(w - 1, Math.max(a[0], b[0]) + r); x++) { const i = y * w + x; if (!s.inside[i] || toBone(x, y, a, b)[0] > r) continue; if (clear && names.some((_, m) => m && m <= limbs.length && !rig.behind.includes(limbs[m - 1]) && toBone(x, y, chain[m][0], chain[m][1])[0] > 0 && Math.min(toBone(x, y, mid(chain[m][0], chain[m][1], 0.3), chain[m][1])[0], toBone(x, y, chain[m][1], chain[m][2])[0]) < thick[m])) continue; seeds[i] = l; } };
  const core = Math.max(1.5, H * 0.03); stroke(0, chain[0][0], chain[0][1], core, true); stroke(0, chain[0][1], chain[0][2], core, true);
  if (rig.kind === 'figure') { stroke(0, mid(J('hips'), J('leftHip'), 0.6), mid(J('hips'), J('rightHip'), 0.6), core * 0.8, true); stroke(0, mid(J('neck'), J('leftShoulder'), 0.55), mid(J('neck'), J('rightShoulder'), 0.55), core * 0.6, true); }
  // A leg begins where the two part: above that hangs one belly, coat or robe before both of them.
  const step = (i: number, j: number) => Math.hypot(s.rgb[i * 3] - s.rgb[j * 3], s.rgb[i * 3 + 1] - s.rgb[j * 3 + 1], s.rgb[i * 3 + 2] - s.rgb[j * 3 + 2]), dot = (q: Point) => Math.max(0, Math.min(h - 1, Math.round(q[1]))) * w + Math.max(0, Math.min(w - 1, Math.round(q[0])));
  const whole = (a: Point, b: Point) => { const l = dist(a, b); for (let t = 0; t < l; t++) if (!s.inside[dot(mid(a, b, t / l))]) return false; return true; };
  const legs = limbs.map((l, i) => ({ l, c: chain[i + 1] })).filter((q) => !isArm(q.l)), on = (c: Point[], t: number) => (t < 0.5 ? mid(c[0], c[1], t * 2) : mid(c[1], c[2], t * 2 - 1)); let hem = 0;
  if (legs.length === 2) { hem = 0.95; while (hem > 0.05 && !whole(on(legs[0].c, hem), on(legs[1].c, hem))) hem -= 0.05; if (hem > 0.9) hem = 0.7; }
  // The body goes down to there, but not into dark fur or trousers that begin on the way.
  if (hem > 0.15) { const from = mid(on(legs[0].c, 0), on(legs[1].c, 0)), to = mid(on(legs[0].c, hem), on(legs[1].c, hem)), l = dist(from, to); let end = l * 0.92, was = dot(from); for (let t = 3; t < end; t += 3) { const j = dot(mid(from, to, t / l)); if (t > l * 0.45 && step(was, j) > 60) end = t - 4; was = j; } stroke(0, from, mid(from, to, end / l), core); }
  // The whole face is body, down to the chin.
  if (rig.face) { const f = rig.face, c: Point = [f.at[0] * k, f.at[1] * k], r = Math.min(...f.size) * k * 0.8, d: Point = [(f.size[0] * k * 0.8 - r), (f.size[1] * k * 0.8 - r)]; stroke(0, [c[0] - d[0], c[1] - d[1]], [c[0] + d[0], c[1] + d[1]], r, true); }
  else if (rig.kind === 'figure') for (let t = 0.3; t < 0.95; t += 0.1) { const q = mid(chain[0][1], chain[0][2], t), r = (deep[dot(q)] || 0) * 0.62; if (r > core) stroke(0, q, q, r, true); }
  limbs.forEach((l, i) => { const c = chain[i + 1], r = Math.max(1, thick[i + 1] * 0.4), from = isArm(l) ? 0.2 : Math.max(0.24, Math.min(0.85, hem + 0.06)); if (from < 0.5) stroke(i + 1, on(c, from), c[1], r); stroke(i + 1, on(c, Math.max(0.5, from)), c[2], r); });
  tails.forEach((t, i) => stroke(1 + limbs.length + i, mid(t.base, t.tip, 0.25), t.tip, Math.max(1, thick[1 + limbs.length + i] * 0.2)));
  for (let m = 1; m < names.length; m++) for (let i = 0; i < n; i++) if (s.inside[i]) { const x = i % w, y = (i / w) | 0, [a, b] = chain[m], l = dist(a, b) || 1, before = -((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l; over[m * n + i] = Math.max(0, away(x, y, chain[m]) / thick[m] - 1) + (m <= limbs.length ? Math.max(0, before / thick[m] + 0.2) * 2 : 0); }
  // Seen from the side, an arm hangs right before the trunk and hides where the body would be marked. Then all that lies well away from
  // the limbs is body, and so are legs that do not move by themselves.
  if (rig.kind === 'figure' && rig.facing !== 'front' && limbs.length) { let kept = 0; const l = dist(chain[0][0], chain[0][1]); for (let t = 0; t < l; t++) if (seeds[dot(mid(chain[0][0], chain[0][1], t / l))] === 0) kept++; if (kept < l * 0.5) { for (const q of rig.still) if (!isArm(q)) { const c = LIMB_JOINTS[q].map(J); stroke(0, mid(c[0], c[1], 0.5), c[1], core, true); stroke(0, c[1], c[2], core, true); } for (let i = 0; i < n; i++) if (s.inside[i] && seeds[i] < 0 && deep[i] > 2 && limbs.every((_, m) => over[(m + 1) * n + i] > 0.75)) seeds[i] = 0; } }
  const { label } = spread(seeds, s.inside, w, h, (i, j, l) => { const a = i * 3, b = j * 3, e = Math.hypot(s.rgb[a] - s.rgb[b], s.rgb[a + 1] - s.rgb[b + 1], s.rgb[a + 2] - s.rgb[b + 2]); return (1 + 14 * Math.max(0, Math.min(1.6, (e - 12) / 50))) * (1 + 3 * over[l * n + j]); });
  // Where a cut runs through plain cloth it is ragged. Each dot near it goes with most of its neighbours, unless a line runs there.
  const R0 = Math.max(2, Math.round(H * 0.013)); for (let turn = 0; turn < 3; turn++) { const was = label.slice(), count = new Int32Array(names.length); for (let i = 0; i < n; i++) { if (was[i] < 0) continue; const x = i % w, y = (i / w) | 0; if (x < R0 || y < R0 || x >= w - R0 || y >= h - R0) continue; let mixed = false; for (const j of [i - R0, i + R0, i - R0 * w, i + R0 * w]) if (was[j] >= 0 && was[j] !== was[i]) mixed = true; if (!mixed || Math.max(step(i, i + 2), step(i, i - 2), step(i, i + 2 * w), step(i, i - 2 * w)) > 34) continue; count.fill(0); for (let v = -R0; v <= R0; v++) for (let u = -R0; u <= R0; u++) { const l = was[i + v * w + u]; if (l >= 0 && u * u + v * v <= R0 * R0) count[l]++; } let best = was[i]; for (let l = 0; l < count.length; l++) if (count[l] > count[best]) best = l; label[i] = best; } }
  // Dark fur on a leg looks like the dark hand that hangs before it. What an arm took beyond its hand goes back when it is a thin
  // tip that lies along the body or a leg. A candle that the hand holds stays.
  const handed = label.slice(); limbs.forEach((l, q) => {
    if (!isArm(l)) return; const m = q + 1, [, b, c] = chain[m], r = thick[m], own = new Uint8Array(n), past = new Uint8Array(n); for (let i = 0; i < n; i++) if (handed[i] === m) own[i] = 1; const stout = without(own, w, h, r * 0.45);
    for (let i = 0; i < n; i++) if (own[i]) { const x = i % w, y = (i / w) | 0, d = toBone(x, y, b, c)[0], on = ((x - c[0]) * (c[0] - b[0]) + (y - c[1]) * (c[1] - b[1])) / (dist(b, c) || 1); if (on > -r * 0.5 && !stout[i] && d > r * 0.55) past[i] = 1; }
    for (const piece of pieces(past, w, h)) { if (piece.length > r * r * 1.5) continue; let along = 0, free = 0; const by = new Map<number, number>(); for (const i of piece) for (const j of [i - 1, i + 1, i - w, i + w]) { if (j < 0 || j >= n || handed[j] < 0) free++; else if (handed[j] !== m) { along++; by.set(handed[j], (by.get(handed[j]) ?? 0) + 1); } } if (along > (along + free) * 0.4) { const to = [...by].sort((x, y) => y[1] - x[1])[0][0]; for (const i of piece) label[i] = to; } }
  });
  // An inked line between a limb and what lies behind it belongs to the limb.
  const dark = (i: number) => s.rgb[i * 3] * 0.3 + s.rgb[i * 3 + 1] * 0.59 + s.rgb[i * 3 + 2] * 0.11;
  for (let turn = 0; turn < Math.max(2, Math.round(H / 160)); turn++) { const was = label.slice(); for (let i = w; i < n - w; i++) { if (was[i] !== 0) continue; for (const j of [i - 1, i + 1, i - w, i + w]) { const l = was[j]; if (l < 1 || l > limbs.length) continue; const o = 2 * i - j, far = o + (i - j) * 2; if (far >= 0 && far < n && s.inside[far] && dark(i) < dark(far) - 14 && dark(i) < 110) { label[i] = l; break; } } } }

  // Crumbs that the cut left on the wrong side go over to it.
  { const own = new Uint8Array(n); for (let i = 0; i < n; i++) own[i] = label[i] === 0 ? 1 : 0; const solid = without(own, w, h, Math.max(1.5, H * 0.011)), was = label.slice(), R = Math.ceil(H * 0.02); for (let i = 0; i < n; i++) if (own[i] && !solid[i]) { const x = i % w, y = (i / w) | 0; let far = 1e9, l = 0; for (let v = Math.max(0, y - R); v <= Math.min(h - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(w - 1, x + R); u++) { const q = was[v * w + u], d = (u - x) ** 2 + (v - y) ** 2; if (q > 0 && q <= limbs.length && d < far) { far = d; l = q; } } if (l) label[i] = l; } }
  const ink = inkOf(s), full = p.width * p.height, parts: Part[] = [];
  // What a part hides of the one behind it is made up from the colours round it: the body goes on under an arm that lies before it, and
  // a leg goes on a little under the coat. The body also gets an inked edge there, where the drawing has ink.
  const before = names.map((_, l) => l > 0 && l <= limbs.length && !rig.behind.includes(limbs[l - 1])), grown: ({ hide: Float32Array; paint: Float32Array; rim: Float32Array | null } | null)[] = names.map((_, l) => {
    const own = new Uint8Array(n); let any = 0; for (let i = 0; i < n; i++) if (label[i] === l) { own[i] = 1; any++; } if (!any || (l === 0 && !before.some(Boolean)) || before[l]) return null;
    const near = distanceTo(own, w, h), hide = new Float32Array(n), room = l ? own : without(closed(own, w, h, H * 0.09), w, h, H * 0.02); let some = 0;
    for (let i = 0; i < n; i++) if (label[i] >= 0 && label[i] !== l && (l ? label[i] === 0 && (near[i] < H * (l <= limbs.length ? 0.075 : 0.05) || (l <= limbs.length && away(i % w, (i / w) | 0, chain[l]) < thick[l] * 0.9)) : before[label[i]] && (room[i] || near[i] < H * 0.03))) { hide[i] = 1; some++; } if (!some) return null; let rim: Float32Array | null = null;
    if (!l && ink) { const all = new Uint8Array(n); for (let i = 0; i < n; i++) all[i] = own[i] || hide[i] ? 1 : 0; const edge = depth(all, w, h); rim = new Float32Array(n); for (let i = 0; i < n; i++) if (hide[i]) rim[i] = 1 - smooth(ink.wide * 0.6, ink.wide * 1.3, edge[i]); } return { hide, paint: fill(s, own), rim };
  });
  // How much nearer a dot is to the lower half of its limb than to the upper one, always measured inside the limb: a candle in a hand
  // reaches up beside the arm, and still goes with the hand.
  const hw = (w + 1) >> 1, hh = (h + 1) >> 1, lower = limbs.map((_, m) => { const [a, b, c] = chain[m + 1], own = new Uint8Array(hw * hh).fill(1), run = (from: Point, to: Point) => { const seed = new Int8Array(hw * hh).fill(-1), l = Math.max(1, dist(from, to)); for (let t = 0; t <= l; t++) { const q = mid(from, to, t / l); seed[Math.min(hh - 1, Math.max(0, q[1] >> 1)) * hw + Math.min(hw - 1, Math.max(0, q[0] >> 1))] = 0; } const big = (j: number) => Math.min(h - 1, ((j / hw) | 0) * 2) * w + Math.min(w - 1, (j % hw) * 2); return spread(seed, own, hw, hh, (i, j) => (label[big(j)] === m + 1 ? 1 : 4) * (1 + 0.12 * Math.max(0, Math.min(90, step(big(i), big(j)) - 25)))).cost; }, up = run(a, b), low = run(b, c); return (x: number, y: number) => { const u = Math.max(0, Math.min(hw - 1, Math.round((x * k) / 2))), v = Math.max(0, Math.min(hh - 1, Math.round((y * k) / 2))), i = v * hw + u; return ((up[i] - low[i]) * 2) / k; }; });
  const sheets = names.map(() => ({ data: null as Uint8ClampedArray | null, box: [p.width, p.height, -1, -1] })), mine = new Float32Array(names.length);
  for (let y = 0; y < p.height; y++) { const v = Math.max(0, Math.min(h - 1.001, (y + 0.5) * k - 0.5)), v0 = v | 0, q = v - v0; for (let x = 0; x < p.width; x++) {
    const i = (y * p.width + x) * 4, a0 = p.data[i + 3]; if (!a0) continue; const u = Math.max(0, Math.min(w - 1.001, (x + 0.5) * k - 0.5)), u0 = u | 0, f = u - u0, o = v0 * w + u0, four = [o, u0 + 1 < w ? o + 1 : o, v0 + 1 < h ? o + w : o, v0 + 1 < h && u0 + 1 < w ? o + w + 1 : o], part = [(1 - f) * (1 - q), f * (1 - q), (1 - f) * q, f * q];
    let sum = 0, one = -1; mine.fill(0); for (let z = 0; z < 4; z++) { const l = label[four[z]]; if (l >= 0) { mine[l] += part[z]; sum += part[z]; one = l; } }
    // Where no part of the small copy reaches, at the soft edge of the drawing, the nearest one decides.
    if (sum < 0.02) { one = -1; find: for (let r = 1; r < 4; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (u0 + a >= 0 && u0 + a < w && v0 + b >= 0 && v0 + b < h && label[o + b * w + a] >= 0) { one = label[o + b * w + a]; break find; } if (one < 0) continue; mine.fill(0); mine[one] = sum = 1; }
    const from = (m: Float32Array) => m[four[0]] * part[0] + m[four[1]] * part[1] + m[four[2]] * part[2] + m[four[3]] * part[3];
    for (let l = 0; l < names.length; l++) {
      const g0 = grown[l], under = g0 ? from(g0.hide) : 0; if (!mine[l] && !under) continue; const a = smooth(0.32, 0.62, mine[l] / sum), b = under ? smooth(0.2, 0.6, under) * (1 - a) : 0; if (a + b <= 0) continue; const sheet = sheets[l], to = (sheet.data ??= new Uint8ClampedArray(full * 4)), g = b / (a + b), line = g && g0!.rim ? from(g0!.rim) : 0;
      for (let c = 0; c < 3; c++) { let e = p.data[i + c]; if (g) e = e * (1 - g) + (g0!.paint[four[0] * 3 + c] * (1 - line) + (ink?.color[c] ?? 0) * line) * g; to[i + c] = e; }
      to[i + 3] = Math.min(255, a0 * (a + b)); const m = sheet.box; if (x < m[0]) m[0] = x; if (x > m[2]) m[2] = x; if (y < m[1]) m[1] = y; if (y > m[3]) m[3] = y;
    }
  } }
  names.forEach((name, l) => { const { data, box } = sheets[l]; if (data) parts.push(net(name, data, p.width, box, (x, y) => weigh(rig, l === 0 ? 'body' : limbs[l - 1] ?? l - 1 - limbs.length, x, y, (l && thick[l] / k) || 0, l && l <= limbs.length ? lower[l - 1](x, y) : 0), tall(rig))); });
  return { parts, map: { w, h, label } };
}

/** A limb that was drawn by itself: its picture, and the way from its dots to those of the body. */
export interface LooseLimb { name: Limb; pixels: Pixels; m: readonly [number, number, number, number, number, number] }
/** Puts a body that was drawn without limbs together with limbs that were drawn by themselves, as in a jointed paper puppet. Nothing has to be cut, or made up. */
export function joinParts(p: Pixels, rig: Rig, limbs: LooseLimb[]): Parts {
  const box = [p.width, p.height, -1, -1]; for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 3]) { if (x < box[0]) box[0] = x; if (x > box[2]) box[2] = x; if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y; } if (box[2] < 0) box.splice(0, 4, 0, 0, 0, 0);
  const H = tall(rig), parts = [net('body', new Uint8ClampedArray(p.data), p.width, box, (x, y) => weigh(rig, 'body', x, y, 0, 0), H)];
  for (const { name, pixels: q, m } of limbs) {
    // The picture of the limb is turned to where it hangs, as large as it was drawn.
    const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), det = m[0] * m[3] - m[1] * m[2], corners = [[0, 0], [q.width, 0], [q.width, q.height], [0, q.height]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), x0 = Math.min(...corners.map((c) => c[0])) - 2 * k, y0 = Math.min(...corners.map((c) => c[1])) - 2 * k, w = Math.ceil((Math.max(...corners.map((c) => c[0])) - x0) / k) + 3, h = Math.ceil((Math.max(...corners.map((c) => c[1])) - y0) / k) + 3, data = new Uint8ClampedArray(w * h * 4), at = (x: number, y: number, c: number) => (x < 0 || y < 0 || x >= q.width || y >= q.height ? 0 : c === 3 ? q.data[(y * q.width + x) * 4 + 3] : (q.data[(y * q.width + x) * 4 + c] * q.data[(y * q.width + x) * 4 + 3]) / 255);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const X = x0 + (u + 0.5) * k - m[4], Y = y0 + (v + 0.5) * k - m[5], sx = (X * m[3] - Y * m[2]) / det - 0.5, sy = (Y * m[0] - X * m[1]) / det - 0.5, a = Math.floor(sx), b = Math.floor(sy); if (a < -1 || b < -1 || a >= q.width || b >= q.height) continue; const f = sx - a, g = sy - b, i = (v * w + u) * 4; for (let c = 0; c < 4; c++) data[i + c] = (at(a, b, c) * (1 - f) + at(a + 1, b, c) * f) * (1 - g) + (at(a, b + 1, c) * (1 - f) + at(a + 1, b + 1, c) * f) * g; }
    const skin: Skin[] = [{ x: x0, y: y0, w, h, k: 1 / k, data }]; while (skin.at(-1)!.w > 40 && skin.length < 5) skin.push(half(skin.at(-1)!));
    const [a, b, c] = LIMB_JOINTS[name].map((j) => rig.joints[j]), l = dist(a, c) || 1, past = (o: Point, x: number, y: number) => ((x - o[0]) * (c[0] - a[0]) + (y - o[1]) * (c[1] - a[1])) / l, r = Math.max(2, l * (isArm(name) ? 0.13 : 0.16)), [up, low] = [boneOf(name, 0), boneOf(name, 1)];
    const { at: knots, ...rest } = grid({ ...skin[0], x: 0, y: 0 }, Math.max(4, H / 46) / k, (u, v) => { const x = x0 + u * k, y = y0 + v * k, bent = smooth(-r, r, past(b, x, y)), foot = isArm(name) ? 0 : smooth(-r * 0.4, r * 0.4, past(c, x, y)); return [[up, 1 - bent], [low, bent * (1 - foot)], [boneOf(name, 2), bent * foot]]; });
    parts.push({ name, skin, ...rest, at: knots.map((v, i) => (i & 1 ? y0 : x0) + v * k) });
  }
  return { parts, map: { w: 1, h: 1, label: new Int8Array(1) } };
}

/** The colour and width of the ink a drawing is outlined with, or null when it has none. */
function inkOf(s: Small): { color: number[]; wide: number } | null {
  const deep = depth(s.inside, s.w, s.h), dark = (i: number) => s.rgb[i * 3] * 0.3 + s.rgb[i * 3 + 1] * 0.59 + s.rgb[i * 3 + 2] * 0.11; let edge = 0, inked = 0; const sum = [0, 0, 0];
  for (let i = 0; i < deep.length; i++) if (deep[i] > 0.9 && deep[i] < 2.2) { edge++; const x = i % s.w, y = (i / s.w) | 0; let in2 = -1; for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) { const q = (y + b) * s.w + x + a; if (x + a >= 0 && x + a < s.w && y + b >= 0 && y + b < s.h && deep[q] > 4) in2 = q; } if (in2 >= 0 && dark(i) < dark(in2) - 25 && dark(i) < 120) { inked++; for (let c = 0; c < 3; c++) sum[c] += s.rgb[i * 3 + c]; } }
  return inked > edge * 0.22 ? { color: sum.map((v) => v / inked), wide: Math.max(1.2, Math.max(s.w, s.h) / 260) } : null;
}

/** Colours for the hidden places: they run in from all sides, and ink stays out. */
function fill(s: Small, own: Uint8Array): Float32Array {
  const deep = depth(own, s.w, s.h), levels: { w: number; h: number; c: Float32Array }[] = []; let c = new Float32Array(s.w * s.h * 4), w = s.w, h = s.h;
  for (let i = 0; i < own.length; i++) if (own[i] && deep[i] > 3) { for (let z = 0; z < 3; z++) c[i * 4 + z] = s.rgb[i * 3 + z]; c[i * 4 + 3] = 1; }
  levels.push({ w, h, c });
  while (w > 2 || h > 2) { const W = Math.max(1, (w + 1) >> 1), G = Math.max(1, (h + 1) >> 1), d = new Float32Array(W * G * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, j = ((y >> 1) * W + (x >> 1)) * 4, a = c[i + 3]; for (let z = 0; z < 3; z++) d[j + z] += c[i + z] * a; d[j + 3] += a; } for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { for (let z = 0; z < 3; z++) d[i + z] /= d[i + 3]; d[i + 3] = Math.min(1, d[i + 3]); } levels.push({ w: W, h: G, c: d }); c = d; w = W; h = G; }
  for (let l = levels.length - 2; l >= 0; l--) { const a = levels[l], b = levels[l + 1]; for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const i = (y * a.w + x) * 4, f = a.c[i + 3]; if (f >= 1) continue; const u = Math.max(0, Math.min(b.w - 1, (x - 0.5) / 2)), v = Math.max(0, Math.min(b.h - 1, (y - 0.5) / 2)), x0 = u | 0, y0 = v | 0, x1 = Math.min(b.w - 1, x0 + 1), y1 = Math.min(b.h - 1, y0 + 1), p = u - x0, q = v - y0; for (let z = 0; z < 3; z++) { const g = (b.c[(y0 * b.w + x0) * 4 + z] * (1 - p) + b.c[(y0 * b.w + x1) * 4 + z] * p) * (1 - q) + (b.c[(y1 * b.w + x0) * 4 + z] * (1 - p) + b.c[(y1 * b.w + x1) * 4 + z] * p) * q; a.c[i + z] = a.c[i + z] * f + g * (1 - f); } a.c[i + 3] = 1; } }
  const out = new Float32Array(s.w * s.h * 3), top = levels[0].c; for (let i = 0; i < s.w * s.h; i++) for (let z = 0; z < 3; z++) out[i * 3 + z] = top[i * 4 + z]; return out;
}

/** Which bones a place follows. Joints are soft: on both sides of one, a place follows both bones. */
export function weigh(rig: Rig, part: 'body' | Limb | number, x: number, y: number, thick: number, lower: number): [number, number][] {
  const J = rig.joints, trunk = dist(J.hips, J.neck), spine = (): [number, number][] => {
    const q = (a: Point, b: Point) => { const dx = b[0] - a[0], dy = b[1] - a[1]; return ((x - a[0]) * dx + (y - a[1]) * dy) / Math.hypot(dx, dy); }, up = q(J.hips, J.neck), head = q(J.neck, J.head), hl = dist(J.neck, J.head), turn = smooth(-hl * 0.16, hl * 0.2, head), chest = smooth(0, trunk * 0.75, up), held = rig.face ? inHead(rig.face, x, y) : turn; if (rig.face) return [[0, (1 - chest) * (1 - held)], [1, chest * (1 - held)], [2, held]]; return [[0, (1 - chest) * (1 - turn)], [1, chest * (1 - turn)], [2, turn]];
  };
  if (part === 'body') return spine();
  if (typeof part === 'number') { const t = rig.tails[part], [, f] = toBone(x, y, t.base, t.tip), own = smooth(0, 0.7, f); return [...spine().map(([b, v]) => [b, v * (1 - own)] as [number, number]), [BONES.length + part, own]]; }
  const [a, b, c] = LIMB_JOINTS[part].map((j) => J[j]), r = Math.max(thick, dist(a, b) * 0.12), past = (from: Point, to: Point, o: Point) => { const dx = to[0] - from[0], dy = to[1] - from[1]; return ((x - o[0]) * dx + (y - o[1]) * dy) / (Math.hypot(dx, dy) || 1); };
  // At the elbow the nearer bone leads. What a hand holds, however far it reaches, goes with the hand.
  const low = smooth(-r * 0.9, r * 0.9, lower), arm = isArm(part), root = (1 - smooth(-r * (arm ? 0.5 : 0.2), r * (arm ? 1 : 1.5), past(a, b, a))) * (1 - low), foot = arm ? 0 : smooth(-r * 0.4, r * 0.4, past(b, c, c));
  const parent = arm ? spine() : ([[0, 1]] as [number, number][]); return [...parent.map(([q, v]) => [q, v * root] as [number, number]), [boneOf(part, 0), (1 - root) * (1 - low)], [boneOf(part, 1), (1 - root) * low * (1 - foot)], ...(arm ? [] : [[boneOf(part, 2), (1 - root) * low * foot] as [number, number]])];
}

/** How far a place goes with the head, 0 to 1: all that is in it or above it does, and the neck gives. */
export function inHead(f: Face, x: number, y: number): number { const u = (x - f.at[0]) / f.size[0], v = (y - f.at[1]) / f.size[1], wide = 3 * smooth(0, 0.55, -v); return 1 - smooth(1.02 + wide, 1.38 + wide * 1.2, Math.hypot(u, v)); }

function net(name: string, data: Uint8ClampedArray, width: number, [x0, y0, x1, y1]: number[], weigh: (x: number, y: number) => [number, number][], height: number): Part {
  const w = x1 - x0 + 3, h = y1 - y0 + 3, own = new Uint8ClampedArray(w * h * 4); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * width + x) * 4, j = ((y - y0 + 1) * w + x - x0 + 1) * 4, a = data[i + 3] / 255; for (let c = 0; c < 3; c++) own[j + c] = data[i + c] * a; own[j + 3] = data[i + 3]; }
  const skin: Skin[] = [{ x: x0 - 1, y: y0 - 1, w, h, k: 1, data: own }]; while (skin.at(-1)!.w > 48 && skin.length < 5) skin.push(half(skin.at(-1)!));
  return { name, skin, ...grid(skin[0], Math.max(4, height / 46), weigh) };
}
/** A net over a picture, with a knot every `step` dots where there is something. */
function grid({ x: x0, y: y0, w, h, data: own }: Skin, step: number, weigh: (x: number, y: number) => [number, number][]): Pick<Part, 'at' | 'tri' | 'bone' | 'pull'> {
  const nx = Math.max(1, Math.ceil(w / step)), ny = Math.max(1, Math.ceil(h / step)), used = new Uint8Array(nx * ny); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (own[(y * w + x) * 4 + 3]) used[Math.min(ny - 1, Math.floor((y / h) * ny)) * nx + Math.min(nx - 1, Math.floor((x / w) * nx))] = 1;
  const id = new Int32Array((nx + 1) * (ny + 1)).fill(-1), at: number[] = [], tri: number[] = [], bone: number[] = [], pull: number[] = [];
  const knot = (u: number, v: number) => { const i = v * (nx + 1) + u; if (id[i] < 0) { id[i] = at.length / 2; const x = x0 + (u / nx) * w, y = y0 + (v / ny) * h, list = top4(weigh(x, y)); at.push(x, y); for (let q = 0; q < 4; q++) { bone.push(list[q]?.[0] ?? 0); pull.push(list[q]?.[1] ?? 0); } } return id[i]; };
  for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) if (used[v * nx + u]) { const a = knot(u, v), b = knot(u + 1, v), c = knot(u + 1, v + 1), d = knot(u, v + 1); if ((u + v) & 1) tri.push(a, b, c, a, c, d); else tri.push(a, b, d, b, c, d); }
  return { at: Float32Array.from(at), tri: Uint16Array.from(tri), bone: Int8Array.from(bone), pull: Float32Array.from(pull) };
}
/** The four bones that pull most, adding up to one. */
function top4(list: [number, number][]): [number, number][] { const some = list.filter((q) => q[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = some.reduce((a, q) => a + q[1], 0) || 1; return some.map(([b, v]) => [b, v / sum]); }

/** The number of a bone by its name, or -1. */
export const boneNamed = (name: string) => { const i = (BONES as readonly string[]).indexOf(name), t = /^tail(\d+)$/.exec(name); return i >= 0 ? i : t ? BONES.length + Number(t[1]) : -1; };
/** Fits the nets to a face, with knots close enough for its features. The pictures stay as they are. */
export function refit(cut: Parts, rig: Rig): Parts {
  const f = rig.face; if (!f) return cut; const fine = Math.max(4, Math.min(tall(rig) / 46, f.size[0] / 7));
  return { ...cut, parts: cut.parts.map((p): Part => { const tail = /^tail(\d+)$/.exec(p.name); if (p.name !== 'body' && !tail) return p; const part = tail ? Number(tail[1]) : 'body', step = tail ? Math.max(4, Math.min(tall(rig) / 46, f.size[0] / 4)) : fine; return { ...p, ...grid(p.skin[0], step, (x, y) => weigh(rig, part, x, y, 0, 0)) }; }) };
}
/** The parts with what the weight brush changed. */
export const brushed = (cut: Parts, dabs: Dab[]): Parts => (dabs.length ? { ...cut, parts: cut.parts.map((p) => brush(p, dabs)) } : cut);
function brush(p: Part, dabs: Dab[]): Part {
  const mine = dabs.filter((d) => !d.part || d.part === p.name); if (!mine.length) return p; const n = p.at.length / 2, all = Array.from({ length: n }, (_, i) => { const m = new Map<number, number>(); for (let q = i * 4; q < i * 4 + 4; q++) if (p.pull[q]) m.set(p.bone[q], (m.get(p.bone[q]) ?? 0) + p.pull[q]); return m; }); let near: Set<number>[] | null = null;
  for (const d of mine) {
    const b = boneNamed(d.bone); if (b < 0 && d.way !== 'even') continue; const how = new Float32Array(n); for (let i = 0; i < n; i++) { const x = p.at[i * 2], y = p.at[i * 2 + 1]; let far = 1e9; for (let q = 0; q < d.points.length; q++) far = Math.min(far, toBone(x, y, d.points[Math.max(0, q - 1)], d.points[q])[0]); how[i] = d.strength * (1 - smooth(d.size * 0.35, d.size, far)); }
    if (d.way === 'even') { if (!near) { near = Array.from({ length: n }, () => new Set<number>()); for (let t = 0; t < p.tri.length; t += 3) for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) if (a !== c) near[p.tri[t + a]].add(p.tri[t + c]); } for (let turn = 0; turn < 4; turn++) { const was = all.map((m) => new Map(m)); for (let i = 0; i < n; i++) { if (!how[i] || !near[i].size) continue; const m = new Map<number, number>(); for (const [k, v] of was[i]) m.set(k, v * (1 - how[i])); for (const j of near[i]) for (const [k, v] of was[j]) m.set(k, (m.get(k) ?? 0) + (v * how[i]) / near[i].size); all[i] = m; } } continue; }
    for (let i = 0; i < n; i++) { if (!how[i]) continue; const m = all[i], own = m.get(b) ?? 0, to = d.way === 'more' ? own + (1 - own) * how[i] : own * (1 - how[i]), rest = 1 - own; if (rest < 1e-4 && to < 1) { const parent = PARENT(b); m.set(parent, 1 - to); } else for (const [k, v] of m) if (k !== b) m.set(k, (v * (1 - to)) / rest); m.set(b, to); }
  }
  const bone = new Int8Array(n * 4), pull = new Float32Array(n * 4); all.forEach((m, i) => top4([...m]).forEach(([b, v], q) => { bone[i * 4 + q] = b; pull[i * 4 + q] = v; })); return { ...p, bone, pull };
}
/** What a bone hangs on: that takes over where the brush takes a bone away. */
const PARENT = (b: number) => { const name = BONES[b] as string | undefined; if (!name) return 0; if (name === 'chest' || /Thigh$/.test(name)) return 0; if (name === 'hips') return 1; if (/Fore$|Shin$|Sole$/.test(name)) return b - 1; return 1; };
export function half(s: Skin): Skin { const w = (s.w + 1) >> 1, h = (s.h + 1) >> 1, data = new Uint8ClampedArray(w * h * 4), at = (x: number, y: number, c: number) => (x < s.w && y < s.h ? s.data[(y * s.w + x) * 4 + c] : 0); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) data[(y * w + x) * 4 + c] = (at(2 * x, 2 * y, c) + at(2 * x + 1, 2 * y, c) + at(2 * x, 2 * y + 1, c) + at(2 * x + 1, 2 * y + 1, c)) / 4; return { x: s.x, y: s.y, w, h, k: s.k / 2, data }; }

import type { Pixels } from '../cutout.ts';
import { LIMB_JOINTS, LIMBS, type Face, type Point, type Rig } from './bones.ts';
import { eyeball, type Eyeball as Ball } from './eyes.ts';
import { pieces } from './mask.ts';

export interface Found { face: Face; eyes: Rig['eyes']; mouth: NonNullable<Rig['mouth']>; /** How sure, 0 to 1. */ sure: number }

/** The upper part of a drawing, small enough to search through. */
function upper(p: Pixels, most: number, share: number) {
  let l = p.width, r = 0, t = p.height, b = 0; for (let y = 0; y < p.height; y += 2) for (let x = 0; x < p.width; x += 2) if (p.data[(y * p.width + x) * 4 + 3] > 110) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  if (r <= l || b <= t) return null; const high = b - t, y1 = Math.min(b, t + Math.max(high * share, Math.min(high, (r - l) * 1.05 * (share / 0.62)))); if (share < 0.5) { let a = p.width, c = 0; for (let y = t; y < y1; y += 2) for (let x = 0; x < p.width; x += 2) if (p.data[(y * p.width + x) * 4 + 3] > 110) { if (x < a) a = x; if (x > c) c = x; } l = a; r = c; }
  const wide = r - l, k = Math.min(2.2, most / Math.max(wide, y1 - t)), w = Math.max(8, Math.round(wide * k)), h = Math.max(8, Math.round((y1 - t) * k));
  const lum = new Float32Array(w * h), chroma = new Float32Array(w * h), inside = new Uint8Array(w * h), rgb = new Float32Array(w * h * 3), n = Math.max(1, Math.round(1 / k));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let R = 0, G = 0, B = 0, A = 0, c = 0; for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const sx = Math.min(p.width - 1, Math.floor(l + (x + (u + 0.5) / n) / k)), sy = Math.min(p.height - 1, Math.floor(t + (y + (v + 0.5) / n) / k)), i = (sy * p.width + sx) * 4, a = p.data[i + 3]; R += p.data[i] * a; G += p.data[i + 1] * a; B += p.data[i + 2] * a; A += a; c++; } const i = y * w + x; if (A > 110 * c) inside[i] = 1; if (A) { R /= A; G /= A; B /= A; } rgb[i * 3] = R; rgb[i * 3 + 1] = G; rgb[i * 3 + 2] = B; lum[i] = R * 0.3 + G * 0.59 + B * 0.11; chroma[i] = Math.max(R, G, B) - Math.min(R, G, B); }
  return { w, h, k, l, t, lum, chroma, inside, rgb };
}
type Look = NonNullable<ReturnType<typeof upper>>;
interface Eye { x: number; y: number; /** Of the dark iris. */ r: number; score: number; white: number; rim: number; /** The spot of white beside it. */ spot: number }
const WAYS = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * 2 * Math.PI), Math.sin((i / 16) * 2 * Math.PI)] as const);

/** Dark discs with white beside them that ends soon: that is what sets an eye apart from a nose or a button. */
function eyesIn(s: Look): Eye[] {
  const { w, h, lum, chroma, inside } = s, size = Math.min(w, h), found: Eye[] = [], at = (x: number, y: number) => { const u = Math.round(x), v = Math.round(y); return u < 0 || v < 0 || u >= w || v >= h || !inside[v * w + u] ? -1 : v * w + u; };
  // The white of an eye is a small spot with an end. White fur goes on and on.
  const pale = new Uint8Array(w * h), far = new Int32Array(w * h), spots = new Int32Array(w * h).fill(-1); let spotted = 0; for (let i = 0; i < pale.length; i++) pale[i] = inside[i] && lum[i] > 122 && chroma[i] < 66 ? 1 : 0; for (const q of pieces(pale, w, h)) { for (const i of q) { far[i] = q.length; spots[i] = spotted; } spotted++; }
  for (let r = 2; r < size * 0.09; r *= 1.22) {
    const step = Math.max(1, Math.floor(r / 3.5));
    for (let y = Math.ceil(r); y < h - r; y += step) for (let x = Math.ceil(r); x < w - r; x += step) {
      const c = y * w + x; if (!inside[c] || lum[c] > 150) continue; let dark = 0, n = 0; for (let q = 0; q < 16; q += 2) for (const f of [0.35, 0.7]) { const i = at(x + WAYS[q][0] * r * f, y + WAYS[q][1] * r * f); if (i < 0) { n = 0; break; } dark += lum[i]; n++; } if (n < 16) continue; dark /= n; if (dark > 135) continue;
      let white = 0, whites = 0, spot = -1, ends = 0, left = 0, right = 0; for (let q = 0; q < 16; q++) {
        const [a, b] = WAYS[q], i = at(x + a * r * 1.3, y + b * r * 1.3), j = at(x + a * r * 1.6, y + b * r * 1.6); if (i < 0 || j < 0) continue; const v = Math.max(lum[i], lum[j]), z = lum[i] > lum[j] ? i : j; if (v < dark + 62 || !far[z] || far[z] > r * r * 22) continue; whites++; white += v; spot = spots[z]; if (a > 0.3) right++; if (a < -0.3) left++;
        // Going on, the white stops at a lid, a patch or fur.
        for (let f = 1.6; f < 4; f += 0.25) { const o = at(x + a * r * f, y + b * r * f); if (o < 0) { ends += 0.4; break; } if (lum[o] < v - 45 || chroma[o] > chroma[z] + 55) { ends++; break; } }
      }
      if (whites < 3 || (!left && !right)) continue; const sides = left && right ? 1 : 0.72; white /= whites; const share = Math.min(1, whites / 8), shut = ends / whites; if (shut < 0.6) continue; found.push({ x, y, r, white, spot, rim: dark, score: sides * ((white - dark) / 255) * (0.35 + 0.65 * share) * shut ** 2 * Math.min(1, 0.5 + r / (size * 0.03)) });
    }
  }
  // Of those that lie on each other, the best stays.
  found.sort((a, b) => b.score - a.score); const out: Eye[] = []; for (const e of found) { if (out.length >= 40) break; if (out.every((o) => Math.hypot(o.x - e.x, o.y - e.y) > Math.max(o.r, e.r) * 1.6)) out.push(e); } return out;
}

interface Three { a: Eye; b: Eye; nose: [number, number, number]; score: number }
/** A dark spot under the eyes, near the line between them. */
function noseUnder(s: Look, a: Eye, b: Eye, D: number, dx: number, dy: number): [number, number, number, number] {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, all: { q: [number, number, number, number]; v: number }[] = []; const get = (x: number, y: number) => { const u = Math.round(x), v = Math.round(y); return u < 0 || v < 0 || u >= s.w || v >= s.h || !s.inside[v * s.w + u] ? -1 : s.lum[v * s.w + u]; };
  const red = (x: number, y: number) => { const i = (Math.max(0, Math.min(s.h - 1, Math.round(y))) * s.w + Math.max(0, Math.min(s.w - 1, Math.round(x)))) * 3, [R, G, B] = [s.rgb[i], s.rgb[i + 1], s.rgb[i + 2]]; return R > 115 && G < R * 0.62 && B > G * 0.72; }, tongue = (x: number, y: number, r: number) => { let n = 0; for (const [a, b] of WAYS) for (const f of [0.4, 0.8, 1.2]) if (red(x + a * r * f, y + b * r * f)) n++; return n > 5; };
  for (const r of [0.09, 0.14, 0.2]) for (let v = 0.25; v <= 1.5; v += 0.06) for (let u = -0.75; u <= 0.75; u += 0.075) {
    const x = mx + dx * u * D - dy * v * D, y = my + dy * u * D + dx * v * D, R = Math.max(1.3, r * D); if (Math.hypot(x - a.x, y - a.y) < a.r * 1.15 + R * 0.6 || Math.hypot(x - b.x, y - b.y) < b.r * 1.15 + R * 0.6) continue; let dark = get(x, y), n = 1, round = 0, m = 0; if (dark < 0) continue; for (let q = 0; q < 16; q += 2) { const i = get(x + WAYS[q][0] * R * 0.6, y + WAYS[q][1] * R * 0.6), o = get(x + WAYS[q][0] * R * 1.9, y + WAYS[q][1] * R * 1.9); if (i >= 0) { dark += i; n++; } if (o >= 0) { round += o; m++; } } if (n < 7 || m < 5) continue;
    const by = (round / m - dark / n) / 160 - Math.abs(u) * 0.3 - Math.abs(v - 0.72) * 0.34 + r * 0.6 - (tongue(x, y, D * 0.16) ? 0.45 : 0); all.push({ q: [x, y, R, by], v });
  }
  // An open mouth is dark too, and larger. The nose is over it.
  let best = all.reduce((m, o) => (o.q[3] > m.q[3] ? o : m), { q: [mx - dy * D * 0.7, my + dx * D * 0.7, D * 0.1, -1] as [number, number, number, number], v: 0.7 }); const top = best; for (const o of all) if (o.v < top.v - 0.22 && o.q[3] > top.q[3] - 0.2 && o.q[3] > 0.1 && (best === top || o.q[3] > best.q[3])) best = o; return best.q;
}
/** Moves a place on a nose to the middle of what is dark there. */
function centred(s: Look, at: Point, D: number, dx: number, dy: number, wide: number): Point {
  let [x, y] = at; for (let turn = 0; turn < 3; turn++) { const all: [number, number][] = []; for (let u = -wide; u <= wide; u += 0.02) for (let v = -0.12; v <= 0.12; v += 0.03) { const i = Math.round(y + dy * u * D + dx * v * D) * s.w + Math.round(x + dx * u * D - dy * v * D); if (s.inside[i]) all.push([u, s.lum[i]]); } if (all.length < 40) return at; const l = all.map((q) => q[1]).sort((a, b) => a - b), light = l[Math.floor(l.length * 0.7)], low = l[Math.floor(l.length * 0.05)]; let m = 0, n = 1e-6; for (const [u, q] of all) { const k = Math.max(0, light - (light - low) * 0.4 - q); m += u * k; n += k; } x += dx * (m / n) * D * 0.8; y += dy * (m / n) * D * 0.8; } return [x, y];
}
/** Two eyes on one level with a nose under them. */
function facesFrom(s: Look, eyes: Eye[], least: number, most: number, patches = false): Three | null {
  let best: Three | null = null; for (let i = 0; i < eyes.length; i++) for (let j = 0; j < eyes.length; j++) {
    const a = eyes[i], b = eyes[j]; if (a.x >= b.x || a.spot === b.spot) continue; const D = Math.hypot(b.x - a.x, b.y - a.y), r = (a.r + b.r) / 2, like = Math.min(a.r, b.r) / Math.max(a.r, b.r), slope = Math.abs(b.y - a.y) / D; if (D < r * least || D > r * most || like < (patches ? 0.62 : 0.5) || slope > 0.42) continue;
    const dx = (b.x - a.x) / D, dy = (b.y - a.y) / D, inside = (u: number, v: number) => { const x = Math.round((a.x + b.x) / 2 + dx * u - dy * v), y = Math.round((a.y + b.y) / 2 + dy * u + dx * v); return x >= 0 && y >= 0 && x < s.w && y < s.h && !!s.inside[y * s.w + x]; };
    // There is a forehead over a pair of eyes, and a bridge between them.
    if (!inside(0, 0) || !inside(0, -D * 0.4) || !inside(D * 0.4, -D * 0.4) || !inside(-D * 0.4, -D * 0.4) || (patches && s.lum[Math.round((a.y + b.y) / 2) * s.w + Math.round((a.x + b.x) / 2)] < Math.max(a.rim, b.rim) + 45)) continue;
    const nose = noseUnder(s, a, b, D, dx, dy), high = 1 - ((a.y + b.y) / 2 / s.h) * 0.5, score = (Math.min(a.score, b.score) * 0.75 + Math.max(a.score, b.score) * 0.25) * (patches ? like ** 0.7 : 0.6 + 0.4 * like) * (1 - slope * (patches ? 1.1 : 0.6)) * high + Math.max(-0.2, Math.min(0.8, nose[3])) * 0.6 - Math.abs(a.rim - b.rim) / (patches ? 200 : 500);
    if (!best || score > best.score) best = { a, b, nose: [nose[0], nose[1], nose[2]], score };
  } return best;
}
/** Dark patches, as a panda has them round its eyes. */
function patchesIn(s: Look): Eye[] {
  const out: Eye[] = [], all = s.w * s.h; for (const most of [62, 80, 100]) { const dark = new Uint8Array(all); for (let i = 0; i < all; i++) dark[i] = s.inside[i] && s.lum[i] < most ? 1 : 0;
    for (const q of pieces(dark, s.w, s.h)) { if (q.length < all * 0.0008) break; if (q.length > all * 0.04) continue; let x = 0, y = 0, l = 1e9, r = 0, t = 1e9, b = 0, lum = 0; for (const i of q) { const u = i % s.w, v = (i / s.w) | 0; x += u; y += v; l = Math.min(l, u); r = Math.max(r, u); t = Math.min(t, v); b = Math.max(b, v); lum += s.lum[i]; } const box = (r - l + 1) * (b - t + 1), full = q.length / box; if (full < 0.35 || Math.max(r - l, b - t) > Math.min(r - l, b - t) * 3) continue; let clear = 0, n = 0; for (const [u, v] of [[l - 3, (t + b) / 2], [r + 3, (t + b) / 2], [(l + r) / 2, t - 3], [(l + r) / 2, b + 3]]) { const i = Math.round(v) * s.w + Math.round(u); if (u >= 0 && v >= 0 && u < s.w && v < s.h && s.inside[i]) { n++; if (s.lum[i] > most + 50) clear++; } } if (clear < 3) continue; out.push({ x: x / q.length, y: y / q.length, r: Math.sqrt(q.length / Math.PI), white: 0, spot: -1 - out.length, rim: lum / q.length, score: 0.5 * Math.sqrt(full) }); } } return out;
}

/** Looks for a face seen from the front or in three-quarter view: two eyes, the nose under them, the mouth, and how far the head goes. */
export function findFace(p: Pixels): Found | null { return seek(p, 0.62) ?? seek(p, 0.34); }
/** Searches the upper share of a figure. A small head on a large body needs a closer look. */
function seek(p: Pixels, share: number): Found | null {
  const s = upper(p, 400, share); if (!s) return null; const eyes = eyesIn(s), A = facesFrom(s, eyes, 2.4, 13), patches = patchesIn(s), B = facesFrom(s, patches, 2, 6, true), apart = (t: Three) => Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), within = (e: Eye, q: Eye) => Math.hypot(e.x - q.x, e.y - q.y) < q.r * 1.1;
  const both = A && B && within(A.a, B.a) && within(A.b, B.b), large = !!(both && (A.a.r + A.b.r) / 2 > (B.a.r + B.b.r) * 0.31), panda = B && B.score > 0.45 && (B.a.r + B.b.r) / 2 > apart(B) * 0.18 && (!both || large || A.score <= 0.75) && (!A || both || A.score < B.score + 0.16), t = panda ? B : A; if (!t || (!panda && t.score < 0.65)) return null;
  const D = apart(t), dx = (t.b.x - t.a.x) / D, dy = (t.b.y - t.a.y) / D, mx = (t.a.x + t.b.x) / 2, my = (t.a.y + t.b.y) / 2, nose: Point = centred(s, [t.nose[0], t.nose[1]], D, dx, dy, Math.min(t.a.r, t.b.r) / Math.max(t.a.r, t.b.r) > 0.8 ? 0.5 : 0.3), out = (q: Point): Point => [Math.round((q[0] / s.k + s.l) * 10) / 10, Math.round((q[1] / s.k + s.t) * 10) / 10];
  const get = (x: number, y: number) => { const u = Math.round(x), v = Math.round(y); return u < 0 || v < 0 || u >= s.w || v >= s.h || !s.inside[v * s.w + u] ? -1 : v * s.w + u; };
  const real = (q: Eye) => [q.x / s.k + s.l, q.y / s.k + s.t] as Point, balls = [t.a, t.b].map((e) => {
    // In a dark patch the eye is where the white is.
    const tries = panda ? eyes.filter((q) => within(q, e) && q.r < e.r * 0.62 && Math.hypot(q.x - nose[0], q.y - nose[1]) > t.nose[2] * 1.6).slice(0, 3) : [e]; let best: Ball | null = null, top = 0;
    for (const q of tries) for (const f of [1.4, 1.9, 2.6, 3.5]) { const size = (q.r * f) / s.k; if (size > ((panda ? e.r * 0.85 : D * 0.42) / s.k)) break; const ball = eyeball(p, real(q), size); if (!ball || Math.max(...ball.half) > ((panda ? e.r * 0.95 : D * 0.48) / s.k) || Math.hypot(ball.at[0] - real(e)[0], ball.at[1] - real(e)[1]) > ((panda ? e.r : e.r * 2.2) / s.k)) continue; const worth = ball.sure + Math.min(0.3, (ball.iris.r * s.k) / D); if (worth > top) { top = worth; best = ball; } } return best;
  }), size = (b: Ball) => Math.max(...b.half);
  // Two eyes are about as large as each other. Where one was misread, it is looked for again at the size of the other.
  for (const [i, j] of [[0, 1], [1, 0]]) { const a = balls[i], b = balls[j]; if (b && (!a || (size(a) < size(b) * 0.55 && a.sure < b.sure + 0.15))) {
    const [cx, cy] = real(i ? t.b : t.a), S = size(b); let top = 0.35; for (const f of [1, 1.35, 1.75]) for (const v of [0, -0.8, 0.8, -1.6, 1.6]) for (const u of [0, -0.8, 0.8]) { const q = eyeball(p, [cx + u * S, cy + v * S], S * f); if (!q || size(q) > S * 1.8 || size(q) < S * 0.6 || Math.hypot(q.at[0] - b.at[0], q.at[1] - b.at[1]) < (size(q) + S) * 1.1) continue; const worth = q.sure - Math.hypot(u, v) * 0.05; if (worth > top) { top = worth; balls[i] = q; } } } }
  const seen = [t.a, t.b].map((e, i) => { const b = balls[i]; return b ? { at: b.at.map((v) => Math.round(v * 10) / 10) as Point, size: Math.round(size(b) * 10) / 10 } : { at: out([e.x, e.y]), size: Math.round(((panda ? e.r * 0.42 : e.r * 1.3) / s.k) * 10) / 10 }; });
  // The mouth is the darkest line under the nose.
  const line = (x: number, y: number) => { const i = get(x, y), g = Math.max(1.5, D * 0.055), a = get(x + dy * g, y - dx * g), b = get(x - dy * g, y + dx * g); return i < 0 || a < 0 || b < 0 ? 0 : Math.max(0, Math.min(90, Math.min(s.lum[a], s.lum[b]) - s.lum[i])); };
  let nu = (nose[0] - mx) * dx + (nose[1] - my) * dy; if (Math.min(t.a.r, t.b.r) / Math.max(t.a.r, t.b.r) > 0.8 && Math.abs(nu) < D * 0.3) { const to = nu * 0.35; nose[0] += (to - nu) * dx; nose[1] += (to - nu) * dy; nu = to; }
  const nv = -(nose[0] - mx) * dy + (nose[1] - my) * dx, spot = (u: number, v: number): Point => [mx + dx * u - dy * v, my + dy * u + dx * v]; let mouth = { u: nu, v: nv + D * 0.33, s: 0, wide: D * 0.4 };
  for (let v = nv + Math.max(t.nose[2] * 1.15, D * 0.12); v < nv + D * 0.8; v += 0.7) { const cols: number[] = []; for (let u = nu - D * 0.42; u <= nu + D * 0.42; u += 1) { let m = 0; for (let e = -D * 0.05; e <= D * 0.05; e += 0.8) m = Math.max(m, line(...spot(u, v + e))); cols.push(m); } const sum = cols.reduce((a, b) => a + b, 0) / cols.length, sc = sum * (1 - Math.min(0.6, Math.abs(v - nv - D * 0.32) / D)); if (sc > mouth.s) { const on = cols.map((m, i) => (m > 14 ? i : -1)).filter((i) => i >= 0); if (on.length < 3) continue; const lo = on[Math.floor(on.length * 0.04)], hi = on[Math.floor(on.length * 0.96)]; mouth = { u: nu - D * 0.42 + (lo + hi) / 2, v, s: sc, wide: Math.max(D * 0.22, hi - lo) }; } }
  // The head: as wide as it is at the eyes and the nose, up to where it ends, and down to where cloth or the neck begins.
  const run = (v: number, u0: number, way: number) => { let l = 0; for (; l < D * 2.4; l++) { const [x, y] = spot(u0 + way * l, v); if (get(x, y) < 0) break; } return l; }, levels = [-0.25, 0, 0.25, 0.5, 0.75].map((f) => { const v = f * nv; return [run(v, 0, -1), run(v, 0, 1)]; }), middle = (n: number[]) => [...n].sort((a, b) => a - b)[2], left = middle(levels.map((l) => l[0])), right = middle(levels.map((l) => l[1]));
  let up = 0; for (; up < D * 2.6; up++) { if (get(...spot(0, -up)) < 0) break; if (up > D * 0.7 && run(-up, 0, -1) + run(-up, 0, 1) < (left + right) * 0.38) break; }
  let down = mouth.v + D * 0.2; const from = get(...spot(mouth.u, down)); if (from >= 0) for (let l = 0; l < D * 1.1; l++) { const far = [0.04, 0.08, 0.12, 0.17].every((g) => { const j = get(...spot(mouth.u, down + l + g * D)); return j < 0 || Math.hypot(s.rgb[j * 3] - s.rgb[from * 3], s.rgb[j * 3 + 1] - s.rgb[from * 3 + 1], s.rgb[j * 3 + 2] - s.rgb[from * 3 + 2]) > 62; }); if (far || l + 1 >= D * 1.1) { down += l; break; } }
  const at = spot((right - left) / 2, (down - up) / 2);
  return { face: { at: out(at), size: [Math.round((left + right) / 2 / s.k), Math.round((down + up) / 2 / s.k)], nose: out(nose) }, eyes: seen, mouth: { at: out(spot(mouth.u, mouth.v)), size: Math.round(mouth.wide / s.k) }, sure: Math.round(Math.min(1, t.score + (panda ? 0.15 : 0)) * 100) / 100 };
}

/** Joints that were seen in a face are none: a limb with two of them there is left alone, as in a close-up. */
export function settle(rig: Rig) { const f = rig.face; if (!f || rig.kind !== 'figure') return; const within = (p: Point) => Math.hypot((p[0] - f.at[0]) / f.size[0], (p[1] - f.at[1]) / f.size[1]) < 0.92; for (const l of LIMBS) if (!rig.still.includes(l) && LIMB_JOINTS[l].filter((j) => within(rig.joints[j])).length > 1) rig.still.push(l); }

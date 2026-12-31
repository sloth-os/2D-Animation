import { ex, ln } from './sure.ts';
import type { Piece } from './shape.ts';
import type { Solid } from './solve.ts';

/** Water, honey, sand, snow and jelly: many small parts that carry the stuff, and a grid on which they push each other and every solid thing (the material point method, in the form with one affine velocity for each part). */
export interface Kind {
  way: 'flow' | 'jelly' | 'sand' | 'snow'; /** Kilograms in a square metre of the picture, one metre deep. */ dens: number; /** How thick it is, in square metres a second, and below which pull it stands still, as mud does. */ thick: number; stand: number;
  /** For jelly: how fast a push runs through it, in metres a second. For sand: how steep a heap stands, in degrees. */ firm: number; steep: number; /** How it rubs on solid things. */ rub: number;
}
export const KINDS = {
  water: { way: 'flow', dens: 1000, thick: 0.0005, stand: 0, firm: 0, steep: 0, rub: 0 }, honey: { way: 'flow', dens: 1400, thick: 0.35, stand: 0, firm: 0, steep: 0, rub: 1 }, paint: { way: 'flow', dens: 1200, thick: 0.04, stand: 0, firm: 0, steep: 0, rub: 0.4 }, mud: { way: 'flow', dens: 1700, thick: 0.12, stand: 5, firm: 0, steep: 0, rub: 1 }, lava: { way: 'flow', dens: 2600, thick: 0.6, stand: 2, firm: 0, steep: 0, rub: 1 },
  jelly: { way: 'jelly', dens: 1050, thick: 0, stand: 0, firm: 9, steep: 0, rub: 0.6 }, rubber: { way: 'jelly', dens: 1100, thick: 0, stand: 0, firm: 24, steep: 0, rub: 0.9 }, sand: { way: 'sand', dens: 1600, thick: 0, stand: 0, firm: 0, steep: 35, rub: 0.7 }, grain: { way: 'sand', dens: 800, thick: 0, stand: 0, firm: 0, steep: 24, rub: 0.4 }, snow: { way: 'snow', dens: 400, thick: 0, stand: 0, firm: 0, steep: 0, rub: 0.8 },
} satisfies Record<string, Kind>;
/** Each part follows how it is squeezed itself, and is tied a little to what the grid counts: the count alone is noisy, and noise boils calm water. */
const TIE = 0.03;
export type KindName = keyof typeof KINDS;

interface Real extends Kind { K: number; bulk: number; mu: number; la: number; vol: number; mass: number; slope: number }
/** A node of the grid that lies in a solid thing, and the way out. */
interface Wet { at: number; b: Solid; p: Piece; next: number; nx: number; ny: number; deep: number }

export class Stuff {
  n = 0; readonly most: number; x: Float64Array; y: Float64Array; vx: Float64Array; vy: Float64Array; kind: Uint8Array; /** Which filling or tap it came from. */ from: Uint8Array; rho: Float64Array; /** Where a part of a jelly was at rest. */ hx: Float64Array; hy: Float64Array; f: Float64Array[]; private c: Float64Array[]; private jp: Float64Array;
  kinds: Real[] = []; readonly nx: number; readonly ny: number; private m: Float64Array; private u: Float64Array; private v: Float64Array; private wet: Wet[] = []; private still: Wet[] = []; private stillKey = -1; private near: Int32Array; /** How much of each node solid things take up, so that water lies against them and does not crowd there. */ private full: Float64Array; gx = 0; gy = 9.81; /** Walls all round, or do the parts fall out of the picture? */ closed = false; /** Longest small step. */ dt = 0.001; born = 0; readonly dx: number; readonly x0: number; readonly y0: number;
  constructor(x0: number, y0: number, w: number, h: number, dx: number, most: number) {
    this.x0 = x0 - 3 * dx; this.y0 = y0 - 3 * dx; this.dx = dx; this.nx = Math.ceil(w / dx) + 7; this.ny = Math.ceil(h / dx) + 7; this.most = most; const a = () => new Float64Array(most), g = () => new Float64Array(this.nx * this.ny); this.x = a(); this.y = a(); this.vx = a(); this.vy = a(); this.kind = new Uint8Array(most); this.from = new Uint8Array(most); this.rho = a(); this.hx = a(); this.hy = a(); this.f = [a(), a(), a(), a()]; this.c = [a(), a(), a(), a()]; this.jp = a(); this.m = g(); this.u = g(); this.v = g(); this.full = g(); this.near = new Int32Array(this.nx * this.ny).fill(-1);
  }
  /** Chooses how small a step must be so that deep water keeps its height, and how stiff each kind may be. */
  tune(names: Kind[], deep: number, fast: number): void {
    const g = Math.sqrt(this.gx * this.gx + this.gy * this.gy), c = Math.max(Math.sqrt((g * deep) / 0.1), fast * 1.8, 2, ...names.filter((k) => k.way === 'jelly').map((k) => k.firm * 1.5)); this.dt = Math.max(1 / 6000, Math.min(1 / 480, (0.4 * this.dx) / c)); const top = (0.4 * this.dx) / this.dt;
    this.c2 = Math.min(c, top) ** 2; this.kinds = names.map((k) => { const d = k.dens, c2 = Math.min(c, top) ** 2, vol = (this.dx * this.dx) / 4, thick = Math.min(k.thick, (0.06 * this.dx * this.dx) / this.dt); if (k.way === 'flow') return { ...k, thick, K: (d * c2) / 3, bulk: 0.2 * Math.sqrt(c2) * this.dx * d, mu: 0, la: 0, vol, mass: d * vol, slope: 0 }; const f = k.way === 'jelly' ? Math.min(k.firm, top / 1.5) : Math.min(c, top) * 0.8, E = d * f * f, nu = k.way === 'jelly' ? 0.4 : 0.25, a = (k.steep * Math.PI) / 180, s = a - (a * a * a) / 6 + (a ** 5) / 120; return { ...k, K: 0, bulk: 0, mu: E / (2 * (1 + nu)), la: (E * nu) / ((1 + nu) * (1 - 2 * nu)), vol, mass: d * vol, slope: Math.sqrt(2 / 3) * ((2 * s) / (3 - s)) }; });
  }
  add(x: number, y: number, vx: number, vy: number, kind: number, from: number): boolean {
    if (this.n >= this.most) return false; const i = this.n++; this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.kind[i] = kind; this.from[i] = from; this.rho[i] = 1; this.hx[i] = x; this.hy[i] = y; this.jp[i] = 1; for (let k = 0; k < 4; k++) { this.f[k][i] = k === 0 || k === 3 ? 1 : 0; this.c[k][i] = 0; } this.born++; return true;
  }
  private drop(i: number): void { const l = --this.n; if (i === l) return; for (const a of [this.x, this.y, this.vx, this.vy, this.rho, this.hx, this.hy, this.jp, ...this.f, ...this.c]) a[i] = a[l]; this.kind[i] = this.kind[l]; this.from[i] = this.from[l]; }

  private c2 = 100;
  /** How tightly a liquid lies so far below its surface when it is at rest. A pool that is filled so stands still from the start. */
  rest(deep: number): number { return ex(ln(1 + (3 * this.gy * Math.max(0, deep)) / this.c2) / 3) / 1.02; }
  /** Marks the nodes that lie in solid things. Call it when they have moved. */
  soak(all: Solid[]): void {
    const { near, full, dx } = this; for (const w of this.wet) { near[w.at] = -1; full[w.at] = 0; } this.wet = []; let key = 0; for (const b of all) if (b.on && b.im + b.ii === 0 && b.vx === 0 && b.vy === 0 && b.w === 0) key += (b.id + 1) * (b.id + 7) + b.x + b.y * 3 + b.a * 7; if (key !== this.stillKey) { this.stillKey = key; this.still = []; for (const b of all) if (b.on && !b.ghost && b.im + b.ii === 0 && b.vx === 0 && b.vy === 0 && b.w === 0) this.dip(b, this.still); }
    for (const w of this.still) this.wet.push(w); for (const b of all) if (b.on && !b.ghost && !(b.im + b.ii === 0 && b.vx === 0 && b.vy === 0 && b.w === 0)) this.dip(b, this.wet); for (let i = 0; i < this.wet.length; i++) { const w = this.wet[i]; w.next = near[w.at]; near[w.at] = i; const part = Math.min(1, 0.5 - w.deep / dx); if (part > full[w.at]) full[w.at] = part; }
  }
  private dip(b: Solid, out: Wet[]): void {
    const { dx, x0, y0, nx, ny } = this, pad = dx; for (const p of b.pieces) {
      let lx = Infinity, hx = -Infinity, ly = Infinity, hy = -Infinity; const qx: number[] = [], qy: number[] = [], ux: number[] = [], uy: number[] = []; for (let i = 0; i < p.n; i++) { const x = b.x + b.c * p.px[i] - b.s * p.py[i], y = b.y + b.s * p.px[i] + b.c * p.py[i]; qx.push(x); qy.push(y); ux.push(b.c * p.nx[i] - b.s * p.ny[i]); uy.push(b.s * p.nx[i] + b.c * p.ny[i]); lx = Math.min(lx, x); hx = Math.max(hx, x); ly = Math.min(ly, y); hy = Math.max(hy, y); }
      const i0 = Math.max(0, Math.floor((lx - p.r - pad - x0) / dx)), i1 = Math.min(nx - 1, Math.ceil((hx + p.r + pad - x0) / dx)), j0 = Math.max(0, Math.floor((ly - p.r - pad - y0) / dx)), j1 = Math.min(ny - 1, Math.ceil((hy + p.r + pad - y0) / dx));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { out_(qx, qy, ux, uy, p.n, x0 + i * dx, y0 + j * dx); const deep = O.d - p.r; if (deep < pad) out.push({ at: j * nx + i, b, p, next: -1, nx: O.x, ny: O.y, deep }); } }
  }
  step(h: number): void { const k = Math.max(1, Math.ceil(h / this.dt - 0.2)); for (let i = 0; i < k; i++) this.one(h / k); this.lift(h); }
  /** A thing only a few cells wide gets a little less lift than it should, for its skin lies between the nodes. What is missing was measured, and is given back. */
  private lift(h: number): void {
    const { wet, full, m, dx, near } = this, dens = this.kinds[0]?.way === 'flow' ? this.kinds[0].dens : 0; if (!dens || !this.n) return; const cell = dx * dx, all = new Map<Solid, [number, number]>(); for (let i = 0; i < wet.length; i++) { const w = wet[i]; if (!w.b.im || near[w.at] !== i || !(full[w.at] > 0)) continue; let q = all.get(w.b); if (!q) all.set(w.b, (q = [0, 0])); q[0] += full[w.at]; if (w.deep > -dx * 1.5) q[1] += 1; if (w.deep > -dx * 1.5 && m[w.at] > dens * cell * 0.15) q[1] += 1e4; }
    for (const [b, [cells, skin]] of all) { const rim = skin % 1e4, under = rim ? Math.floor(skin / 1e4) / rim : 0, part = Math.min(0.09, 0.42 / Math.sqrt(cells)) * under * Math.min(cells * cell * dens * b.im, 3); b.vx -= this.gx * h * part; b.vy -= this.gy * h * part; }
  }
  private one(dt: number): void {
    const { x, y, vx, vy, kind, rho, f, c, m, u, v, nx, ny, dx, kinds, jp, full } = this, inv = 1 / dx, x0 = this.x0, y0 = this.y0, n = this.n, [c0, c1, c2, c3] = c, [f0, f1, f2, f3] = f; if (!n) return; m.fill(0); u.fill(0); v.fill(0);
    const cell = dx * dx, push = 4 * inv * dt;
    for (let i = 0; i < n; i++) {
      const K = kinds[kind[i]], gx = (x[i] - x0) * inv, gy = (y[i] - y0) * inv, bi = (gx - 0.5) | 0, bj = (gy - 0.5) | 0, fx = gx - bi, fy = gy - bj, wx0 = 0.5 * (1.5 - fx) * (1.5 - fx), wx1 = 0.75 - (fx - 1) * (fx - 1), wx2 = 0.5 * (fx - 0.5) * (fx - 0.5), wy0 = 0.5 * (1.5 - fy) * (1.5 - fy), wy1 = 0.75 - (fy - 1) * (fy - 1), wy2 = 0.5 * (fy - 0.5) * (fy - 0.5); let xx = 0, xy = 0, yy = 0;
      if (K.way === 'flow') { const d = rho[i], z = d * 1.02, q = z * z * z - 1, p = (q > 0 ? K.K * q : Math.max(q, -0.35) * K.K * 0.05) - (d > 0.9 ? K.bulk * (c0[i] + c3[i]) : 0), vol = K.mass / (K.dens * Math.max(d, 0.4)); let t = K.thick * K.dens; const exx = 2 * c0[i], eyy = 2 * c3[i], exy = c1[i] + c2[i]; if (K.stand) { const s = Math.sqrt(0.5 * (exx * exx + eyy * eyy) + exy * exy); t = Math.min(t + (K.stand * K.dens) / (s + 0.05), (0.07 * cell * K.dens) / dt); } xx = vol * (t * exx - p); yy = vol * (t * eyy - p); xy = vol * t * exy; }
      else if (K.way === 'jelly') { const a = f0[i], b = f1[i], e = f2[i], g = f3[i], J = Math.max(0.1, a * g - b * e), l = K.la * ln(J) - K.mu; xx = K.vol * (K.mu * (a * a + b * b) + l); xy = K.vol * K.mu * (a * e + b * g); yy = K.vol * (K.mu * (e * e + g * g) + l); }
      else { eig(f0[i], f1[i], f3[i]); let s1, s2; if (K.way === 'sand') { const e1 = 0.5 * ln(E.a), e2 = 0.5 * ln(E.b), t = K.la * (e1 + e2); s1 = 2 * K.mu * e1 + t; s2 = 2 * K.mu * e2 + t; } else { const a = Math.sqrt(E.a), b = Math.sqrt(E.b), J = a * b, hard = Math.min(6, ex(8 * (1 - jp[i]))), t = K.la * hard * (J - 1) * J; s1 = 2 * K.mu * hard * (a - 1) * a + t; s2 = 2 * K.mu * hard * (b - 1) * b + t; } const cc = E.x * E.x, ss = E.y * E.y, cs = E.x * E.y; xx = K.vol * (s1 * cc + s2 * ss); yy = K.vol * (s1 * ss + s2 * cc); xy = K.vol * (s1 - s2) * cs; }
      const M = K.mass, PU = M * vx[i], PV = M * vy[i], QA = M * c0[i] * dx - xx * push, QB = M * c1[i] * dx - xy * push, QC = M * c2[i] * dx - xy * push, QD = M * c3[i] * dx - yy * push;
        { const k = (bj + 0) * nx + bi, ry = 0 - fy, w0 = wx0 * wy0, w1 = wx1 * wy0, w2 = wx2 * wy0, pu = PU + QB * ry, pv = PV + QD * ry, r0 = -fx, r1 = 1 - fx, r2 = 2 - fx; m[k] += w0 * M; m[k + 1] += w1 * M; m[k + 2] += w2 * M; u[k] += w0 * (pu + QA * r0); u[k + 1] += w1 * (pu + QA * r1); u[k + 2] += w2 * (pu + QA * r2); v[k] += w0 * (pv + QC * r0); v[k + 1] += w1 * (pv + QC * r1); v[k + 2] += w2 * (pv + QC * r2); }
        { const k = (bj + 1) * nx + bi, ry = 1 - fy, w0 = wx0 * wy1, w1 = wx1 * wy1, w2 = wx2 * wy1, pu = PU + QB * ry, pv = PV + QD * ry, r0 = -fx, r1 = 1 - fx, r2 = 2 - fx; m[k] += w0 * M; m[k + 1] += w1 * M; m[k + 2] += w2 * M; u[k] += w0 * (pu + QA * r0); u[k + 1] += w1 * (pu + QA * r1); u[k + 2] += w2 * (pu + QA * r2); v[k] += w0 * (pv + QC * r0); v[k + 1] += w1 * (pv + QC * r1); v[k + 2] += w2 * (pv + QC * r2); }
        { const k = (bj + 2) * nx + bi, ry = 2 - fy, w0 = wx0 * wy2, w1 = wx1 * wy2, w2 = wx2 * wy2, pu = PU + QB * ry, pv = PV + QD * ry, r0 = -fx, r1 = 1 - fx, r2 = 2 - fx; m[k] += w0 * M; m[k + 1] += w1 * M; m[k + 2] += w2 * M; u[k] += w0 * (pu + QA * r0); u[k + 1] += w1 * (pu + QA * r1); u[k + 2] += w2 * (pu + QA * r2); v[k] += w0 * (pv + QC * r0); v[k + 1] += w1 * (pv + QC * r1); v[k + 2] += w2 * (pv + QC * r2); }
    }
    const ax = this.gx * dt, ay = this.gy * dt; for (let k = 0; k < m.length; k++) if (m[k] > 0) { u[k] = u[k] / m[k] + ax; v[k] = v[k] / m[k] + ay; }
    if (this.closed) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (i <= 3 && u[k] < 0) u[k] = 0; if (i >= nx - 4 && u[k] > 0) u[k] = 0; if (j <= 3 && v[k] < 0) v[k] = 0; if (j >= ny - 4 && v[k] > 0) v[k] = 0; }
    // Solid things and the stuff at their skin come to go the same way; what one loses the other gets.
    const rub = kinds[kind[0]].rub, W = this.wet; for (let q = 0; q < 2; q++) for (let z = 0; z < W.length; z++) { const w = W[q ? W.length - 1 - z : z]; if (w.deep >= 0) continue; const k = w.at, M = m[k]; if (!(M > 0)) continue; const b = w.b, rx = x0 + (k % nx) * dx - b.x, ry = y0 + Math.floor(k / nx) * dx - b.y, vn = (u[k] - b.vx + b.w * ry) * w.nx + (v[k] - b.vy - b.w * rx) * w.ny; if (vn >= 0) continue; const rn = rx * w.ny - ry * w.nx, I = -vn / (1 / M + b.im + b.ii * rn * rn); let ix = I * w.nx, iy = I * w.ny; if (rub > 0) { const tx = -w.ny, ty = w.nx, rt = rx * ty - ry * tx, vt = (u[k] - b.vx + b.w * ry) * tx + (v[k] - b.vy - b.w * rx) * ty + b.belt, T = Math.max(-rub * I, Math.min(rub * I, -vt / (1 / M + b.im + b.ii * rt * rt))); ix += tx * T; iy += ty * T; } u[k] += ix / M; v[k] += iy / M; b.vx -= b.im * ix; b.vy -= b.im * iy; b.w -= b.ii * (rx * iy - ry * ix); }
    const right = x0 + (nx - 3) * dx, foot = y0 + (ny - 3) * dx, left = x0 + 2 * dx, head = y0 + 2 * dx, four = 4 * inv;
    for (let i = n - 1; i >= 0; i--) {
      const gx = (x[i] - x0) * inv, gy = (y[i] - y0) * inv, bi = (gx - 0.5) | 0, bj = (gy - 0.5) | 0, fx = gx - bi, fy = gy - bj, wx0 = 0.5 * (1.5 - fx) * (1.5 - fx), wx1 = 0.75 - (fx - 1) * (fx - 1), wx2 = 0.5 * (fx - 0.5) * (fx - 0.5), wy0 = 0.5 * (1.5 - fy) * (1.5 - fy), wy1 = 0.75 - (fy - 1) * (fy - 1), wy2 = 0.5 * (fy - 0.5) * (fy - 0.5); let U = 0, V = 0, A = 0, B = 0, C = 0, D = 0, d = 0, F = 0;
      { const k = (bj + 0) * nx + bi, ry = 0 - fy, w0 = wx0 * wy0, w1 = wx1 * wy0, w2 = wx2 * wy0, p0 = w0 * u[k], p1 = w1 * u[k + 1], p2 = w2 * u[k + 2], q0 = w0 * v[k], q1 = w1 * v[k + 1], q2 = w2 * v[k + 2], p = p0 + p1 + p2, q = q0 + q1 + q2; U += p; V += q; A += p1 + 2 * p2 - fx * p; B += p * ry; C += q1 + 2 * q2 - fx * q; D += q * ry; d += w0 * m[k] + w1 * m[k + 1] + w2 * m[k + 2]; F += w0 * full[k] + w1 * full[k + 1] + w2 * full[k + 2]; }
      { const k = (bj + 1) * nx + bi, ry = 1 - fy, w0 = wx0 * wy1, w1 = wx1 * wy1, w2 = wx2 * wy1, p0 = w0 * u[k], p1 = w1 * u[k + 1], p2 = w2 * u[k + 2], q0 = w0 * v[k], q1 = w1 * v[k + 1], q2 = w2 * v[k + 2], p = p0 + p1 + p2, q = q0 + q1 + q2; U += p; V += q; A += p1 + 2 * p2 - fx * p; B += p * ry; C += q1 + 2 * q2 - fx * q; D += q * ry; d += w0 * m[k] + w1 * m[k + 1] + w2 * m[k + 2]; F += w0 * full[k] + w1 * full[k + 1] + w2 * full[k + 2]; }
      { const k = (bj + 2) * nx + bi, ry = 2 - fy, w0 = wx0 * wy2, w1 = wx1 * wy2, w2 = wx2 * wy2, p0 = w0 * u[k], p1 = w1 * u[k + 1], p2 = w2 * u[k + 2], q0 = w0 * v[k], q1 = w1 * v[k + 1], q2 = w2 * v[k + 2], p = p0 + p1 + p2, q = q0 + q1 + q2; U += p; V += q; A += p1 + 2 * p2 - fx * p; B += p * ry; C += q1 + 2 * q2 - fx * q; D += q * ry; d += w0 * m[k] + w1 * m[k + 1] + w2 * m[k + 2]; F += w0 * full[k] + w1 * full[k + 1] + w2 * full[k + 2]; }
      A *= four; B *= four; C *= four; D *= four; vx[i] = U; vy[i] = V; c0[i] = A; c1[i] = B; c2[i] = C; c3[i] = D; x[i] += dt * U; y[i] += dt * V; { let w = this.near[((gy + 0.5) | 0) * nx + ((gx + 0.5) | 0)]; while (w >= 0) { const o = W[w]; this.outside(i, o.b, o.p); w = o.next; } }
      { d = d / (cell * kinds[kind[i]].dens) + F; const t = rho[i] * (1 - dt * (A + D)), far = d - t; rho[i] = d < 0.7 || far > 0.25 || far < -0.25 ? d : t + far * TIE; }
      if (this.closed) { x[i] = Math.max(left + dx * 1.05, Math.min(right - dx * 1.05, x[i])); y[i] = Math.max(head + dx * 1.05, Math.min(foot - dx * 1.05, y[i])); } else if (!(x[i] > left && x[i] < right && y[i] > head && y[i] < foot)) { if (kinds[kind[i]].way !== 'jelly') { this.drop(i); continue; } x[i] = Math.max(left + dx, Math.min(right - dx, x[i])); y[i] = Math.max(head + dx, Math.min(foot - dx, y[i])); vx[i] = vy[i] = 0; }
      const K = kinds[kind[i]]; if (K.way === 'flow') continue; const a = 1 + dt * A, b = dt * B, e = dt * C, g = 1 + dt * D;
      if (K.way === 'jelly') { const p = f0[i], q = f1[i], r = f2[i], s = f3[i]; f0[i] = a * p + b * r; f1[i] = a * q + b * s; f2[i] = e * p + g * r; f3[i] = e * q + g * s; continue; }
      const bx = f0[i], bm = f1[i], by = f3[i], p0 = a * bx + b * bm, p1 = a * bm + b * by, q0 = e * bx + g * bm, q1 = e * bm + g * by; eig(p0 * a + p1 * b, p0 * e + p1 * g, q0 * e + q1 * g); let s1 = E.a, s2 = E.b;
      if (K.way === 'sand') { const e1 = 0.5 * ln(s1) + jp[i] - 1, e2 = 0.5 * ln(s2) + jp[i] - 1, t = e1 + e2; if (t >= 0) { s1 = s2 = 1; jp[i] = 1 + t / 2; } else { jp[i] = 1; const d1 = (e1 - e2) / 2, l = Math.abs(d1) * Math.SQRT2, over = l + ((K.la + K.mu) / K.mu) * t * K.slope; if (over > 0 && l > 1e-12) { const k = 1 - over / l, d = d1 * k; s1 = ex(t + 2 * d); s2 = ex(t - 2 * d); } else { s1 = ex(2 * e1); s2 = ex(2 * e2); } } }
      else { const a1 = Math.sqrt(s1), a2 = Math.sqrt(s2), b1 = Math.max(0.975, Math.min(1.0065, a1)), b2 = Math.max(0.975, Math.min(1.0065, a2)); jp[i] = Math.max(0.6, Math.min(1.6, (jp[i] * a1 * a2) / (b1 * b2))); s1 = b1 * b1; s2 = b2 * b2; }
      const cc = E.x * E.x, ss = E.y * E.y; f0[i] = s1 * cc + s2 * ss; f3[i] = s1 * ss + s2 * cc; f1[i] = (s1 - s2) * E.x * E.y;
    }
  }
  /** Takes a part out of a solid thing that it got into. */
  private outside(i: number, b: Solid, p: Piece): void {
    if (!b.on) return; const skin = this.dx * 0.2, rx = this.x[i] - b.x, ry = this.y[i] - b.y; out_(p.px, p.py, p.nx, p.ny, p.n, b.c * rx + b.s * ry, -b.s * rx + b.c * ry); const d = O.d - p.r - skin; if (d >= 0) return;
    const nx = b.c * O.x - b.s * O.y, ny = b.s * O.x + b.c * O.y, go = Math.min(-d, this.dx * 0.5), vn = (this.vx[i] - b.vx + b.w * ry) * nx + (this.vy[i] - b.vy - b.w * rx) * ny; this.x[i] += nx * go; this.y[i] += ny * go; if (vn >= 0) return;
    const M = this.kinds[this.kind[i]].mass, rn = rx * ny - ry * nx, I = -vn / (1 / M + b.im + b.ii * rn * rn); this.vx[i] += (nx * I) / M; this.vy[i] += (ny * I) / M; b.vx -= b.im * nx * I; b.vy -= b.im * ny * I; b.w -= b.ii * rn * I;
  }
}
const E = { a: 1, b: 1, x: 1, y: 0 };
/** How much a small piece of stuff is stretched, and along which way. */
function eig(p: number, q: number, r: number): void { const h = (p + r) / 2, d = (p - r) / 2, s = Math.sqrt(d * d + q * q); E.a = Math.max(1e-6, h + s); E.b = Math.max(1e-6, h - s); if (s < 1e-14) { E.x = 1; E.y = 0; return; } let x, y; if (d > 0) { x = d + s; y = q; } else { x = q; y = s - d; } const l = Math.sqrt(x * x + y * y); if (l < 1e-300) { E.x = 1; E.y = 0; } else { E.x = x / l; E.y = y / l; } }
const O = { d: 0, x: 0, y: 0 };
/** How far a point lies from a convex piece (less than nothing: inside), and the way out. */
export function out_(px: ArrayLike<number>, py: ArrayLike<number>, nx: ArrayLike<number>, ny: ArrayLike<number>, n: number, x: number, y: number): typeof O {
  if (n === 1) { const dx = x - px[0], dy = y - py[0], d = Math.sqrt(dx * dx + dy * dy); O.d = d; O.x = d > 1e-9 ? dx / d : 0; O.y = d > 1e-9 ? dy / d : -1; return O; }
  let far = -Infinity, at = 0; for (let i = 0; i < n; i++) { const s = (x - px[i]) * nx[i] + (y - py[i]) * ny[i]; if (s > far) { far = s; at = i; } } if (far <= 0 && n > 2) { O.d = far; O.x = nx[at]; O.y = ny[at]; return O; }
  let best = Infinity; for (let i = 0; i < (n === 2 ? 1 : n); i++) { const j = (i + 1) % n, ex = px[j] - px[i], ey = py[j] - py[i], t = Math.max(0, Math.min(1, ((x - px[i]) * ex + (y - py[i]) * ey) / (ex * ex + ey * ey || 1))), dx = x - px[i] - ex * t, dy = y - py[i] - ey * t, d = dx * dx + dy * dy; if (d < best) { best = d; const l = Math.sqrt(d); O.d = l; O.x = l > 1e-9 ? dx / l : nx[i]; O.y = l > 1e-9 ? dy / l : ny[i]; } } return O;
}

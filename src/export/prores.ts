/**
 * Apple ProRes 422 HQ and 4444, after SMPTE RDD 36: the files that editors and broadcasters take. Browsers cannot write them,
 * so the studio does it itself. Every picture stands alone, which lets several workers draw a film at once.
 */
export interface Picture { data: Uint8ClampedArray; width: number; height: number }
export type Flavour = 'prores' | 'prores4444';

const SCAN = [0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 20, 13, 6, 7, 14, 21, 28, 29, 22, 15, 23, 30, 31, 32, 33, 40, 48, 41, 34, 35, 42, 49, 56, 57, 50, 43, 36, 37, 44, 51, 58, 59, 52, 45, 38, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
/** How coarsely each part of a block is written: fine shades may lose a little, nothing else does. */
const QUANT = [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 5, 4, 4, 4, 4, 4, 4, 5, 5, 4, 4, 4, 4, 4, 5, 5, 6, 4, 4, 4, 4, 5, 5, 6, 7, 4, 4, 4, 4, 5, 6, 7, 7];
// Which code comes next depends on what came before.
const DC = [0x04, 0x28, 0x28, 0x4d, 0x4d, 0x70, 0x70], RUN = [0x06, 0x06, 0x05, 0x05, 0x04, 0x29, 0x29, 0x29, 0x29, 0x28, 0x28, 0x28, 0x28, 0x28, 0x28, 0x4c], LEVEL = [0x04, 0x0a, 0x05, 0x06, 0x04, 0x28, 0x28, 0x28, 0x28, 0x4c];

class Bits {
  bytes: Uint8Array; at = 0; private hold = 0; private have = 0;
  constructor(size: number) { this.bytes = new Uint8Array(size); }
  /** At most 23 bits at a time. */
  put(n: number, v: number) {
    let hold = (this.hold << n) | v, have = this.have + n;
    while (have >= 8) { have -= 8; this.bytes[this.at++] = hold >>> have; }
    this.hold = hold & ((1 << have) - 1); this.have = have;
  }
  code(book: number, v: number) {
    const bits = (book & 3) + 1, rice = book >> 5, exp = (book >> 2) & 7, edge = bits << rice;
    if (v >= edge) { v -= edge - (1 << exp); const e = 31 - Math.clz32(v); this.put(e - exp + bits, 0); this.put(e + 1, v); }
    else { const e = v >> rice; if (e) this.put(e, 0); this.put(1, 1); if (rice) this.put(rice, v & ((1 << rice) - 1)); }
  }
  flush() { if (this.have) { this.bytes[this.at++] = this.hold << (8 - this.have); this.hold = 0; this.have = 0; } }
}

const C = Array.from({ length: 8 }, (_, k) => Math.cos((k * Math.PI) / 16));
/** Eight samples to eight waves, orthonormal, along rows or columns. */
function dct(b: Float32Array, at: number, step: number) {
  const s = 0.5, r = Math.SQRT1_2;
  const x0 = b[at], x1 = b[at + step], x2 = b[at + 2 * step], x3 = b[at + 3 * step], x4 = b[at + 4 * step], x5 = b[at + 5 * step], x6 = b[at + 6 * step], x7 = b[at + 7 * step];
  const a0 = x0 + x7, a1 = x1 + x6, a2 = x2 + x5, a3 = x3 + x4, d0 = x0 - x7, d1 = x1 - x6, d2 = x2 - x5, d3 = x3 - x4, e0 = a0 + a3, e1 = a1 + a2, e2 = a0 - a3, e3 = a1 - a2;
  b[at] = s * r * (e0 + e1); b[at + 4 * step] = s * r * (e0 - e1); b[at + 2 * step] = s * (e2 * C[2] + e3 * C[6]); b[at + 6 * step] = s * (e2 * C[6] - e3 * C[2]);
  b[at + step] = s * (d0 * C[1] + d1 * C[3] + d2 * C[5] + d3 * C[7]); b[at + 3 * step] = s * (d0 * C[3] - d1 * C[7] - d2 * C[1] - d3 * C[5]);
  b[at + 5 * step] = s * (d0 * C[5] - d1 * C[1] + d2 * C[7] + d3 * C[3]); b[at + 7 * step] = s * (d0 * C[7] - d1 * C[5] + d2 * C[3] - d3 * C[1]);
}
/** Red, green and blue as television's brightness and two colours, 10 bits, BT.709, with the edges carried on to whole blocks. */
function planes(p: Picture, half: boolean, w: number, h: number) {
  const cw = half ? w >> 1 : w, y = new Float32Array(w * h), cb = new Float32Array(cw * h), cr = new Float32Array(cw * h), rowB = new Float32Array(w + 1), rowR = new Float32Array(w + 1), d = p.data;
  for (let j = 0; j < h; j++) {
    const src = Math.min(j, p.height - 1) * p.width * 4, at = j * w;
    for (let i = 0; i < w; i++) { const q = src + Math.min(i, p.width - 1) * 4, r = d[q], g = d[q + 1], b = d[q + 2], l = 0.2126 * r + 0.7152 * g + 0.0722 * b; y[at + i] = (l * 876) / 255 - 448; rowB[i] = ((b - l) * 896) / (255 * 1.8556); rowR[i] = ((r - l) * 896) / (255 * 1.5748); }
    if (!half) { cb.set(rowB.subarray(0, w), at); cr.set(rowR.subarray(0, w), at); continue; }
    rowB[w] = rowB[w - 1]; rowR[w] = rowR[w - 1];
    for (let i = 0, k = j * cw; i < w; i += 2, k++) { const l = i ? i - 1 : 0; cb[k] = (rowB[l] + 2 * rowB[i] + rowB[i + 1]) / 4; cr[k] = (rowR[l] + 2 * rowR[i] + rowR[i + 1]) / 4; }
  }
  return { y, cb, cr, cw };
}
/** The waves of one plane of one slice, four times their size as the format has it. */
function waves(from: Float32Array, stride: number, x: number, y: number, blocks: [number, number][], mbs: number, step: number, out: Float32Array) {
  let n = 0;
  for (let m = 0; m < mbs; m++) for (const [bx, by] of blocks) {
    for (let j = 0; j < 8; j++) { const s = (y + by + j) * stride + x + m * step + bx; for (let i = 0; i < 8; i++) out[n + j * 8 + i] = from[s + i] * 4; }
    for (let j = 0; j < 8; j++) dct(out, n + j * 8, 1);
    for (let i = 0; i < 8; i++) dct(out, n + i, 8);
    n += 64;
  }
  return n;
}
const zig = (v: number) => (v < 0 ? -2 * v - 1 : 2 * v);
function write(bits: Bits, c: Float32Array, n: number, q: number) {
  const start = bits.at, dc = QUANT[0] * q;
  let before = Math.round(c[0] / dc), book = 5, sign = 0; bits.code(0xb8, zig(before));
  for (let b = 64; b < n; b += 64) { const v = Math.round(c[b] / dc), d = v - before, code = zig(sign ? -d : d); bits.code(DC[book], code); book = Math.min(code, 6); sign = d < 0 ? 1 : 0; before = v; }
  let run = 0, r = 4, l = 2;
  for (let i = 1; i < 64; i++) {
    const at = SCAN[i], k = 1 / (QUANT[at] * q), least = 0.55 * QUANT[at] * q;
    for (let b = at; b < n; b += 64) {
      const v = c[b];
      if (v >= least || v <= -least) { const a = ((v < 0 ? -v : v) * k + 0.45) | 0; bits.code(RUN[r], run); bits.code(LEVEL[l], a - 1); bits.put(1, v < 0 ? 1 : 0); r = Math.min(run, 15); l = Math.min(a, 9); run = 0; } else run++;
    }
  }
  bits.flush(); return bits.at - start;
}
/** How see-through each point is: 16 bits, and only where it changes. */
function writeAlpha(bits: Bits, p: Picture, x: number, y: number, w: number) {
  const start = bits.at, d32 = p.data, last = p.width - 1; let before = -1, held = 0xffff, run = 0;
  const say = () => { if (run) { bits.put(1, 0); bits.put(run < 16 ? 4 : 15, run); } else bits.put(1, 1); };
  for (let j = 0; j < 16; j++) {
    const row = Math.min(y + j, p.height - 1) * p.width;
    for (let i = 0; i < w; i++) {
      const a = d32[(row + (x + i > last ? last : x + i)) * 4 + 3];
      if (a === before) { run++; continue; }
      if (before >= 0) say();
      let d = (a * 257 - held) & 0xffff; if (d >= 0x10000 - 64) d -= 0x10000;
      if (d < -64 || d > 64 || !d) { bits.put(1, 1); bits.put(16, d & 0xffff); } else { bits.put(1, 0); bits.put(6, Math.abs(d) - 1); bits.put(1, d < 0 ? 1 : 0); }
      before = a; held = a * 257; run = 0;
    }
  }
  say(); bits.flush(); return bits.at - start;
}

const SQUARE: [number, number][] = [[0, 0], [8, 0], [0, 8], [8, 8]], DOWN: [number, number][] = [[0, 0], [0, 8], [8, 0], [8, 8]], PAIR: [number, number][] = [[0, 0], [0, 8]];
/** Whether two pictures are the same, dot for dot. Every picture of a master stands by itself, so the same picture is encoded once. */
export function same(a: Uint32Array, b: Uint32Array): boolean { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

/** One picture as one ProRes frame. `clear` keeps what is see-through (4444 only). */
export function encodeProres(picture: Picture, flavour: Flavour, clear = false): Uint8Array<ArrayBuffer> {
  // A plain object: a browser's own picture answers slowly when it is asked for its width a million times.
  const p: Picture = { data: picture.data, width: picture.width, height: picture.height };
  const half = flavour === 'prores', mw = Math.ceil(p.width / 16), mh = Math.ceil(p.height / 16), w = mw * 16, h = mh * 16, { y, cb, cr, cw } = planes(p, half, w, h), alpha = clear && !half;
  // At most this many bits for a piece of 16 by 16 points: about what Apple's own encoder spends.
  const most = half ? 1100 : 1650, bits = new Bits(Math.max(65536, w * h * (half ? 4 : 8) + 4096)), head = 148, sizes: number[] = [], C1 = new Float32Array(8 * 256), C2 = new Float32Array(8 * 256), C3 = new Float32Array(8 * 256);
  const widths: number[] = []; for (let left = mw; left > 0;) { let n = 8; while (n > left) n >>= 1; widths.push(n); left -= n; }
  const slices = widths.length * mh, body = 8 + head + 8 + slices * 2; bits.at = body;
  let guess = 1;
  for (let j = 0; j < mh; j++) { let x = 0; for (const n of widths) {
    const n1 = waves(y, w, x * 16, j * 16, SQUARE, n, 16, C1), n2 = waves(cb, cw, x * (half ? 8 : 16), j * 16, half ? PAIR : DOWN, n, half ? 8 : 16, C2), n3 = waves(cr, cw, x * (half ? 8 : 16), j * 16, half ? PAIR : DOWN, n, half ? 8 : 16, C3);
    const start = bits.at, top = alpha ? 8 : 6;
    for (let q = Math.max(1, guess - 1), tries = 0; ; tries++) {
      bits.at = start + top; const a = write(bits, C1, n1, q), b = write(bits, C2, n2, q), c = write(bits, C3, n3, q), used = ((a + b + c) * 8) / n;
      if (used > most && q < 60 && tries < 12) { q = Math.max(q + 1, Math.round(q * Math.min(3, used / most))); continue; }
      guess = q; const s = bits.bytes; s[start] = top << 3; s[start + 1] = q; s[start + 2] = a >> 8; s[start + 3] = a; s[start + 4] = b >> 8; s[start + 5] = b; if (alpha) { s[start + 6] = c >> 8; s[start + 7] = c; writeAlpha(bits, p, x * 16, j * 16, n * 16); } break;
    }
    sizes.push(bits.at - start); x += n;
  } }
  const out = bits.bytes.slice(0, bits.at), v = new DataView(out.buffer), text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  v.setUint32(0, out.length); text(4, 'icpf'); v.setUint16(8, head); v.setUint16(10, half ? 0 : 1); text(12, 'apl0'); v.setUint16(16, p.width); v.setUint16(18, p.height); out[20] = (half ? 2 : 3) << 6;
  out[22] = 1; out[23] = 1; out[24] = 1; out[25] = alpha ? 2 : 0; out[27] = 3; for (let i = 0; i < 64; i++) out[28 + i] = out[92 + i] = QUANT[i];
  const at = 8 + head; out[at] = 0x40; v.setUint32(at + 1, out.length - at); v.setUint16(at + 5, slices); out[at + 7] = 3 << 4; sizes.forEach((s, i) => v.setUint16(at + 8 + i * 2, s));
  return out;
}

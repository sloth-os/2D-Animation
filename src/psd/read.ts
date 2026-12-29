import { unzlibSync } from 'fflate';

export interface Dots { width: number; height: number; data: Uint8ClampedArray }
/** A layer or a group of a Photoshop file, from bottom to top. */
export interface PsdNode { name: string; visible: boolean; opacity: number; blend: string; x: number; y: number; dots: Dots | null; clip: boolean; children?: PsdNode[]; /** What of it cannot be shown here, in words. */ odd: string[] }
export interface Psd { width: number; height: number; nodes: PsdNode[]; odd: string[] }

const ADJUST = /^(levl|curv|hue2|hue |brit|CgEd|blnc|blwh|phfl|mixr|clrL|nvrt|post|thrs|grdm|selc|vibA|expA)$/, LONG = /^(LMsk|Lr16|Lr32|Layr|Mt16|Mt32|Mtrn|Alph|FMsk|lnk2|FEid|FXid|PxSD)$/;
const MODES: Record<string, string> = { 'norm': 'normal', 'pass': 'normal', 'diss': 'normal', 'mul ': 'multiply', 'scrn': 'screen', 'over': 'overlay', 'lddg': 'lighter', 'dark': 'multiply', 'idiv': 'multiply', 'lbrn': 'multiply', 'dkCl': 'multiply', 'lite': 'screen', 'div ': 'screen', 'lgCl': 'screen', 'sLit': 'overlay', 'hLit': 'overlay', 'vLit': 'overlay', 'lLit': 'overlay', 'pLit': 'overlay', 'hMix': 'overlay' };
const SAME = new Set(['norm', 'pass', 'mul ', 'scrn', 'over', 'lddg']);

class Reader {
  at = 0; d: DataView; b: Uint8Array;
  constructor(b: Uint8Array) { this.b = b; this.d = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  need(n: number) { if (n < 0 || this.at + n > this.b.length) throw new Error('This Photoshop file ends too early. It may not have been copied completely.'); }
  u8() { this.need(1); return this.d.getUint8(this.at++); } u16() { this.need(2); const v = this.d.getUint16(this.at); this.at += 2; return v; } i16() { this.need(2); const v = this.d.getInt16(this.at); this.at += 2; return v; } u32() { this.need(4); const v = this.d.getUint32(this.at); this.at += 4; return v; } i32() { this.need(4); const v = this.d.getInt32(this.at); this.at += 4; return v; }
  skip() { const n = this.u32(); this.at += n; }
  long(big: boolean) { return big ? this.u32() * 4294967296 + this.u32() : this.u32(); }
  text(n: number) { this.need(n); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.b[this.at + i]); this.at += n; return s; }
  take(n: number) { this.need(n); const v = this.b.subarray(this.at, this.at + n); this.at += n; return v; }
}
function unpackLine(src: Uint8Array, out: Uint8Array, at: number, width: number) { let i = 0, o = 0; while (i < src.length && o < width) { const n = src[i++]; if (n < 128) { const k = Math.min(n + 1, width - o, src.length - i); out.set(src.subarray(i, i + k), at + o); i += n + 1; o += k; } else if (n > 128) { const k = Math.min(257 - n, width - o); out.fill(src[i++], at + o, at + o + k); o += k; } } }
/** One channel as a byte for every dot, whatever way it was packed. */
function plane(v: Reader, end: number, w: number, h: number, depth: number, big: boolean): Uint8Array {
  const n = w * h, wide = depth / 8, how = v.u16(); let raw = new Uint8Array(n * wide); if (!n) return raw;
  if (how === 0) raw.set(v.take(Math.min(end - v.at, raw.length))); else if (how === 1) { const sizes = Array.from({ length: h }, () => (big ? v.u32() : v.u16())); sizes.forEach((s, y) => unpackLine(v.take(s), raw, y * w * wide, w * wide)); }
  else if (how === 2 || how === 3) { raw = Uint8Array.from(unzlibSync(v.take(end - v.at)).subarray(0, raw.length)); if (how === 3) for (let y = 0; y < h; y++) { const o = y * w * wide; if (depth === 8) for (let x = 1; x < w; x++) raw[o + x] += raw[o + x - 1]; else for (let x = 1; x < w; x++) { const s = ((raw[o + x * 2] << 8) | raw[o + x * 2 + 1]) + ((raw[o + x * 2 - 2] << 8) | raw[o + x * 2 - 1]); raw[o + x * 2] = s >> 8; raw[o + x * 2 + 1] = s; } } }
  else throw new Error('A layer of this Photoshop file is packed in a way that is not known here.');
  if (depth === 8) return raw; const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = Math.round(((raw[i * 2] << 8) | raw[i * 2 + 1]) / 257); return out;
}
/** From the file's own colours to red, green and blue. */
function colours(mode: number, w: number, h: number, get: (c: number) => Uint8Array | undefined, alpha: Uint8Array | undefined): Dots {
  const n = w * h, data = new Uint8ClampedArray(n * 4), a = get(0), b = get(1), c = get(2), k = mode === 4 ? get(3) : undefined;
  for (let i = 0, o = 0; i < n; i++, o += 4) { if (mode === 4) { const u = (k?.[i] ?? 255) / 255; data[o] = (a?.[i] ?? 255) * u; data[o + 1] = (b?.[i] ?? 255) * u; data[o + 2] = (c?.[i] ?? 255) * u; } else { data[o] = a?.[i] ?? 0; data[o + 1] = mode === 1 ? data[o] : b?.[i] ?? 0; data[o + 2] = mode === 1 ? data[o] : c?.[i] ?? 0; } data[o + 3] = alpha ? alpha[i] : 255; } return { width: w, height: h, data };
}
interface Rec { node: PsdNode; section: number; box: [number, number, number, number]; chans: [number, number][]; mask: { box: [number, number, number, number]; fill: number; off: boolean } | null; masked: { box: [number, number, number, number]; fill: number; plane: Uint8Array } | null }

/** Hide what a layer's mask hides. Outside its box a mask has one value. */
function cover(d: Dots, x: number, y: number, m: NonNullable<Rec['masked']>) { const [t, l, b, r] = m.box; for (let j = 0; j < d.height; j++) for (let i = 0, o = j * d.width * 4 + 3; i < d.width; i++, o += 4) { const mx = i + x, my = j + y, v = mx >= l && mx < r && my >= t && my < b ? m.plane[(my - t) * (r - l) + mx - l] : m.fill; if (v < 255) d.data[o] = (d.data[o] * v) / 255; } }

/** Read the layers of a Photoshop file: .psd and .psb, 8 or 16 bits, RGB, grey or CMYK. */
export function readPsd(bytes: Uint8Array): Psd {
  const v = new Reader(bytes); if (bytes.length < 26 || v.text(4) !== '8BPS') throw new Error('This is not a Photoshop file.'); const version = v.u16(), big = version === 2; if (version !== 1 && version !== 2) throw new Error('This kind of Photoshop file is not known here.'); v.at += 6;
  const channels = v.u16(), height = v.u32(), width = v.u32(), depth = v.u16(), mode = v.u16(), odd: string[] = []; if (!width || !height || width > 300000 || height > 300000) throw new Error('This Photoshop file has no size.');
  if (depth !== 8 && depth !== 16) throw new Error(`This file has ${depth} bits a colour. Save it with 8 or 16: Image, Mode, 8 Bits/Channel.`); if (![1, 3, 4].includes(mode)) throw new Error('Save this file in RGB colours first: Image, Mode, RGB Color.'); if (mode === 4) odd.push('The file is in printing colours (CMYK); they are turned into screen colours roughly');
  v.skip(); v.skip(); const all = v.long(big), after = v.at + all, recs: Rec[] = [], spare = { count: Math.min(4e8, bytes.length * 400 + 1e8) };
  const layers = () => {
    const count = Math.abs(v.i16()); for (let i = 0; i < count; i++) {
      const box: Rec['box'] = [v.i32(), v.i32(), v.i32(), v.i32()], n = v.u16(), chans = Array.from({ length: n }, () => [v.i16(), v.long(big)] as [number, number]); if (v.text(4) !== '8BIM') throw new Error('A layer of this Photoshop file cannot be read.'); const key = v.text(4), opacity = v.u8() / 255, clip = v.u8() === 1, flags = v.u8(); v.u8(); const end = v.u32() + v.at; let mask: Rec['mask'] = null;
      const ml = v.u32(), me = v.at + ml; if (ml >= 18) { const mb: Rec['box'] = [v.i32(), v.i32(), v.i32(), v.i32()], fill = v.u8(), f = v.u8(); mask = { box: mb, fill, off: !!(f & 2) }; } v.at = me; v.skip(); const pl = v.u8(); let name = v.text(pl); v.at += (4 - ((pl + 1) % 4)) % 4; const node: PsdNode = { name, visible: !(flags & 2), opacity, blend: MODES[key] ?? 'normal', x: box[1], y: box[0], dots: null, clip, odd: [] }; let section = 0; if (!SAME.has(key)) node.odd.push('mixes with what is below in a way that is only near here');
      while (v.at + 12 <= end) {
        const sig = v.text(4); if (sig !== '8BIM' && sig !== '8B64') { v.at -= 3; continue; } const k = v.text(4), len = v.long(big && LONG.test(k)), at = v.at; if (at + len > end) break;
        if (k === 'luni') { const m = v.u32(); name = ''; for (let j = 0; j < m && v.at + 2 <= at + len; j++) name += String.fromCharCode(v.u16()); node.name = name.replace(/\0+$/, ''); } else if (k === 'lsct' || k === 'lsdk') { section = v.u32(); if (len >= 12) { v.at += 4; const m = v.text(4); node.blend = MODES[m] ?? 'normal'; } } else if (k === 'iOpa') node.opacity *= v.u8() / 255; else if (k === 'lfx2' || k === 'lrFX' || k === 'lmfx') node.odd.push('has effects such as shadows or outlines, which are not in its picture'); else if (ADJUST.test(k)) node.odd.push('changes the colours below it, which is left out'); else if (k === 'vmsk' || k === 'vsms') node.odd.push('vector'); v.at = at + len;
      }
      v.at = end; recs.push({ node, section, box, chans, mask, masked: null });
    }
    for (const r of recs) {
      const w = r.box[3] - r.box[1], h = r.box[2] - r.box[0], got = new Map<number, Uint8Array>(); if (w < 0 || h < 0 || w > 300000 || h > 300000) throw new Error('A layer of this Photoshop file has an impossible size.'); if ((spare.count -= w * h) < 0) throw new Error('This file holds more dots than fit into memory. Merge some layers, or make it smaller.');
      for (const [id, len] of r.chans) { const end = v.at + len; if (len < 2) { v.at = end; continue; } const mb = r.mask?.box; if (id === -2 && mb) { const mw = mb[3] - mb[1], mh = mb[2] - mb[0]; if (!r.mask!.off && mw >= 0 && mh >= 0 && mw * mh < 4e8) r.masked = { box: mb, fill: r.mask!.fill, plane: plane(v, end, mw, mh, depth, big) }; } else if (id >= -1 && id < (mode === 1 ? 1 : mode)) got.set(id, plane(v, end, w, h, depth, big)); v.at = end; }
      if (r.section || !w || !h) continue; r.node.dots = colours(mode, w, h, (c) => got.get(c), got.get(-1)); if (r.masked) cover(r.node.dots, r.box[1], r.box[0], r.masked);
    }
  };
  if (all > 0) {
    const n = v.long(big); if (n > 0) { const end = v.at + n; layers(); v.at = end; } if (v.at + 4 <= after) v.skip();
    // Files of 16 bits keep their layers further back.
    while (!recs.length && v.at + 12 <= after) { const sig = v.text(4); if (sig !== '8BIM' && sig !== '8B64') { v.at -= 3; continue; } const k = v.text(4), len = v.long(big && LONG.test(k)), at = v.at; if ((k === 'Lr16' || k === 'Layr') && len > 2) layers(); v.at = at + len; }
  }
  v.at = after;
  if (!recs.length) { const how = v.u16(), wide = depth / 8, planes: Uint8Array[] = []; if (how === 1) { const sizes = Array.from({ length: height * channels }, () => (big ? v.u32() : v.u16())); for (let c = 0; c < channels; c++) { const raw = new Uint8Array(width * height * wide); for (let y = 0; y < height; y++) unpackLine(v.take(sizes[c * height + y]), raw, y * width * wide, width * wide); planes.push(wide === 1 ? raw : raw.filter((_, i) => !(i & 1))); } } else if (how === 0) for (let c = 0; c < channels; c++) { const raw = v.take(width * height * wide); planes.push(wide === 1 ? raw : raw.filter((_, i) => !(i & 1))); } else throw new Error('This Photoshop file is packed in a way that is not known here.'); odd.push('The file has no layers'); return { width, height, nodes: [{ name: 'Picture', visible: true, opacity: 1, blend: 'normal', x: 0, y: 0, dots: colours(mode, width, height, (c) => planes[c], undefined), clip: false, odd: [] }], odd }; }
  // Groups are told by a mark below their first layer and one above their last.
  const stack: PsdNode[][] = [[]]; for (const r of recs) { if (r.section === 3) stack.push([]); else if (r.section === 1 || r.section === 2) { const children = stack.length > 1 ? stack.pop()! : []; if (r.masked) for (const n of leaves(children)) if (n.dots) cover(n.dots, n.x, n.y, r.masked); r.node.children = children; stack.at(-1)!.push(r.node); } else stack.at(-1)!.push(r.node); }
  while (stack.length > 1) { const rest = stack.pop()!; stack.at(-1)!.push(...rest); }
  for (const n of leaves(stack[0])) { const vector = n.odd.includes('vector'); n.odd = n.odd.filter((x) => x !== 'vector'); if (!n.dots && vector) n.odd.push('is a shape without a picture; turn it into pixels first (Rasterize Layer)'); }
  return { width, height, nodes: stack[0], odd };
}
export const leaves = (nodes: PsdNode[]): PsdNode[] => nodes.flatMap((n) => (n.children ? leaves(n.children) : [n]));

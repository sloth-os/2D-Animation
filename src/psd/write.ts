import type { Dots } from './read.ts';

/** A sheet of a layered picture. Groups hold others, from bottom to top. */
export interface Sheet { name: string; visible?: boolean; opacity?: number; blend?: string; x?: number; y?: number; dots?: Dots; children?: Sheet[] }
export const BLEND_KEYS: Record<string, string> = { normal: 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', lighter: 'lddg' };

/** Bytes that grow. Numbers go in with the largest part first, as Photoshop writes them. */
class Bytes {
  b = new Uint8Array(1 << 16); n = 0;
  private room(k: number) { if (this.n + k <= this.b.length) return; const c = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); c.set(this.b.subarray(0, this.n)); this.b = c; }
  u8(v: number) { this.room(1); this.b[this.n++] = v; return this; }
  u16(v: number) { this.room(2); this.b[this.n++] = v >> 8; this.b[this.n++] = v; return this; }
  u32(v: number) { return this.u16(v >>> 16).u16(v & 65535); }
  text(s: string) { for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i)); return this; }
  put(a: Uint8Array) { this.room(a.length); this.b.set(a, this.n); this.n += a.length; return this; }
  /** A part with its length in front. */
  part(fn: (b: Bytes) => void, even = 1) { const at = this.n; this.u32(0); fn(this); while ((this.n - at - 4) % even) this.u8(0); const len = this.n - at - 4; this.b[at] = len >>> 24; this.b[at + 1] = len >>> 16; this.b[at + 2] = len >>> 8; this.b[at + 3] = len; return this; }
  done() { return this.b.slice(0, this.n); }
}
/** Runs of the same byte are told once: PackBits, line by line. */
export function packLine(line: Uint8Array): Uint8Array {
  const out = new Uint8Array(line.length + Math.ceil(line.length / 128) + 1), n = line.length; let o = 0, i = 0;
  while (i < n) {
    let run = 1; while (i + run < n && run < 128 && line[i + run] === line[i]) run++;
    if (run > 2) { out[o++] = 257 - run; out[o++] = line[i]; i += run; continue; }
    const from = i; while (i < n && i - from < 128 && !(i + 2 < n && line[i] === line[i + 1] && line[i] === line[i + 2])) i++; out[o++] = i - from - 1; out.set(line.subarray(from, i), o); o += i - from;
  }
  return out.slice(0, o);
}
function channel(d: Dots, c: number): { sizes: number[]; lines: Uint8Array[] } { const lines: Uint8Array[] = [], row = new Uint8Array(d.width), data = d.data; for (let y = 0; y < d.height; y++) { for (let x = 0, i = y * d.width * 4 + c; x < d.width; x++, i += 4) row[x] = data[i]; lines.push(packLine(row)); } return { sizes: lines.map((l) => l.length), lines }; }
/** Only the part of a sheet that holds something, so that the file stays small and layers can be picked by a click. */
export function trimmed(d: Dots): { x: number; y: number; dots: Dots } | null {
  const { data, width: w, height: h } = d; let x0 = w, x1 = -1, y0 = h, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4 + 3; x < w; x++, i += 4) if (data[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } if (x1 < 0) return null;
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = new Uint8ClampedArray(cw * ch * 4); for (let y = 0; y < ch; y++) out.set(data.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x0 + cw) * 4), y * cw * 4); return { x: x0, y: y0, dots: { width: cw, height: ch, data: out } };
}
/** A layered picture as Photoshop, Affinity, Procreate, After Effects and others open it. `whole` is all of it together, for programs that do not read layers. */
export function writePsd(doc: { width: number; height: number; sheets: Sheet[]; whole: Dots }): Uint8Array {
  if (doc.width > 30000 || doc.height > 30000) throw new Error('A Photoshop file holds at most 30,000 dots each way.'); if (doc.whole.width !== doc.width || doc.whole.height !== doc.height) throw new Error('The whole picture has another size than the file.');
  interface Rec { name: string; visible: boolean; opacity: number; blend: string; x: number; y: number; dots: Dots | null; section?: number }
  const recs: Rec[] = [], walk = (s: Sheet) => {
    const base = { visible: s.visible !== false, opacity: Math.round(255 * Math.min(1, Math.max(0, s.opacity ?? 1))) }; if (!s.children) { recs.push({ ...base, name: s.name, blend: BLEND_KEYS[s.blend ?? 'normal'] ?? 'norm', x: s.x ?? 0, y: s.y ?? 0, dots: s.dots ?? null }); return; }
    recs.push({ name: '</Layer group>', visible: true, opacity: 255, blend: 'norm', x: 0, y: 0, dots: null, section: 3 }); s.children.forEach(walk); recs.push({ ...base, name: s.name, blend: 'pass', x: 0, y: 0, dots: null, section: 1 });
  }; doc.sheets.forEach(walk);
  const b = new Bytes(); b.text('8BPS').u16(1).put(new Uint8Array(6)).u16(3).u32(doc.height).u32(doc.width).u16(8).u16(3).u32(0);
  b.part((r) => { r.text('8BIM').u16(1005).u16(0).part((x) => x.u16(72).u16(0).u16(1).u16(1).u16(72).u16(0).u16(1).u16(1)); });
  b.part((m) => {
    m.part((l) => {
      l.u16(recs.length); const chans = recs.map((r) => (r.dots ? [3, 0, 1, 2].map((c) => ({ id: c === 3 ? 0xffff : c, ...channel(r.dots!, c) })) : [0xffff, 0, 1, 2].map((id) => ({ id, sizes: [] as number[], lines: [] as Uint8Array[] }))));
      recs.forEach((r, i) => {
        l.u32(r.y).u32(r.x).u32(r.y + (r.dots?.height ?? 0)).u32(r.x + (r.dots?.width ?? 0)).u16(4); for (const c of chans[i]) l.u16(c.id).u32(2 + c.sizes.length * 2 + c.sizes.reduce((a, n) => a + n, 0));
        l.text('8BIM').text(r.section === 1 ? 'pass' : r.blend).u8(r.opacity).u8(0).u8((r.visible ? 0 : 2) | (r.section ? 24 : 8)).u8(0);
        l.part((x) => {
          x.u32(0).u32(0); const plain = [...r.name.normalize('NFD')].map((c) => (c >= ' ' && c <= '~' ? c : /\p{M}/u.test(c) ? '' : '_')).join('').slice(0, 250) || 'Layer'; x.u8(plain.length).text(plain); for (let k = 1 + plain.length; k % 4; k++) x.u8(0);
          x.text('8BIM').text('luni').part((u) => { u.u32(r.name.length); for (let k = 0; k < r.name.length; k++) u.u16(r.name.charCodeAt(k)); }, 4); x.text('8BIM').text('lyid').part((u) => u.u32(i + 1)); if (r.section) x.text('8BIM').text('lsct').part((u) => { u.u32(r.section!); if (r.section === 1) u.text('8BIM').text('pass'); });
        });
      });
      for (const c of chans.flat()) { l.u16(1); for (const n of c.sizes) l.u16(n); for (const x of c.lines) l.put(x); }
    }, 2); m.u32(0);
  });
  const all = [0, 1, 2].map((c) => channel(doc.whole, c)); b.u16(1); for (const c of all) for (const n of c.sizes) b.u16(n); for (const c of all) for (const x of c.lines) b.put(x); return b.done();
}

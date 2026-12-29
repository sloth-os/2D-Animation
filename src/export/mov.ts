import type { Pcm } from '../engine/types.ts';

/** Where a file is written: only onwards, and once back to the start, to say how long it became. */
export interface Sink { append(bytes: Uint8Array): Promise<void> | void; patch(at: number, bytes: Uint8Array): Promise<void> | void }
/** Keeps a file as pieces, so that a large one does not need one large stretch of memory. */
export class Pieces implements Sink {
  parts: Uint8Array[] = []; private first = 0;
  append(b: Uint8Array) { this.parts.push(b); this.first ||= b.length; }
  patch(at: number, b: Uint8Array) { this.parts[0].set(b, at); }
  blob(type: string) { return new Blob(this.parts as Uint8Array<ArrayBuffer>[], { type }); }
}
const u = (n: number, v: number) => { const b = new Uint8Array(n); for (let i = n - 1; i >= 0; i--) { b[i] = v % 256; v = Math.floor(v / 256); } return b; };
const tag = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0)), join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const atom = (name: string, ...parts: Uint8Array[]) => { const body = join(parts); return join([u(4, body.length + 8), tag(name), body]); };
const full = (name: string, flags: number, ...parts: Uint8Array[]) => atom(name, u(4, flags), ...parts), zeros = (n: number) => new Uint8Array(n), pascal = (s: string, size?: number) => { const b = new Uint8Array(size ?? s.length + 1), t = s.replace(/[^\x20-\x7e]/g, '?').slice(0, b.length - 1); b[0] = t.length; b.set(tag(t), 1); return b; };
const MATRIX = join([u(4, 0x10000), zeros(12), u(4, 0x10000), zeros(12), u(4, 0x40000000)]);

export interface MovOptions { width: number; height: number; /** Pictures a second, as a fraction. */ num: number; den: number; fourcc: 'apch' | 'ap4h'; clear: boolean; tracks: { name: string; pcm: Pcm }[]; /** The number of the first picture on the clock. */ start: number; drop: boolean; frames: number }

/** A QuickTime film: pictures, uncompressed 24-bit sound, and the clock that editing programs line films up by. */
export class Mov {
  private at = 0; private sizes: number[] = []; private places: number[] = []; private chunks: number[][] = []; private heard = 0; private o: MovOptions; private sink: Sink; private head = 0; private clock = 0; private every: number;
  private constructor(sink: Sink, o: MovOptions) { this.sink = sink; this.o = o; this.chunks = o.tracks.map(() => []); this.every = Math.max(1, Math.round(o.num / o.den / 2)); }
  static async open(sink: Sink, o: MovOptions) {
    const m = new Mov(sink, o), top = join([atom('ftyp', tag('qt  '), u(4, 0x20050300), tag('qt  ')), u(4, 1), tag('mdat'), zeros(8)]); m.head = top.length - 16;
    await m.add(top); m.clock = m.at; await m.add(u(4, o.start)); return m;
  }
  private async add(b: Uint8Array) { await this.sink.append(b); this.at += b.length; }
  /** Sound is laid half a second at a time between the pictures, so that a player never has to jump. */
  private async sound(until: number) {
    const from = this.heard, to = until; if (to <= from) return; this.heard = to;
    for (const [k, t] of this.o.tracks.entries()) {
      const a = this.sample(t.pcm, from), b = this.sample(t.pcm, to), n = b - a, out = new Uint8Array(n * 6); if (!n) continue;
      const l = t.pcm.channels[0], r = t.pcm.channels[1] ?? l; for (let i = 0, q = 0; i < n; i++) for (const c of [l, r]) { const v = Math.round(Math.max(-1, Math.min(1, c[a + i] ?? 0)) * 8388607); out[q++] = v >> 16; out[q++] = v >> 8; out[q++] = v; }
      this.chunks[k].push(this.at, n); await this.add(out);
    }
  }
  private sample(p: Pcm, frame: number) { return Math.round((frame * this.o.den * p.sampleRate) / this.o.num); }
  async picture(bytes: Uint8Array) {
    const n = this.sizes.length; if (n % this.every === 0) await this.sound(Math.min(this.o.frames, n + this.every));
    this.places.push(this.at); this.sizes.push(bytes.length); await this.add(bytes);
  }
  async close() {
    const { o } = this, n = this.sizes.length, scale = o.num, length = n * o.den, end = this.at;
    const track = (id: number, sound: boolean, name: string, media: Uint8Array[], extra: Uint8Array[] = [], size = true) => atom('trak', full('tkhd', 0xf, zeros(8), u(4, id), zeros(4), u(4, length), zeros(8), zeros(4), u(2, sound ? 0x100 : 0), zeros(2), MATRIX, u(4, size ? o.width * 65536 : 0), u(4, size ? o.height * 65536 : 0)), atom('edts', full('elst', 0, u(4, 1), u(4, length), u(4, 0), u(4, 0x10000))), ...extra, atom('mdia', ...media), atom('udta', atom('name', tag(name.replace(/[^\x20-\x7e]/g, '?')))));
    const media = (s: number, d: number) => full('mdhd', 0, zeros(8), u(4, s), u(4, d), u(2, 0x7fff), zeros(2)), handler = (a: string, b: string, name: string) => full('hdlr', 0, tag(a), tag(b), zeros(12), pascal(name)), data = [handler('dhlr', 'url ', 'DataHandler'), atom('dinf', full('dref', 0, u(4, 1), full('url ', 1)))];
    const places = (list: number[]) => full('co64', 0, u(4, list.length), ...list.map((v) => u(8, v)));
    const video = atom(o.fourcc, zeros(6), u(2, 1), zeros(4), tag('apl0'), u(4, 0), u(4, 1023), u(2, o.width), u(2, o.height), u(4, 0x480000), u(4, 0x480000), zeros(4), u(2, 1), pascal(o.fourcc === 'apch' ? 'Apple ProRes 422 HQ' : 'Apple ProRes 4444', 32), u(2, o.clear ? 32 : 24), u(2, 0xffff), atom('fiel', u(1, 1), u(1, 0)), atom('colr', tag('nclc'), u(2, 1), u(2, 1), u(2, 1)), atom('pasp', u(4, 1), u(4, 1)));
    const ids = o.tracks.map((_, i) => 2 + i), clockId = 2 + ids.length;
    const picture = track(1, false, 'Film', [media(scale, length), handler('mhlr', 'vide', 'VideoHandler'), atom('minf', full('vmhd', 1, u(2, 0), zeros(6)), ...data, atom('stbl', full('stsd', 0, u(4, 1), video), full('stts', 0, u(4, 1), u(4, n), u(4, o.den)), full('stsc', 0, u(4, 1), u(4, 1), u(4, 1), u(4, 1)), full('stsz', 0, u(4, 0), u(4, n), ...this.sizes.map((s) => u(4, s))), places(this.places)))], [atom('tref', atom('tmcd', u(4, clockId)))]);
    const heard = o.tracks.map((t, k) => {
      const list = this.chunks[k], at = list.filter((_, i) => i % 2 === 0), many = list.filter((_, i) => i % 2 === 1), total = many.reduce((a, b) => a + b, 0), runs: number[][] = []; many.forEach((m, i) => { if (!i || m !== many[i - 1]) runs.push([i + 1, m, 1]); });
      const desc = atom('in24', zeros(6), u(2, 1), u(2, 1), zeros(6), u(2, 2), u(2, 16), u(2, 0xffff), u(2, 0), u(4, t.pcm.sampleRate * 65536), u(4, 1), u(4, 3), u(4, 6), u(4, 2), full('chan', 0, u(4, (101 << 16) | 2), zeros(8)));
      return track(ids[k], true, t.name, [media(t.pcm.sampleRate, total), handler('mhlr', 'soun', t.name), atom('minf', full('smhd', 0, zeros(4)), ...data, atom('stbl', full('stsd', 0, u(4, 1), desc), full('stts', 0, u(4, 1), u(4, total), u(4, 1)), full('stsc', 0, u(4, runs.length), ...runs.flatMap((r) => r.map((v) => u(4, v)))), full('stsz', 0, u(4, 6), u(4, total)), places(at)))], [], false);
    });
    const whole = Math.round(o.num / o.den), info = full('tcmi', 0, zeros(2), zeros(2), u(2, 12), zeros(2), zeros(6), u(2, 0xffff), u(2, 0xffff), u(2, 0xffff), pascal('Menlo'));
    const clock = track(clockId, false, 'Timecode', [media(scale, length), handler('mhlr', 'tmcd', 'TimeCodeHandler'), atom('minf', atom('gmhd', full('gmin', 0, u(2, 0x40), u(2, 0x8000), u(2, 0x8000), u(2, 0x8000), zeros(4)), atom('tmcd', info)), ...data, atom('stbl', full('stsd', 0, u(4, 1), atom('tmcd', zeros(6), u(2, 1), zeros(4), u(4, o.drop ? 1 : 0), u(4, scale), u(4, o.den), u(1, whole), zeros(1))), full('stts', 0, u(4, 1), u(4, 1), u(4, length)), full('stsc', 0, u(4, 1), u(4, 1), u(4, 1), u(4, 1)), full('stsz', 0, u(4, 4), u(4, 1)), places([this.clock])))], [], false);
    await this.add(atom('moov', full('mvhd', 0, zeros(8), u(4, scale), u(4, length), u(4, 0x10000), u(2, 0x100), zeros(10), MATRIX, zeros(24), u(4, clockId + 1)), picture, ...heard, clock));
    await this.sink.patch(this.head + 8, u(8, end - this.head));
  }
}

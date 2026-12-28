import type { Pcm } from '../engine/types.ts';
import { loudness, truePeak } from './loudness.ts';
import { clock, finding, type Finding, type Glimpse, type Source } from './types.ts';

const BLOCK = 12;
/** A moment where much changes without a cut: where to look for things that jump. */
export interface Busy { at: number; change: number }
interface Glitch { at: number; frames: number; share: number; /** 1 when all of it got lighter, -1 when all of it got darker. */ light: number }
interface Run { from: number; to: number }

/**
 * Watches every frame once, small, and counts what can be counted: no model, no connection, the same answer every time.
 * Frames come in order; `done` tells what was found.
 */
export class Watcher {
  readonly cuts: number[] = [0];
  private w: number; private h: number; private fps: number; private across: number; private down: number;
  private past: { at: number; grey: Uint8Array; histogram: Float32Array; mean: number }[] = [];
  private changes: number[] = []; private busy: Busy[] = []; private glitches: Glitch[] = [];
  private black: Run[] = []; private still: Run[] = []; private flashes: Run[] = []; private smears: (Run & { side: string; worst: number })[] = [];
  private light: Flicker; private red: Flicker; private last = 0;
  private dark: number[] = [];

  constructor(size: { width: number; height: number }, fps: number) {
    this.w = size.width; this.h = size.height; this.fps = fps; this.across = Math.floor(this.w / BLOCK); this.down = Math.floor(this.h / BLOCK);
    this.light = new Flicker(this.w, this.h, fps, 0.1); this.red = new Flicker(this.w, this.h, fps, 20);
  }

  frame({ at, small, fine }: Glimpse) {
    const n = this.w * this.h, grey = new Uint8Array(n), histogram = new Float32Array(64); let sum = 0, bright = 0;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const r = small[j], g = small[j + 1], b = small[j + 2], y = (r * 54 + g * 183 + b * 19) >> 8;
      grey[i] = y; sum += y; if (y > 40) bright++; histogram[((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6)] += 1 / n;
    }
    const now = { at, grey, histogram, mean: sum / n }, before = this.past.at(-1), step = 1 / this.fps; this.last = at;
    if (now.mean < 20 && bright < n * 0.002) extend(this.black, at, step);
    this.dark.push(now.mean);
    if (before) {
      let change = 0, moved = 0; for (let i = 0; i < n; i++) { const d = Math.abs(grey[i] - before.grey[i]); change += d; if (d > 6) moved++; }
      change /= n; let colours = 0; for (let i = 0; i < 64; i++) colours += Math.abs(histogram[i] - before.histogram[i]) / 2;
      if (change < 0.35 && moved < n * 0.0004) extend(this.still, at, step);
      const usual = median(this.changes.slice(-12)), cut = change > 9 && change > usual * 3 && (colours > 0.3 || change > 30) && !sameShape(grey, before.grey);
      if (cut) { if (at - this.cuts.at(-1)! > 2.5 / this.fps || this.cuts.length === 1) this.cuts.push(at); } else if (change > usual * 2.2 && change > 2.5) this.busy.push({ at, change: change / (usual + 1) });
      this.changes.push(change);
    }
    this.past.push(now); if (this.past.length > 5) this.past.shift();
    for (let k = 1; k <= 3; k++) if (this.past.length >= k + 2) this.glitch(k);
    if (this.light.frame(small, luminance) | this.red.frame(small, redness)) extend(this.flashes, at, step, 1.2);
    if (fine) for (const side of ['bottom', 'top', 'left', 'right'] as const) { const worst = smear(fine.grey, fine.width, fine.height, side); if (worst > 0.6) { const run = this.smears.findLast((r) => r.side === side); if (run && at - run.to < 1.1) { run.to = at; run.worst = Math.max(run.worst, worst); } else this.smears.push({ from: at, to: at, side, worst }); } }
  }

  /** How far a block still differs when it may have moved by up to three dots. */
  private shifted(from: Uint8Array, to: Uint8Array, bx: number, by: number): number {
    let best = Infinity; const x0 = bx * BLOCK, y0 = by * BLOCK;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if ((!dx && !dy) || x0 + dx < 0 || y0 + dy < 0 || x0 + dx + BLOCK > this.w || y0 + dy + BLOCK > this.h) continue; let sum = 0;
      for (let y = y0; y < y0 + BLOCK && sum < best; y++) for (let x = x0; x < x0 + BLOCK; x++) sum += Math.abs(to[y * this.w + x] - from[(y + dy) * this.w + x + dx]); best = Math.min(best, sum);
    } return best;
  }

  /** Did part of the picture go away and come back as it was, all within three frames? */
  private glitch(k: number) {
    const p = this.past, next = p.at(-1)!, last = p.at(-2)!, first = p[p.length - 1 - k], prev = p[p.length - 2 - k]; let bad = 0, brighter = 0, going = 0, hops = 0;
    for (let by = 0; by < this.down; by++) for (let bx = 0; bx < this.across; bx++) {
      let into = 0, out = 0, across = 0, more = 0;
      for (let y = by * BLOCK; y < (by + 1) * BLOCK; y++) for (let i = y * this.w + bx * BLOCK, e = i + BLOCK; i < e; i++) { const a = prev.grey[i], b = first.grey[i], c = last.grey[i], d = next.grey[i]; into += Math.abs(a - b); out += Math.abs(c - d); across += Math.abs(a - d); more += b - a; }
      const size = BLOCK * BLOCK; if (into > 14 * size && out > 14 * size && across < 0.22 * Math.min(into, out)) { bad++; brighter += Math.sign(more); if (this.shifted(prev.grey, first.grey, bx, by) < into * 0.4) hops++; } else if (across > 7 * size) going++;
    }
    const share = bad / (this.across * this.down);
    // In a fast move or a cut the rest of the picture changes too, and that is no fault.
    // Who hops or nods touches the ground for one frame: the same picture, a few dots away.
    if (share >= 0.05 && going < bad * 0.5 && hops < bad * 0.6) this.glitches.push({ at: first.at, frames: k, share, light: Math.abs(brighter) > bad * 0.8 ? Math.sign(brighter) : 0 });
  }

  done(): { findings: Finding[]; shots: number[]; busy: Busy[] } {
    const out: Finding[] = [], end = this.last + 1 / this.fps, frames = (n: number) => (n === 1 ? 'one frame' : `${n} frames`);
    const glitches: Glitch[] = [];
    for (const g of this.glitches) { const same = glitches.findIndex((o) => Math.abs(o.at - g.at) < 4 / this.fps); if (same < 0) glitches.push(g); else if (g.share > glitches[same].share) glitches[same] = g; }
    // Sparks, snow and lightning flicker all the time and are meant to; a fault stands alone.
    const alone = glitches.filter((g) => g.share > 0.5 || glitches.filter((o) => Math.abs(o.at - g.at) < 1.5).length <= 2);
    const near = (t: number, reach = 0.2) => alone.some((g) => t > g.at - reach && t < g.at + g.frames / this.fps + reach);
    const shots = this.cuts.filter((t) => t === 0 || !near(t, 1.5 / this.fps));

    for (const r of this.black) {
      const long = r.to - r.from, i = Math.round(r.from * this.fps), before = this.dark[i - 1], after = this.dark[Math.round(r.to * this.fps)];
      if (r.from < 0.05 && r.to >= end - 0.05) out.push(finding({ level: 'blocker', kind: 'black', source: 'measured', text: 'The whole film is black.', fix: 'Export it again, and check that the picture track is in the file.' }));
      else if (r.from < 0.05) { if (long > 1.5) out.push(finding({ level: 'issue', kind: 'black', at: 0, until: r.to, source: 'measured', text: `The film opens with ${long.toFixed(1)} seconds of black.`, fix: 'Many people will think it is not playing. Start closer to the first picture.' })); }
      else if (r.to >= end - 0.05) { if (long > 3) out.push(finding({ level: 'note', kind: 'black', at: r.from, until: r.to, source: 'measured', text: `The film ends with ${long.toFixed(1)} seconds of black.` })); }
      else if (long < 0.3 && before > 34 && after > 34) out.push(finding({ level: 'blocker', kind: 'black', at: r.from, until: r.to, source: 'measured', text: `The picture drops to black for ${frames(Math.round(long * this.fps))}.`, fix: 'There is probably a gap between two scenes or a clip that ends too early.' }));
      else if (long > 1.5) out.push(finding({ level: 'issue', kind: 'black', at: r.from, until: r.to, source: 'measured', text: `The picture is black for ${long.toFixed(1)} seconds.`, fix: 'Check that nothing is missing here.' }));
    }
    // Many of them are a style, such as frames of ink in a fight. One or two are an accident.
    const style = alone.filter((g) => g.share > 0.5 && !g.light).length > 2;
    for (const g of alone) {
      if (this.black.some((r) => Math.abs(r.from - g.at) < 0.1)) continue;
      const whole = g.share > 0.5;
      if (whole && g.light) out.push(finding({ level: 'note', kind: 'glitch', at: g.at, until: g.at + g.frames / this.fps, source: 'measured', text: g.light > 0 ? `A flash of light fills the picture for ${frames(g.frames)}.` : `The whole picture goes dark for ${frames(g.frames)}, then is lit as before.`, fix: 'Fine if it is meant as an effect.' }));
      else out.push(finding({ level: whole && !style ? 'blocker' : 'issue', kind: 'glitch', at: g.at, until: g.at + g.frames / this.fps, source: 'measured', text: whole ? `A different picture shows for ${frames(g.frames)}, then the shot goes on as before.` : `Part of the picture jumps or vanishes for ${frames(g.frames)}, then comes back.`, fix: 'Step through these frames. A layer, drawing or clip probably starts late or ends early.' }));
    }
    for (const r of this.still) {
      const long = r.to - r.from; if (long < 4 || this.black.some((b) => b.from < r.to && b.to > r.from)) continue;
      out.push(finding({ level: long > 10 ? 'issue' : 'note', kind: 'freeze', at: r.from, until: r.to, source: 'measured', text: `Nothing moves for ${long.toFixed(1)} seconds.`, fix: 'Fine for a title or a held pose. Otherwise add a small movement, such as a blink or a slow push in.' }));
    }
    for (const r of this.flashes) out.push(finding({ level: 'blocker', kind: 'flashes', at: Math.max(0, r.from - 1), until: r.to, source: 'measured', text: 'Part of the picture flashes more than three times in a second.', fix: 'This may set off seizures in some people. Slow the flashing down, make it smaller, or lower its contrast.' }));
    for (const r of this.smears) if (r.to - r.from >= 0.4) out.push(finding({ level: 'issue', kind: 'smear', at: r.from, until: r.to, source: 'measured', text: `The ${r.side} edge of the picture is stretched into streaks.`, fix: 'The picture there does not reach the edge. Make it a little larger, or move it.' }));
    const ends = [...shots, end], short = shots.map((t, i) => ({ at: t, long: ends[i + 1] - t })).filter((s) => s.long < 0.3 && s.at > 0);
    if (short.length) out.push(finding({ level: 'note', kind: 'pace', at: short[0].at, source: 'measured', text: short.length === 1 ? `One shot lasts only ${short[0].long.toFixed(2)} seconds.` : `${short.length} shots last under a third of a second, the first one here.`, fix: 'Fine in a fight. Elsewhere people cannot read a picture that fast.' }));
    const busy = this.busy.filter((b) => !shots.some((t) => Math.abs(t - b.at) < 0.25)).sort((a, b) => b.change - a.change), apart: Busy[] = [];
    for (const b of busy) if (apart.length < 40 && !apart.some((o) => Math.abs(o.at - b.at) < 1)) apart.push(b);
    return { findings: fold(out), shots, busy: apart };
  }
}

/** The same fault in many places is one thing to know, not forty. */
export function fold(all: Finding[]): Finding[] {
  const out: Finding[] = [];
  for (const f of all) {
    const same = all.filter((x) => x.kind === f.kind && x.level === f.level); if (same.length < 4) { out.push(f); continue; }
    if (same[0] === f) out.push({ ...f, text: `${f.text} The same happens in ${same.length} places in all.`, more: same.slice(1).map((x) => x.at ?? 0) });
  }
  return out;
}
function extend(runs: Run[], at: number, step: number, gap = step * 0.5) { const r = runs.at(-1); if (r && at - r.to < gap) r.to = at + step; else runs.push({ from: at, to: at + step }); }
/** The same picture in another light: a lamp that goes out is no cut. */
function sameShape(a: Uint8Array, b: Uint8Array): boolean { let x = 0, y = 0, xx = 0, yy = 0, xy = 0; const n = a.length; for (let i = 0; i < n; i++) { x += a[i]; y += b[i]; xx += a[i] * a[i]; yy += b[i] * b[i]; xy += a[i] * b[i]; } const down = Math.sqrt((xx - (x * x) / n) * (yy - (y * y) / n)); return down > 0 && (xy - (x * y) / n) / down > 0.92; }
function median(a: number[]) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }

/** Light as the eye takes it, 0 to 1 (WCAG relative luminance). */
const LINEAR = Float32Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const luminance = (r: number, g: number, b: number) => 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];
/** Strong red, the other thing WCAG watches: zero unless red dominates. */
const redness = (r: number, g: number, b: number) => { const [x, y, z] = [LINEAR[r], LINEAR[g], LINEAR[b]], all = x + y + z; return all > 0 && x / all >= 0.8 ? Math.max(0, x - y - z) * 320 : 0; };

/**
 * Counts flashes the way WCAG's "three flashes" rule does: opposite swings of a quarter of some part of the view, together,
 * more than three pairs in a second. Digits that roll or leaves that glitter swing one by one, and do not count.
 */
class Flicker {
  private w: number; private cols: number; private rows: number; private size = 6; private fps: number; private swing: number; private red: boolean;
  private low: Float32Array; private high: Float32Array; private way: Int8Array; private count = -1;
  /** Overlapping ninths of the picture: about what the eye takes in at once when the film fills a screen. */
  private fields: { x: number; y: number; way: number; ups: number[]; downs: number[]; turns: number[] }[] = []; private fw: number; private fh: number;
  constructor(w: number, h: number, fps: number, swing: number) {
    this.w = w; this.cols = Math.floor(w / this.size); this.rows = Math.floor(h / this.size); this.fps = fps; this.swing = swing; this.red = swing >= 1;
    const n = this.cols * this.rows; this.low = new Float32Array(n); this.high = new Float32Array(n); this.way = new Int8Array(n);
    this.fw = Math.max(1, Math.round(this.cols / 3)); this.fh = Math.max(1, Math.round(this.rows / 3));
    for (let y = 0; y + this.fh <= this.rows; y += Math.max(1, this.fh >> 1)) for (let x = 0; x + this.fw <= this.cols; x += Math.max(1, this.fw >> 1)) this.fields.push({ x, y, way: 0, ups: [0, 0, 0], downs: [0, 0, 0], turns: [] });
  }
  /** 1 while the picture flashes too fast. */
  frame(rgba: Uint8ClampedArray, light: (r: number, g: number, b: number) => number): 0 | 1 {
    const { cols, rows, size, low, high, way, swing } = this, turned = new Int8Array(cols * rows); this.count++;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const c = y * cols + x; let v = 0;
      // Four points of the cell stand for it.
      for (const [dx, dy] of [[1, 1], [4, 1], [1, 4], [4, 4]]) { const j = ((y * size + dy) * this.w + x * size + dx) * 4; v += light(rgba[j], rgba[j + 1], rgba[j + 2]) / 4; }
      if (!this.count) { low[c] = high[c] = v; continue; }
      // After an upward swing the peak is followed until the light falls far enough below it, and the other way round.
      if (way[c] !== -1 && v > high[c]) high[c] = v;
      if (way[c] !== 1 && v < low[c]) low[c] = v;
      if (way[c] !== 1 && v - low[c] >= swing && (this.red || low[c] < 0.8)) { way[c] = turned[c] = 1; high[c] = v; }
      else if (way[c] !== -1 && high[c] - v >= swing && (this.red || v < 0.8)) { way[c] = turned[c] = -1; low[c] = v; }
    }
    let hit: 0 | 1 = 0; const enough = (this.fw * this.fh) / 4, slot = this.count % 3;
    for (const f of this.fields) {
      let up = 0, down = 0; for (let j = f.y; j < f.y + this.fh; j++) for (let i = f.x; i < f.x + this.fw; i++) { const t = turned[j * cols + i]; if (t > 0) up++; else if (t < 0) down++; }
      f.ups[slot] = up; f.downs[slot] = down; const ups = f.ups[0] + f.ups[1] + f.ups[2], downs = f.downs[0] + f.downs[1] + f.downs[2];
      const next = ups >= enough && ups > downs * 2 ? 1 : downs >= enough && downs > ups * 2 ? -1 : 0;
      if (next && next !== f.way) { f.way = next; f.turns.push(this.count); }
      while (f.turns.length && f.turns[0] <= this.count - this.fps) f.turns.shift();
      if (f.turns.length > 6) hit = 1;
    }
    return hit;
  }
}

/**
 * How much an edge of the picture looks stretched: the last rows repeat one another, with every outline standing straight
 * up to the edge, while the picture just inside does not. 0 is fine, 1 is certain.
 */
export function smear(grey: Uint8Array, width: number, height: number, side: 'top' | 'bottom' | 'left' | 'right'): number {
  const upright = side === 'left' || side === 'right', across = upright ? height : width, deep = upright ? width : height;
  const px = (d: number, i: number) => (side === 'bottom' ? grey[(deep - 1 - d) * width + i] : side === 'top' ? grey[d * width + i] : side === 'left' ? grey[i * width + d] : grey[i * width + deep - 1 - d]);
  const straight = (from: number, rows: number) => {
    let edges = 0, still = 0;
    const mean = new Float32Array(across), square = new Float32Array(across);
    for (let i = 0; i < across; i++) { let s = 0, q = 0; for (let d = from; d < from + rows; d++) { const v = px(d, i); s += v; q += v * v; } mean[i] = s / rows; square[i] = Math.sqrt(Math.max(0, q / rows - (s / rows) ** 2)); }
    for (let i = 0; i + 1 < across; i++) if (Math.abs(mean[i + 1] - mean[i]) > 14) { edges++; if (square[i] < 5) still++; }
    return { edges, share: edges ? still / edges : 0, still };
  };
  let worst = 0;
  for (const rows of [6, 8, 10]) {
    const edge = straight(1, rows); if (edge.edges < 10 || edge.share < 0.7) continue;
    const inside = straight(rows + 6, rows); worst = Math.max(worst, (edge.share - (inside.edges > 7 ? inside.share : 1)) * Math.min(1, edge.still / 24));
  }
  return worst;
}

/** What can be said about the sound without listening to it. */
export function measureSound(pcm: Pcm | null, seconds: number, expected: boolean): { findings: Finding[]; sound: { loudness: number; peak: number } | null } {
  const out: Finding[] = [], say = (level: Finding['level'], kind: string, text: string, fix?: string, at?: number, until?: number) => out.push(finding({ level, kind, text, fix, at, until, source: 'measured' }));
  if (!pcm || !pcm.channels[0]?.length) { say(expected ? 'blocker' : 'note', 'sound', 'There is no sound.', expected ? 'The film has sound, but this file does not. Export it again with sound.' : 'Fine for a silent loop.'); return { findings: out, sound: null }; }
  const loud = loudness(pcm), peak = truePeak(pcm), rate = pcm.sampleRate, n = pcm.channels[0].length, long = n / rate, round = (v: number) => Math.round(v * 10) / 10;
  if (loud === -Infinity) { say('blocker', 'sound', 'The sound track is there, but it is silent.', 'Check that the sound is not muted, and export again.'); return { findings: out, sound: null }; }
  if (loud < -20) say(loud < -27 ? 'issue' : 'note', 'loudness', `The film is quiet: ${round(loud)} LUFS. Online players aim for about -14, and television for -23.`, `Turn everything up by about ${Math.round(-15 - loud)} dB for the web.`);
  if (loud > -11) say('issue', 'loudness', `The film is very loud: ${round(loud)} LUFS. Online players will turn it down to about -14.`, `Turn everything down by about ${Math.round(loud + 14)} dB.`);
  let clipped = 0, first = 0;
  for (const c of pcm.channels) for (let i = 0, run = 0; i < n; i++) { if (Math.abs(c[i]) >= 0.999) { if (++run === 4) { clipped++; first ||= i / rate; } } else run = 0; }
  if (clipped > 5) say('issue', 'clipping', `The sound is cut off at full volume in ${clipped} places, the first one here.`, 'It will crackle. Turn the loudest sounds down.', first);
  else if (peak > -0.3) say('note', 'clipping', `The loudest moment reaches ${round(peak)} dB. After streaming it may crackle.`, 'Leave about 1 dB of room.');
  // Silence, in tenths of a second.
  const step = Math.round(rate / 10), quiet: Run[] = []; for (let b = 0; (b + 1) * step <= n; b++) { let top = 0; for (const c of pcm.channels) for (let i = b * step; i < (b + 1) * step; i++) top = Math.max(top, Math.abs(c[i])); if (top < 0.0018) extend(quiet, b / 10, 0.1); }
  for (const q of quiet) { const l = q.to - q.from, last = q.to > long - 0.15; if (l >= (last ? 4 : 2.5)) say(l > 8 && !last ? 'issue' : 'note', 'silence', `There is no sound for ${l.toFixed(1)} seconds${last ? ' at the end' : ''}.`, 'Even a quiet scene needs some air: wind, a room, a far-off street.', q.from, q.to); }
  if (pcm.channels.length > 1) { const power = pcm.channels.slice(0, 2).map((c) => { let s = 0; for (let i = 0; i < n; i += 7) s += c[i] * c[i]; return s; }); if (Math.min(...power) < Math.max(...power) / 3000) say('issue', 'sound', `Only the ${power[0] > power[1] ? 'left' : 'right'} speaker has sound.`, 'Someone with one earphone may hear nothing.'); }
  if (long < seconds - 1.5) say(long < seconds - 6 ? 'issue' : 'note', 'length', `The sound ends ${(seconds - long).toFixed(1)} seconds before the picture.`, undefined, long);
  if (long > seconds + 0.6) say('issue', 'length', `The sound runs ${(long - seconds).toFixed(1)} seconds past the picture.`, 'The last picture will freeze, or the sound will be cut. Trim it.', seconds);
  return { findings: out, sound: { loudness: round(loud), peak: round(peak) } };
}

/** Will it play where people will play it? */
export function checkFile(s: Pick<Source, 'width' | 'height' | 'fps' | 'seconds' | 'file'>): Finding[] {
  const f = s.file, out: Finding[] = [], say = (level: Finding['level'], text: string, fix?: string) => out.push(finding({ level, kind: 'file', text, fix, source: 'measured' }));
  if (!f) return out;
  if (s.width % 2 || s.height % 2) say('issue', `The picture is ${s.width} by ${s.height}. Many players need even numbers.`, 'Export at a standard height, such as 720 or 1080.');
  if (Math.min(s.width, s.height) < 480) say('note', `The picture is small: ${s.width} by ${s.height}.`, 'For the web, 1080 is usual and 720 is the least.');
  if (/^(mp4|mov)/.test(f.container)) {
    if (!/^(h264|avc)/.test(f.video)) say('note', `The picture is stored as ${f.video.toUpperCase()}, which older devices cannot play.`, 'H.264 plays almost everywhere.');
    if (f.audio && !/^(aac|mp4a|mp3)/.test(f.audio)) say('note', `The sound is stored as ${f.audio.toUpperCase()}, which some players skip in an MP4.`, 'AAC plays almost everywhere.');
    if (f.quickStart === false) say('note', 'The file’s index is at the end, so a web page has to fetch all of it before it plays.', 'Export it again here, or save it as "fast start".');
  }
  if (f.pixels && !/^yuvj?420p$|^nv12$/.test(f.pixels)) say('issue', `The colours are stored as ${f.pixels}, which phones and browsers often cannot play.`, 'Export with ordinary 4:2:0 colours (yuv420p).');
  return out;
}
export const CHECKS = ['black frames', 'frames that jump or do not belong', 'still pictures', 'flashing', 'streaked edges', 'very short shots', 'loudness', 'crackling', 'silence', 'sound and picture length'];
export const describe = (f: Finding) => `${f.level}${f.at === undefined ? '' : ` at ${clock(f.at)}${f.until && f.until - f.at > 0.5 ? ` to ${clock(f.until)}` : ''}`}: ${f.text}${f.unsure ? ' (not confirmed by a second look)' : ''}${f.fix ? ` ${f.fix}` : ''}`;

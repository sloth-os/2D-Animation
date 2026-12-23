import { clamp, ease } from '../anim.ts';
import type { Content, Cue, Cued, Ctx, Ease } from '../types.ts';
import { FONTS } from '../fonts.ts';
import type { Look } from './theme.ts';

/** What can happen inside each kind of block, and what its target and text mean. Empty words mean "not used". */
export const CUES: Record<Cued['type'], Record<string, { does: string; target: string; text: string }>> = {
  chart: {
    data: { does: 'change to a new table; bars, points and slices with the same names travel', target: '', text: 'the new table as CSV' },
    highlight: { does: 'keep some rows or columns strong and fade the rest; no target brings all back', target: 'row or column names, with commas', text: '' },
    note: { does: 'point at a row with a few words; no text takes it away', target: 'a row name', text: 'the words' },
  },
  plot: {
    set: { does: 'change a number used in the functions', target: '', text: 'such as a = 3' },
    point: { does: 'put a point on a curve, or slide it along', target: 'a curve’s label', text: 'such as x = 2' },
    tangent: { does: 'put a tangent on a curve, or slide it along', target: 'a curve’s label', text: 'such as x = 2' },
    area: { does: 'shade under a curve', target: 'a curve’s label', text: 'from and to, such as 0..2' },
    highlight: { does: 'keep one curve strong; no target brings all back', target: 'a curve’s label', text: '' },
  },
  diagram: {
    show: { does: 'bring boxes and their arrows in now', target: 'box names, with commas', text: '' },
    highlight: { does: 'keep some boxes strong; no target brings all back', target: 'box names, with commas', text: '' },
    flow: { does: 'send a pulse along the arrows', target: 'the way, such as Browser -> Server -> Database', text: 'a word that rides along, or nothing' },
  },
  code: {
    code: { does: 'change to new code; the parts that stay move to their new place', target: '', text: 'the whole new code' },
    highlight: { does: 'keep some lines strong; no target brings all back', target: 'line numbers, such as 2-4, 7', text: '' },
  },
  formula: { tex: { does: 'change to a new formula; the parts that stay move to their new place', target: '', text: 'the new formula in LaTeX' } },
  screen: {
    tap: { does: 'move the pointer to something and press it', target: 'a label on the page, or "50%, 40%"', text: 'a page to open afterwards, or nothing' },
    type: { does: 'type into a field', target: 'the field’s label', text: 'what is typed' },
    set: { does: 'change a switch, slider, number or text', target: 'its label', text: 'the new value, such as on or 80%' },
    page: { does: 'go to another page', target: 'the page’s name', text: '' },
    hover: { does: 'move the pointer to something without pressing', target: 'a label on the page', text: '' },
    scroll: { does: 'scroll until something is in view', target: 'a label on the page', text: '' },
    toast: { does: 'show a short message over the page', target: '', text: 'the message' },
    zoom: { does: 'go close to something; no target goes back out', target: 'a label on the page', text: '' },
  },
};
/** What a cue is called for a person. */
export const cueName = (verb: string) => ({ tex: 'New formula', code: 'New code', data: 'New data', flow: 'Send a pulse', set: 'Change' } as Record<string, string>)[verb] ?? verb[0].toUpperCase() + verb.slice(1);
export const isCued = (c: Content): c is Cued => 'cues' in c;

/** What a block draws with. `t` is seconds since its layer began. */
export interface Draw { ctx: Ctx; t: number; fps: number; look: Look; image?: (assetId: string) => CanvasImageSource | null }
/** How far a move that starts at a time has come, eased: 0 before it, 1 after it. */
export const go = (t: number, start: number, seconds: number, kind: Ease = 'inOut') => (seconds <= 0 ? (t >= start ? 1 : 0) : ease(kind, clamp((t - start) / seconds, 0, 1)));
export const at = (cue: Cue, fps: number) => cue.frame / fps;
export const names = (target: string) => target.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

/** How strongly each thing shows while highlights come and go: 1 normal, `low` when others are picked. */
export function emphasis(cues: Cue[], d: Pick<Draw, 't' | 'fps'>, low = 0.22) {
  const list = cues.filter((c) => c.do === 'highlight' && at(c, d.fps) <= d.t), now = list.at(-1), before = list.at(-2);
  const k = now ? go(d.t, at(now, d.fps), 0.4) : 1, a = names(before?.target ?? ''), b = names(now?.target ?? '');
  const one = (set: string[], keys: string[]) => (!set.length || keys.some((x) => set.includes(x.toLowerCase())) ? 1 : low);
  return Object.assign((...keys: string[]) => one(a, keys) * (1 - k) + one(b, keys) * k, { picked: b, before: a, k });
}
/** Which version of something shows, for cues that replace it: the one before, the one now, and how far between them. */
export function version(first: string, kind: string, cues: Cue[], d: Pick<Draw, 't' | 'fps'>, seconds: number) {
  const list = cues.filter((c) => c.do === kind && at(c, d.fps) <= d.t), now = list.at(-1);
  if (!now) return { from: first, to: first, k: 1, since: 0, index: 0 };
  const start = at(now, d.fps);
  return { from: list.at(-2)?.text ?? first, to: now.text, k: clamp((d.t - start) / seconds, 0, 1), since: start, index: list.length };
}

export const family = (name: string) => FONTS[name] ?? FONTS.sans;
export const setFont = (ctx: Ctx, size: number, weight = 600, font = 'sans') => { ctx.font = `${weight} ${Math.max(1, size)}px ${family(font)}`; };
/** Write one line, smaller when it would not fit. Returns its width. */
export function write(ctx: Ctx, text: string, x: number, y: number, o: { size: number; color: string; weight?: number; font?: string; align?: CanvasTextAlign; max?: number; base?: CanvasTextBaseline }) {
  let size = o.size; setFont(ctx, size, o.weight, o.font);
  let w = ctx.measureText(text).width;
  if (o.max && w > o.max) { size = Math.max(size * 0.55, (size * o.max) / w); setFont(ctx, size, o.weight, o.font); w = ctx.measureText(text).width; if (w > o.max) { text = cut(ctx, text, o.max); w = ctx.measureText(text).width; } }
  ctx.textAlign = o.align ?? 'left'; ctx.textBaseline = o.base ?? 'middle'; ctx.fillStyle = o.color; ctx.fillText(text, x, y);
  return w;
}
export function cut(ctx: Ctx, text: string, width: number) { if (ctx.measureText(text).width <= width) return text; const c = [...text]; while (c.length && ctx.measureText(c.join('') + '…').width > width) c.pop(); return c.join('').trimEnd() + '…'; }
export function round(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) { ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r as number); }

const kept = new Map<string, unknown>();
/** Keep the last few hundred things that are slow to work out and depend only on their text. */
export function memo<T>(key: string, make: () => T): T {
  if (kept.has(key)) return kept.get(key) as T;
  const made = make();
  if (kept.size > 400) kept.delete(kept.keys().next().value!);
  kept.set(key, made);
  return made;
}
/** A number with thousands marks, as people write it. */
export function figure(v: number, decimals = 0): string {
  const [a, b] = Math.abs(v).toFixed(decimals).split('.');
  return `${v < 0 && Number(Math.abs(v).toFixed(decimals)) !== 0 ? '−' : ''}${a.replace(/\B(?=(\d{3})+$)/g, ',')}${b ? `.${b}` : ''}`;
}
/** Short where long would not fit: 12.9K, 4.2M. */
export function compact(v: number): string {
  const n = Math.abs(v), [k, s] = n >= 1e9 ? [1e9, 'B'] : n >= 1e6 ? [1e6, 'M'] : n >= 1e4 ? [1e3, 'K'] : [1, ''], x = v / (k as number), d = Math.abs(x) >= 100 || Number.isInteger(x) ? 0 : Math.abs(x) >= 1 || !x ? 1 : 2;
  return figure(x, d).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') + s;
}
/** Matching parts of two lists that keep their order: pairs of indexes. */
export function common(a: string[], b: string[]): [number, number][] {
  const n = a.length, m = b.length;
  if (n * m > 4_000_000) return a.flatMap((x, i) => (b[i] === x ? [[i, i] as [number, number]] : []));
  const w = m + 1, t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) { if (a[i] === b[j]) out.push([i++, j++]); else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++; }
  return out;
}

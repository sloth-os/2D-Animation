import type { Draft } from 'immer';
import { newBlock, newClip, newLayer, newScene, newShape, newText } from '../engine/defaults.ts';
import { guessWidth } from '../engine/fonts.ts';
import { mouthFromText, speechSeconds } from '../engine/lipsync.ts';
import { chartEnd } from '../engine/motion/chart.ts';
import { typingEnd } from '../engine/motion/code.ts';
import { newMotion } from '../engine/motion/enter.ts';
import { iconName } from '../engine/motion/icon.ts';
import { PROPS } from '../engine/props.ts';
import { CHARTS, DEVICES, FLOWS, LANGUAGES, TRANSITIONS, type Content, type Cue, type Layer, type Loop, type Move, type Project, type Scene, type TransitionType } from '../engine/types.ts';
import type { Store } from '../state/store.ts';
import { fail, json, type ToolResult } from './film-tools.ts';
import { codeSize, deviceSize } from './sizes.ts';
import { S } from './schema.ts';

const BACKGROUNDS = ['plain', ...Object.keys(PROPS).filter((k) => PROPS[k].group === 'motion' && !['burst', 'rings', 'bokeh'].includes(k))];
export const TEMPLATE_FIELDS = {
  title: S.str('The main words. Words between *stars* take the accent colour'), subtitle: S.str(), items: S.list(S.str(), 'Such as "Fast (zap): Loads in a blink": a name, maybe an icon in brackets, and words after the colon'), number: S.str('Such as "$48.2M" or "87%"'), icon: S.str('An icon name'),
  data: S.str('CSV table'), chart: S.one(CHARTS), prefix: S.str(), suffix: S.str(), source: S.str('Where the numbers come from'), note: S.str('Point at one row, as "2020: the pandemic"'),
  code: S.str(), language: S.one(LANGUAGES), file: S.str('File name'), diagram: S.str('One arrow a line, as in add_diagram'), flow: S.one(FLOWS), tex: S.str('LaTeX'), functions: S.str('Curves, as in add_plot'), x_range: S.list(S.num(), undefined, 2), y_range: S.list(S.num(), undefined, 2),
  screen: S.str('An app page, as in add_screen'), device: S.one(DEVICES), url: S.str(), dark: S.bool(),
  say: S.str('What a narrator says over it. Makes the scene long enough'), seconds: S.num('Length. Worked out by default, and never shorter than what is said', 0.5, 600), background: S.one(BACKGROUNDS, 'What moves behind it'), color: S.color('Paper colour, @bg by default'), transition: S.one(TRANSITIONS), transition_seconds: S.num(undefined, 0, 10), sounds: S.bool('Soft whooshes and pops. Default true'), name: S.str('Name of the scene'), position: S.int('1 puts it first. By default it goes last', 1),
};
interface Item { name: string; words: string; icon: string }
/** "Fast (zap): Loads in a blink" */
export function readItem(raw: string): Item {
  const m = /^(.*?)(?:\s[-–]\s|:\s+|$)([\s\S]*)$/.exec(raw.trim()), head = (m?.[1] ?? raw).trim(), q = /^(.*?)\s*\(([^()]+)\)$/.exec(head), icon = q ? iconName(q[2]) : null;
  return { name: icon ? q![1] : head, words: (m?.[2] ?? '').trim(), icon: icon ?? '' };
}
interface Place { at?: number; enter?: Move; exit?: Move; loop?: Loop; shadow?: number; seconds?: number }

/** What a template builds with: everything is measured from the picture, so one recipe fits any shape. */
class Kit {
  layers: Layer[] = []; sounds: { effect: string; at: number; volume: number }[] = []; end = 0;
  p: Project; a: any; w: number; h: number; tall: boolean; u: number; mx: number; font: string;
  constructor(p: Project, a: any) { this.p = p; this.a = a; this.w = p.width; this.h = p.captions ? p.height * 0.87 : p.height; this.tall = p.height > p.width * 1.15; this.u = Math.min(this.w, this.h * 1.1) / 100; this.mx = this.w * (this.tall ? 0.08 : 0.075); this.font = p.theme?.font ?? 'sans'; }
  add(name: string, c: Content, x: number, y: number, o: Place = {}) {
    const start = Math.round((o.at ?? 0) * this.p.fps), l = newLayer(name, c, Math.round(x), Math.round(y), { start }); let n = 2; while (this.layers.some((q) => q.name === l.name)) l.name = `${name} ${n++}`;
    if (o.enter || o.exit || o.loop) l.motion = newMotion(this.p.fps, { enter: o.enter ?? 'none', exit: o.exit ?? 'none', loop: o.loop ?? 'none', ...(o.seconds && { enterFrames: Math.max(1, Math.round(o.seconds * this.p.fps)) }) });
    if (o.shadow) l.shadow = o.shadow; this.layers.push(l); this.end = Math.max(this.end, (o.at ?? 0) + 0.8); return l;
  }
  /** The largest size at which the words fit in so many rows, with a little air. */
  fit(text: string, width: number, rows: number, most: number, weight = 700) {
    const lines = text.replaceAll('*', '').split('\n').map((l) => l.split(/\s+/).map((w) => guessWidth(w, 1, weight, this.font))), space = guessWidth(' ', 1, weight, this.font), long = Math.max(0.1, ...lines.flat()), room = width * 0.96;
    for (let size = most; size > 8; size *= 0.96) { let n = 0; for (const line of lines) { let row = 0, count = 1; for (const w of line) { if (row && (row + space + w) * size > room) { count++; row = w; } else row += (row ? space : 0) + w; } n += count; } if (n <= rows && long * size <= room) return { size: Math.round(size), rows: n }; }
    return { size: 8, rows };
  }
  text(name: string, text: string, x: number, y: number, width: number, rows: number, most: number, o: Place & { align?: 'left' | 'center' | 'right'; color?: string; weight?: number; effect?: 'none' | 'words' | 'letters' | 'rise' | 'scramble' | 'typewriter' } = {}) {
    const f = this.fit(text, width, rows, most, o.weight);
    // Even rows: as narrow as the words allow without another one.
    if (f.rows > 1 && !text.includes('\n')) while (width > this.u * 10) { const n = this.fit(text, width * 0.96, f.rows, f.size, o.weight); if (n.size < f.size || n.rows > f.rows) break; width *= 0.96; }
    const align = o.align ?? 'center', cx = align === 'left' ? x + width / 2 : align === 'right' ? x - width / 2 : x;
    const l = this.add(name, newText(text, { size: f.size, width: Math.round(width), align, font: this.font, color: o.color ?? '@text', weight: o.weight ?? 700, effect: o.effect ?? 'none', ...(/\*[^*]+\*/.test(text) && { accent: '@accent' }) }), cx, y, o);
    if (o.effect && o.effect !== 'none') this.end = Math.max(this.end, (o.at ?? 0) + text.split(/\s+/).length * 0.09 + 0.8);
    return { ...f, height: f.rows * f.size * 1.2, layer: l };
  }
  /** One size for a row of texts, the largest that suits them all. */
  same(texts: string[], width: number, rows: number, most: number, weight = 700) { return Math.min(most, ...texts.filter(Boolean).map((t) => this.fit(t, width, rows, most, weight).size)); }
  /** A title across the top; says where the room under it begins. */
  head(o: { rows?: number } = {}) { const slim = this.w < this.h * 1.3, y = this.h * (this.tall ? 0.13 : 0.12); if (!this.a.title) return this.h * 0.06; const t = this.text('Title', this.a.title, this.tall ? this.w / 2 : this.mx, y, this.w - this.mx * 2, o.rows ?? (this.tall ? 3 : slim ? 2 : 1), this.u * (this.tall ? 8.6 : 7), { align: this.tall ? 'center' : 'left', weight: 800, enter: 'up' }); let foot = y + t.height / 2; if (t.rows > 1) { t.layer.transform.y.value += (t.rows - 1) * t.size * 0.3; foot += (t.rows - 1) * t.size * 0.3; } if (this.a.subtitle) { const s = this.text('Subtitle', this.a.subtitle, this.tall ? this.w / 2 : this.mx, foot + this.u * 3.6, this.w - this.mx * 2, this.tall ? 2 : 1, this.u * 3.6, { align: this.tall ? 'center' : 'left', color: '@muted', weight: 500, enter: 'up', at: 0.15 }); foot += this.u * 2 + s.height; } return foot + this.u * 2.5; }
  sound(effect: string, at: number, volume = 0.3) { this.sounds.push({ effect, at, volume }); }
  icon(name: string, x: number, y: number, size: number, o: Place & { color?: string } = {}) { return this.add('Icon', newBlock('icon', { name: iconName(name) ?? 'sparkles', width: Math.round(size), height: Math.round(size), color: o.color ?? '@accent', strokeWidth: 1.9 }), x, y, { enter: 'draw', seconds: 0.9, ...o }); }
  panel(name: string, x: number, y: number, w: number, h: number, o: Place & { fill?: string; radius?: number } = {}) { return this.add(name, newShape({ kind: 'rect', width: Math.round(w), height: Math.round(h), radius: o.radius ?? this.u * 2.2, fill: o.fill ?? '@surface' }), x, y, o); }
  items(least = 1): Item[] { const list = (this.a.items ?? []).map(readItem).filter((x: Item) => x.name || x.words); if (list.length < least) fail(`This template needs at least ${least} item(s) in items, such as "Fast (zap): Loads in a blink".`); return list.slice(0, 12); }
}
export interface Template { makes: string; needs: string[]; takes: string[]; background: string; label: string; example: Record<string, unknown>; build(k: Kit): number }
const more = 2;

export const TEMPLATES: Record<string, Template> = {
  title: {
    label: 'Title', makes: 'an opening title', needs: ['title'], takes: ['subtitle', 'icon'], background: 'flow', example: { title: 'Ideas that *move*', subtitle: 'A short film about big changes' },
    build(k) {
      const c = k.h / 2 - (k.a.subtitle ? k.u * 3 : 0) + (k.a.icon ? k.u * 6 : 0), t = k.text('Title', k.a.title, k.w / 2, c, k.w - k.mx * 2, k.tall ? 4 : 2, k.u * 15, { weight: 850, effect: 'words' }); if (k.a.icon) k.icon(k.a.icon, k.w / 2, c - t.height / 2 - k.u * 9, k.u * 13);
      k.add('Rule', newShape({ kind: 'rect', width: Math.round(k.u * 16), height: Math.max(3, Math.round(k.u * 0.9)), radius: k.u, fill: '@accent' }), k.w / 2, c + t.height / 2 + k.u * 2.2, { at: 0.55, enter: 'wipe' });
      if (k.a.subtitle) k.text('Subtitle', k.a.subtitle, k.w / 2, c + t.height / 2 + k.u * 7.5, k.w - k.mx * 2.4, 2, k.u * 4.4, { color: '@muted', weight: 500, at: 0.7, enter: 'up' }); k.sound('whoosh', 0.05); return 3.4;
    },
  },
  quote: {
    label: 'Moving words', makes: 'a few strong words that arrive one by one', needs: ['title'], takes: ['subtitle'], background: 'plain', example: { title: 'Good design is as little design as *possible.*', subtitle: 'Dieter Rams' },
    build(k) { const t = k.text('Title', k.a.title, k.w / 2, k.h / 2 - (k.a.subtitle ? k.u * 4 : 0), k.w - k.mx * 2, k.tall ? 7 : 3, k.u * 13, { weight: 850, effect: 'words' }), n = k.a.title.split(/\s+/).length; if (k.a.subtitle) k.text('Subtitle', k.a.subtitle, k.w / 2, k.h / 2 - k.u * 4 + t.height / 2 + k.u * 6, k.w - k.mx * 2, 1, k.u * 4.2, { color: '@muted', weight: 500, at: n * 0.085 + 0.5, enter: 'fade' }); k.sound('whoosh', 0); return Math.max(2.4, 1.4 + n * 0.34); },
  },
  stat: {
    label: 'Big number', makes: 'one number that counts up, with its meaning', needs: ['number', 'title'], takes: ['subtitle', 'icon'], background: 'plain', example: { number: '87%', title: 'of people remember a story better than a list', subtitle: 'Example figure' },
    build(k) {
      const m = /^([^\d.-]*)(-?[\d,]*\.?\d+)(.*)$/.exec(String(k.a.number).trim()); if (!m) return fail('number should look like "87%" or "$48.2M"'); const to = Number(m[2].replaceAll(',', '')), decimals = (m[2].split('.')[1] ?? '').length, chars = String(k.a.number).length, size = Math.round(Math.min(k.u * (k.tall ? 34 : k.a.icon ? 32 : 38), (k.w - k.mx * 2) / (chars * 0.62)));
      const y = k.h * (k.tall ? 0.42 : k.a.icon ? 0.43 : 0.4); if (k.a.icon) k.icon(k.a.icon, k.w / 2, y - size * 0.62 - k.u * 2, k.u * 11); k.add('Number', newBlock('number', { to, decimals, prefix: m[1], suffix: m[3], size, seconds: 1.8, font: k.font, weight: 850 }), k.w / 2, y + (k.a.icon ? k.u * 4 : 0), { enter: 'pop' });
      const t = k.text('Title', k.a.title, k.w / 2, y + size * 0.62 + k.u * (k.a.icon ? 11 : 7), k.w - k.mx * 2.6, k.tall ? 4 : 2, k.u * 6.4, { at: 0.5, enter: 'up' }); if (k.a.subtitle) k.text('Subtitle', k.a.subtitle, k.w / 2, y + size * 0.62 + k.u * (k.a.icon ? 11 : 7) + t.height / 2 + k.u * 4, k.w - k.mx * 2, 1, k.u * 3.2, { at: 0.9, enter: 'fade', color: '@muted', weight: 500 }); k.sound('pop', 0.05); return 4;
    },
  },
  bullets: {
    label: 'Points', makes: 'a title and points that come in one by one', needs: ['title', 'items'], takes: ['subtitle'], background: 'plain', example: { title: 'Three things to know', items: ['It is free (gift)', 'It works offline (wifi)', 'It is yours to change (pencil)'] },
    build(k) { const top = k.head(), list = k.items(), room = k.h * 0.92 - top, step = Math.min(room / list.length, k.u * (k.tall ? 19 : 18)), y0 = top + (room - step * list.length) / 2; list.forEach((it, i) => { const at = 0.5 + i * 0.55, y = y0 + step * (i + 0.5), s = Math.min(step * 0.66, k.u * 12), both = it.words && it.name; k.panel('Dot', k.mx + s / 2, y, s, s, { at, enter: 'pop', radius: s * 0.3 }); k.icon(it.icon || 'check', k.mx + s / 2, y, s * 0.56, { at: at + 0.1, seconds: 0.5 }); k.text('Point', it.name || it.words, k.mx + s + k.u * 3, y - (both ? step * 0.15 : 0), k.w - k.mx * 2 - s - k.u * 3, 1, Math.min(step * 0.36, k.u * 6.8), { align: 'left', at, enter: 'left', weight: 650 }); if (both) k.text('Detail', it.words, k.mx + s + k.u * 3, y + step * 0.22, k.w - k.mx * 2 - s - k.u * 3, 1, Math.min(step * 0.23, k.u * 4), { align: 'left', at: at + 0.1, enter: 'left', weight: 450, color: '@muted' }); k.sound('pop', at, 0.22); }); return 0.5 + list.length * 0.55 + more + 0.6; },
  },
  cards: {
    label: 'Cards', makes: 'two to six cards with icons, for features or ideas', needs: ['title', 'items'], takes: ['subtitle'], background: 'plain', example: { title: 'Made for makers', items: ['Fast (zap): Opens in a blink', 'Private (shield-check): Your work stays with you', 'Together (users): Share with one link'] },
    build(k) {
      const top = k.head(), list = k.items().slice(0, 6), n = list.length, slim = k.w < k.h * 1.2, per = slim ? (n > 3 ? 2 : 1) : n <= 4 ? n : 3, rows = Math.ceil(n / per), gap = k.u * 2.6, cw = Math.min((k.w - k.mx * 2 - gap * (per - 1)) / per, slim ? 1e9 : k.u * 62), ch = Math.min((k.h * 0.93 - top - gap * (rows - 1)) / rows, slim && per === 1 ? cw * 0.42 : cw * (k.tall ? 1.15 : 1.02)), y0 = top + (k.h * 0.93 - top - ch * rows - gap * (rows - 1)) / 2, x0 = (k.w - cw * per - gap * (per - 1)) / 2, flat = ch < cw * 0.6, pad = Math.min(cw, ch) * 0.12, ic = Math.min(ch * (flat ? 0.46 : 0.27), cw * 0.3, k.u * 13), nw = flat ? cw - ic - pad * 3 : cw - pad * 2, big = k.same(list.map((x) => x.name), nw, 1, Math.min(ch * (flat ? 0.2 : 0.12), k.u * 6)), small = k.same(list.map((x) => x.words), flat ? nw : cw - pad * 1.6, flat ? 2 : 3, Math.min(ch * (flat ? 0.125 : 0.078), k.u * 4), 450);
      list.forEach((it, i) => { const last = Math.floor(i / per) === rows - 1 ? n - per * (rows - 1) : per, x = x0 + (i % per) * (cw + gap) + ((per - last) * (cw + gap)) / 2 + cw / 2, y = y0 + Math.floor(i / per) * (ch + gap) + ch / 2, at = 0.35 + i * 0.22; k.panel('Card', x, y, cw, ch, { at, enter: 'up', shadow: 0.25 });
        if (flat) { k.icon(it.icon || 'sparkles', x - cw / 2 + pad + ic / 2, y, ic, { at: at + 0.15 }); const tx = x - cw / 2 + pad * 2 + ic, tw = cw - ic - pad * 3; k.text('Name', it.name, tx, y - (it.words ? ch * 0.15 : 0), tw, 1, big, { align: 'left', at: at + 0.1, enter: 'up' }); if (it.words) k.text('Detail', it.words, tx, y + ch * 0.17, tw, 2, small, { align: 'left', at: at + 0.15, enter: 'up', color: '@muted', weight: 450 }); }
        else { k.icon(it.icon || 'sparkles', x, y - ch * (it.words ? 0.24 : 0.12), ic, { at: at + 0.15 }); k.text('Name', it.name, x, y + ch * (it.words ? 0.07 : 0.24), cw - pad * 2, 1, big, { at: at + 0.1, enter: 'up' }); if (it.words) k.text('Detail', it.words, x, y + ch * 0.29, cw - pad * 1.6, 3, small, { at: at + 0.15, enter: 'up', color: '@muted', weight: 450 }); } k.sound('pop', at, 0.2); }); return 0.4 + n * 0.45 + 2.4;
    },
  },
  steps: {
    label: 'Steps', makes: 'numbered steps joined by arrows', needs: ['title', 'items'], takes: ['subtitle'], background: 'plain', example: { title: 'How it works', items: ['Write: Say what you want', 'Shape: Move things about', 'Share: Send the video'] },
    build(k) {
      const top = k.head(), list = k.items(2).slice(0, 6), n = list.length, down = k.tall || n > 5, along = down ? k.h * 0.94 - top : k.w - k.mx * 2, step = along / n, r = Math.min(step * (down ? 0.34 : 0.22), k.u * 8), cross = down ? k.mx + r : top + (k.h * 0.92 - top) * 0.34;
      list.forEach((it, i) => { const at = 0.4 + i * 0.7, m = (down ? top : k.mx) + step * (i + 0.5), x = down ? cross : m, y = down ? m : cross; if (i < n - 1) { const long = step - r * 2 - k.u * 3; k.add('Arrow', newShape({ kind: 'arrow', width: down ? 0.01 : Math.round(long), height: down ? Math.round(long) : 0.01, fill: '', stroke: '@muted', strokeWidth: Math.max(3, Math.round(k.u * 0.6)) }), down ? x : x + step / 2, down ? y + step / 2 : y, { at: at + 0.4, enter: 'draw', seconds: 0.5 }); }
        k.add('Circle', newShape({ kind: 'ellipse', width: Math.round(r * 2), height: Math.round(r * 2), fill: '@accent' }), x, y, { at, enter: 'pop' }); if (it.icon) k.icon(it.icon, x, y, r * 1.05, { at: at + 0.1, color: '@bg' }); else k.text('Number', String(i + 1), x, y + r * 0.04, r * 2, 1, r * 1.05, { at, enter: 'pop', color: '@bg', weight: 850 });
        if (down) { const tx = x + r + k.u * 4, tw = k.w - k.mx - tx; k.text('Step', it.name, tx, y - (it.words ? step * 0.12 : 0), tw, 1, Math.min(step * 0.24, k.u * 6.4), { align: 'left', at: at + 0.1, enter: 'left' }); if (it.words) k.text('Detail', it.words, tx, y + step * 0.17, tw, 2, Math.min(step * 0.15, k.u * 3.9), { align: 'left', at: at + 0.15, enter: 'left', color: '@muted', weight: 450 }); }
        else { const t = k.text('Step', it.name, x, y + r + k.u * 6, step * 0.92, 2, k.same(list.map((q) => q.name), step * 0.92, 2, k.u * 5.6), { at: at + 0.1, enter: 'up' }); if (it.words) k.text('Detail', it.words, x, y + r + k.u * 6 + t.height / 2 + k.u * 6, step * 0.84, 3, k.same(list.map((q) => q.words), step * 0.84, 3, k.u * 3.7, 450), { at: at + 0.15, enter: 'up', color: '@muted', weight: 450 }); } k.sound('pop', at, 0.25); }); return 0.4 + n * 0.7 + more;
    },
  },
  timeline: {
    label: 'Timeline', makes: 'moments along a line, as "1969: Moon landing"', needs: ['title', 'items'], takes: ['subtitle'], background: 'plain', example: { title: 'From steam to space', items: ['1804: First steam railway journey', '1903: First powered flight', '1961: First person in space', '1969: First steps on the Moon'] },
    build(k) {
      const top = k.head(), list = k.items(2).slice(0, 8), n = list.length, down = k.tall, a = down ? top + k.u * 4 : k.mx + k.u * 2, b = down ? k.h * 0.94 : k.w - k.mx - k.u * 2, cross = down ? k.mx + k.u * 3 : top + (k.h * 0.92 - top) / 2, step = (b - a) / n, total = 0.5 + n * 0.55;
      k.add('Line', newShape({ kind: 'line', width: down ? 0.01 : Math.round(b - a), height: down ? Math.round(b - a) : 0.01, fill: '', stroke: '@muted', strokeWidth: Math.max(3, Math.round(k.u * 0.5)) }), down ? cross : (a + b) / 2, down ? (a + b) / 2 : cross, { at: 0.3, enter: 'draw', seconds: total });
      list.forEach((it, i) => { const m = a + step * (i + 0.5), at = 0.4 + total * easeBack((i + 0.5) / n), up = i % 2 === 0; k.add('Dot', newShape({ kind: 'ellipse', width: Math.round(k.u * 3.4), height: Math.round(k.u * 3.4), fill: '@accent' }), down ? cross : m, down ? m : cross, { at, enter: 'pop' });
        if (down) { k.text('When', it.name, cross + k.u * 6, m - step * 0.16, k.w - k.mx - cross - k.u * 6, 1, Math.min(step * 0.27, k.u * 7), { align: 'left', at, enter: 'left', color: '@accent', weight: 850 }); k.text('What', it.words, cross + k.u * 6, m + step * 0.16, k.w - k.mx - cross - k.u * 6, 2, Math.min(step * 0.15, k.u * 4), { align: 'left', at: at + 0.1, enter: 'left', weight: 500 }); }
        else { const s = up ? -1 : 1, wide = Math.min(step * 1.85, k.w * 0.32), half = Math.min(m - k.mx * 0.5, k.w - k.mx * 0.5 - m), tw = Math.min(wide, half * 2); k.text('When', it.name, m, cross + s * k.u * (up ? 17 : 7.5), tw, 1, k.u * 6.6, { at, enter: up ? 'down' : 'up', color: '@accent', weight: 850 }); k.text('What', it.words, m, cross + s * k.u * (up ? 9 : 15.5), tw, 2, k.u * 3.7, { at: at + 0.1, enter: up ? 'down' : 'up', weight: 500 }); } k.sound('click', at, 0.3); }); return total + more;
    },
  },
  compare: {
    label: 'Compare', makes: 'two sides next to each other: before and after, us and them', needs: ['title', 'items'], takes: ['subtitle'], background: 'plain', example: { title: 'Before and after', items: ['Before (x): Six tools; Copy and paste; Lost files', 'After (check): One place; Everything linked; Always saved'] },
    build(k) { const top = k.head(), list = k.items(2).slice(0, 2), gap = k.u * 3, foot = k.h * 0.93, w = k.tall ? k.w - k.mx * 2 : (k.w - k.mx * 2 - gap) / 2, h = k.tall ? (foot - top - gap) / 2 : foot - top; list.forEach((it, i) => { const x = k.tall ? k.w / 2 : k.mx + w / 2 + i * (w + gap), y = k.tall ? top + h / 2 + i * (h + gap) : top + h / 2, at = 0.35 + i * 1.1, pad = Math.min(w, h) * 0.12, points = it.words.split(/\s*;\s*/).filter(Boolean).slice(0, 5), s = Math.min(h * 0.13, k.u * 6.4), step = Math.min((h - pad * 2 - s * 1.7) / Math.max(1, points.length), k.u * 11); k.panel('Side', x, y, w, h, { at, enter: i ? 'left' : k.tall ? 'left' : 'right', shadow: 0.2 }); k.text('Name', it.name, x - w / 2 + pad, y - h / 2 + pad + s * 0.6, w - pad * 2, 1, s, { align: 'left', at: at + 0.1, enter: 'up', weight: 800, color: i ? '@accent' : '@muted' }); points.forEach((t, n) => { const py = y - h / 2 + pad + s * 1.8 + step * (n + 0.5), q = Math.min(step * 0.42, k.u * 4.6); k.icon(it.icon || (i ? 'check' : 'x'), x - w / 2 + pad + q / 2, py, q, { at: at + 0.3 + n * 0.16, seconds: 0.4, color: i ? '@accent' : '@muted' }); k.text('Point', t, x - w / 2 + pad + q * 1.6, py, w - pad * 2 - q * 1.6, 2, Math.min(step * 0.36, k.u * 4.4), { align: 'left', at: at + 0.3 + n * 0.16, enter: 'up', weight: 550 }); }); k.sound('whoosh', at, 0.22); }); return 5.6; },
  },
  chart: {
    label: 'Chart', makes: 'a chart with a headline that says what it shows', needs: ['title', 'data'], takes: ['subtitle', 'chart', 'prefix', 'suffix', 'source', 'note', 'cues'], background: 'plain', example: { title: 'Sales *doubled* in a year', chart: 'columns', data: 'Season,Sales\nSpring,42\nSummer,55\nAutumn,61\nWinter,88', source: 'Example numbers' },
    build(k) {
      const top = k.head(), kind = k.a.chart ?? 'columns', h = k.h * 0.94 - top, w = k.w - k.mx * 2, c = newBlock('chart', { kind, data: k.a.data, title: '', prefix: k.a.prefix ?? '', suffix: k.a.suffix ?? '', source: k.a.source ?? '', width: Math.round(w), height: Math.round(Math.min(h, w * 1.25)), seconds: kind === 'race' ? 9 : 1.6 }), at = 0.4; k.add('Chart', c, k.w / 2, top + h / 2, { at }); let end = at + chartEnd(c) + 2.2;
      if (k.a.note) { const q = readItem(k.a.note), t = chartEnd(c) + 0.4; c.cues.push({ frame: Math.round(t * k.p.fps), do: 'highlight', target: q.name, text: '' }, { frame: Math.round((t + 0.15) * k.p.fps), do: 'note', target: q.name, text: q.words || q.name }); end = at + t + 2.6; k.sound('pop', at + t, 0.3); } return end;
    },
  },
  diagram: {
    label: 'Diagram', makes: 'boxes and arrows that explain how parts work together', needs: ['title', 'diagram'], takes: ['subtitle', 'flow', 'cues'], background: 'plain', example: { title: 'What happens when you press *Enter*', diagram: 'Browser (globe) -> Server (server): request\nServer -> Database (database): query\nServer -> Browser: page' },
    build(k) { const top = k.head(), h = k.h * 0.93 - top, n = k.a.diagram.split('\n').filter((x: string) => x.trim()).length, seconds = Math.min(6, 1 + n * 0.45); k.add('Diagram', newBlock('diagram', { source: k.a.diagram, flow: k.a.flow ?? 'auto', width: Math.round(k.w - k.mx * 2), height: Math.round(h), seconds }), k.w / 2, top + h / 2, { at: 0.35 }); return 0.4 + seconds + 2.6; },
  },
  code: {
    label: 'Code', makes: 'a code window with a headline', needs: ['title', 'code'], takes: ['subtitle', 'language', 'file', 'dark', 'cues'], background: 'grid', example: { title: 'One line does it', code: 'const total = items\n  .filter((item) => item.ready)\n  .reduce((sum, item) => sum + item.price, 0);', language: 'typescript', file: 'cart.ts' },
    build(k) { const top = k.head(), h = k.h * 0.92 - top, terminal = k.a.language === 'terminal', texts = [k.a.code, ...(k.a.cues ?? []).filter((q: any) => q.do === 'code').map((q: any) => String(q.text ?? ''))], size = codeSize(texts, k.w - k.mx * 2, h, !terminal), c = newBlock('code', { code: k.a.code, language: k.a.language ?? 'typescript', title: k.a.file ?? (terminal ? 'Terminal' : ''), typing: terminal, dark: k.a.dark ?? true, ...size }); k.add('Code', c, k.w / 2, top + h / 2, { at: 0.35, enter: 'up', shadow: 0.5 }); return 0.4 + Math.max(typingEnd(c), 1 + k.a.code.split('\n').length * 0.3) + more; },
  },
  formula: {
    label: 'Formula', makes: 'a formula written by hand, with what its letters mean', needs: ['tex'], takes: ['title', 'subtitle', 'items', 'cues'], background: 'plain', example: { title: 'Energy and mass are the *same thing*', tex: 'E = mc^2', items: ['E: energy', 'm: mass', 'c: the speed of light'] },
    build(k) { const top = k.head(), list = k.a.items ? k.items() : [], foot = k.h * 0.93, h = foot - top, fh = h * (list.length ? 0.55 : 0.8); k.add('Formula', newBlock('formula', { tex: k.a.tex, width: Math.round(k.w - k.mx * 2.4), height: Math.round(fh), size: Math.round(Math.min(k.u * 20, fh * 0.5)) }), k.w / 2, top + fh / 2, { at: 0.4 }); const per = k.tall ? 1 : Math.min(4, list.length), rows = Math.ceil(list.length / per) || 1, step = (h - fh) / rows, cw = (k.w - k.mx * 2) / per, say = (it: Item) => (it.words ? `*${it.name}*  ${it.words}` : it.name), size = k.same(list.map(say), cw * 0.94, 1, Math.min(k.u * 4.6, step * 0.5), 550); list.forEach((it, i) => k.text('Meaning', say(it), k.mx + cw * ((i % per) + 0.5), top + fh + step * (Math.floor(i / per) + 0.45), cw * 0.94, 1, size, { at: 1.8 + i * 0.3, enter: 'up', weight: 550 })); return 4.4 + list.length * 0.4; },
  },
  plot: {
    label: 'Curves', makes: 'curves of functions on axes', needs: ['title', 'functions'], takes: ['subtitle', 'x_range', 'y_range', 'cues'], background: 'plain', example: { title: 'A wave and its *slope*', functions: 'sin(x) : sine\ncos(x) : its slope', x_range: [-6.5, 6.5] },
    build(k) { const top = k.head(), h = k.h * 0.92 - top - k.u * 2; k.add('Plot', newBlock('plot', { functions: k.a.functions, ...(k.a.x_range && { x: k.a.x_range }), ...(k.a.y_range && { y: k.a.y_range }), width: Math.round(k.w - k.mx * 2), height: Math.round(Math.min(h, (k.w - k.mx * 2) * 1.1)) } as never), k.w / 2, top + h / 2 + k.u, { at: 0.35 }); return 5; },
  },
  screen: {
    label: 'App demo', makes: 'an app screen in a device that a pointer uses', needs: ['screen'], takes: ['title', 'subtitle', 'device', 'url', 'dark', 'cues'], background: 'flow', example: { title: 'Turn on alerts in *two taps*', screen: 'brand: Acme\nnav: Home (house) | Settings (settings)\ntitle: Good morning, Ada\nstats: Revenue = $48,200 (+12%) | Orders = 1,204 (+3%) | Refunds = 18\nchart: Orders = 12,18,15,22,27,31,38\npage: Settings\ntitle: Settings\ntoggle: Email alerts = off\ntoggle: Weekly summary = on\nbutton: Save', url: 'app.acme.com', cues: [{ at: 1.8, do: 'tap', target: 'Settings' }, { at: 3.4, do: 'tap', target: 'Email alerts' }, { at: 4.8, do: 'tap', target: 'Save' }, { at: 5, do: 'toast', text: 'Settings saved' }] },
    build(k) {
      const top = k.a.title ? k.head() : k.h * 0.06, d = k.a.device ?? (k.tall ? 'phone' : 'browser'), h = k.h * 0.95 - top, s = deviceSize(d, k.w - k.mx * 1.6, h); k.add('Screen', newBlock('screen', { device: d, source: k.a.screen, url: k.a.url ?? '', dark: k.a.dark ?? false, ...s }), k.w / 2, top + h / 2, { at: 0.3, enter: 'up', shadow: 0.5, seconds: 0.8 });
      for (const q of k.a.cues ?? []) if (q.do === 'tap') k.sound('click', q.at, 0.5); const last = Math.max(0, ...(k.a.cues ?? []).map((q: any) => q.at + (q.do === 'type' ? String(q.text ?? '').length / 15 : 0))); return Math.max(4.5, last + 3);
    },
  },
  feature: {
    label: 'Feature', makes: 'a few words beside an app screen or an icon, for promos', needs: ['title'], takes: ['subtitle', 'icon', 'screen', 'device', 'url', 'dark', 'cues'], background: 'flow', example: { title: 'Everything in *one place*', subtitle: 'Notes, files and people, without the hunting', screen: 'title: Today\nlist: Plan the launch (rocket) = 9:00 | Call Sam (phone) = 11:30 | Ship it (package) = 16:00\nbutton: Add', device: 'phone' },
    build(k) {
      const side = !!(k.a.screen || k.a.icon), tw = k.tall ? k.w - k.mx * 2 : side ? k.w * 0.42 : k.w - k.mx * 2, x = k.tall || !side ? k.w / 2 : k.mx, y = k.tall ? k.h * 0.16 : k.h / 2, align = k.tall || !side ? 'center' as const : 'left' as const, t = k.fit(k.a.title, tw, 3, k.u * (k.tall ? 11 : 10), 850), th = t.rows * t.size * 1.2, sub = k.a.subtitle ? k.u * 10 : 0, ty = k.tall ? y : y - sub / 2;
      k.text('Title', k.a.title, x, ty, tw, 3, k.u * (k.tall ? 11 : 10), { align, weight: 850, effect: 'words' }); if (k.a.subtitle) k.text('Subtitle', k.a.subtitle, x, ty + th / 2 + k.u * 6, tw, 3, k.u * 4, { align, at: 0.5, enter: 'up', color: '@muted', weight: 500 });
      const bx = k.tall ? k.w / 2 : k.w * 0.74, bw = k.tall ? k.w - k.mx * 2 : k.w * 0.4, from = k.tall ? y + th / 2 + sub + k.u * 6 : k.h * 0.07, bh = k.h * (k.tall ? 0.95 : 0.93) - from, by = from + bh / 2;
      if (k.a.screen) { const d = k.a.device ?? 'phone', big = d === 'phone' && !k.tall, s = deviceSize(d, bw, big ? k.h * 1.35 : bh); k.add('Screen', newBlock('screen', { device: d, source: k.a.screen, url: k.a.url ?? '', dark: k.a.dark ?? false, follow: false, ...s }), bx, big ? k.h * 0.1 + s.height / 2 : by, { at: 0.25, enter: 'left', shadow: 0.55, loop: 'float', seconds: 0.8 }); for (const q of k.a.cues ?? []) if (q.do === 'tap') k.sound('click', q.at, 0.45); }
      else if (k.a.icon) { const r = Math.min(bw, bh) * 0.8; k.add('Disc', newShape({ kind: 'ellipse', width: Math.round(r), height: Math.round(r), fill: '@accent', fill2: '@accent2' }), bx, by, { at: 0.2, enter: 'pop', shadow: 0.4 }); k.icon(k.a.icon, bx, by, r * 0.5, { at: 0.4, color: '@bg' }); }
      k.sound('whoosh', 0.1, 0.28); return Math.max(4.2, ...(k.a.cues ?? []).map((q: any) => q.at + 2));
    },
  },
  logo: {
    label: 'Logo', makes: 'a mark and a name that come together', needs: ['title'], takes: ['subtitle', 'icon'], background: 'plain', example: { title: 'Acme', subtitle: 'Make it move', icon: 'rocket' },
    build(k) {
      const m = k.u * 24, y = k.h / 2 - k.u * (k.a.subtitle ? 9 : 6); k.add('Rings', { type: 'prop', kind: 'rings', width: Math.round(m * 3.4), height: Math.round(m * 3.4), colors: [], seed: 1, speed: 1 }, k.w / 2, y, { at: 0.5, enter: 'fade' }); k.add('Mark', newShape({ kind: 'rect', width: Math.round(m), height: Math.round(m), radius: Math.round(m * 0.28), fill: '@accent', fill2: '@accent2' }), k.w / 2, y, { enter: 'spin', seconds: 0.9, shadow: 0.4 });
      k.icon(k.a.icon || 'sparkles', k.w / 2, y, m * 0.56, { at: 0.5, color: '@bg' }); k.text('Title', k.a.title, k.w / 2, y + m / 2 + k.u * 11, k.w - k.mx * 2, 1, k.u * 13, { at: 0.75, weight: 850, effect: 'letters' }); if (k.a.subtitle) k.text('Subtitle', k.a.subtitle, k.w / 2, y + m / 2 + k.u * 21.5, k.w - k.mx * 2, 1, k.u * 4.6, { at: 1.3, enter: 'up', color: '@muted', weight: 500 }); k.sound('whoosh', 0, 0.35); k.sound('chime', 0.6, 0.3); return 3.8;
    },
  },
  end: {
    label: 'End card', makes: 'a closing call to action', needs: ['title'], takes: ['subtitle', 'icon'], background: 'flow', example: { title: 'Try it *today*', subtitle: 'acme.example' },
    build(k) {
      const y = k.h / 2 - k.u * (k.a.subtitle ? 7 : 0) + (k.a.icon ? k.u * 6 : 0), t = k.text('Title', k.a.title, k.w / 2, y, k.w - k.mx * 2, k.tall ? 4 : 2, k.u * 14, { weight: 850, effect: 'words' }); if (k.a.icon) k.icon(k.a.icon, k.w / 2, y - t.height / 2 - k.u * 9, k.u * 13);
      if (k.a.subtitle) { const f = k.fit(k.a.subtitle, k.w - k.mx * 3, 1, k.u * 5), w = Math.min(k.w - k.mx * 1.6, guessWidth(k.a.subtitle, f.size, 700, k.font) + k.u * 11), by = y + t.height / 2 + k.u * 9; k.panel('Button', k.w / 2, by, w, f.size * 2.4, { at: 0.6, enter: 'pop', fill: '@accent', radius: f.size * 1.2, loop: 'pulse' }); k.text('Subtitle', k.a.subtitle, k.w / 2, by + f.size * 0.05, w, 1, f.size, { at: 0.65, enter: 'fade', color: '@bg', weight: 700 }); }
      k.add('Confetti', { type: 'prop', kind: 'burst', width: Math.round(k.w * 1.1), height: Math.round(k.h * 1.1), colors: [], seed: 3, speed: 1 }, k.w / 2, y, { at: 0.6 }); k.sound('whoosh', 0); k.sound('chime', 0.6, 0.4); return 4;
    },
  },
};
const easeBack = (x: number) => x * 0.86;

/** Build a template's scene and put it in the film. */
export async function addTemplate(store: Store, a: any, cues: (c: Content, list: any[], start: number, fps: number) => Cue[], ready: (c: Content) => Promise<Content>): Promise<ToolResult> {
  const p = store.project, t = TEMPLATES[a.template], missing = t.needs.filter((n) => a[n] == null || a[n] === '' || (Array.isArray(a[n]) && !a[n].length)); if (missing.length) fail(`The ${a.template} template needs ${missing.join(' and ')}.`);
  const common = ['template', 'say', 'seconds', 'background', 'color', 'transition', 'transition_seconds', 'sounds', 'name', 'position'], extra = Object.keys(a).filter((k) => a[k] != null && !common.includes(k) && !t.needs.includes(k) && !t.takes.includes(k)); if (extra.length) fail(`The ${a.template} template has no ${extra.join(', ')}. It takes: ${[...t.needs, ...t.takes].join(', ')}`);
  const k = new Kit(p, a), length = t.build(k), back = a.background ?? (p.scenes.some((s) => s.layers.some((l) => l.content.type === 'character')) ? 'plain' : t.background);
  if (back !== 'plain') { const [w, h] = PROPS[back].size, z = Math.max(p.width / w, p.height / h) * 1.04; k.layers.unshift(newLayer('Background', { type: 'prop', kind: back, width: Math.round(w * z), height: Math.round(h * z), colors: a.color ? [a.color] : [], seed: 1 + (p.scenes.length % 5), speed: 1 }, p.width / 2, p.height / 2)); }
  for (const l of k.layers) { if ('cues' in l.content && a.cues) l.content = { ...l.content, cues: [...l.content.cues, ...cues(l.content, a.cues, l.start, p.fps)].sort((x, y) => x.frame - y.frame) } as Content; l.content = await ready(l.content); }
  const line = a.say ? speechSeconds(a.say) + 0.9 : 0, last = Math.max(0, ...(a.cues ?? []).map((q: any) => q.at + 2)), seconds = Math.max(line, a.seconds ?? Math.max(length, last)), type = (a.transition ?? (p.scenes.some((s) => s.layers.length) ? 'crossfade' : 'cut')) as TransitionType;
  const scene: Scene = newScene(p, { name: a.name || String(a.title ?? t.label).replaceAll('*', '').slice(0, 40), duration: Math.max(2, Math.round(seconds * p.fps)), background: a.color || (p.theme ? '@bg' : '#ffffff'), note: `${t.label}${a.say ? `. ${a.say}` : ''}`, transition: { type, frames: type === 'cut' ? 0 : Math.round((a.transition_seconds ?? 0.4) * p.fps) }, layers: k.layers });
  const clips = [...(a.sounds === false ? [] : k.sounds.filter((s) => s.at < seconds).map((s) => newClip({ name: s.effect, track: 'sfx', sceneId: scene.id, start: Math.round(s.at * p.fps), duration: Math.round(p.fps * (s.effect === 'chime' ? 1.8 : s.effect === 'whoosh' ? 0.7 : 0.2)), volume: s.volume, source: { type: 'sfx', name: s.effect, seed: 1 } }))), ...(a.say ? [newClip({ name: `Narrator: ${a.say.slice(0, 30)}`, track: 'dialogue', sceneId: scene.id, start: Math.round(0.4 * p.fps), duration: Math.round(speechSeconds(a.say) * p.fps), source: { type: 'silent' }, text: a.say, mouth: mouthFromText(a.say, speechSeconds(a.say)) })] : [])];
  const blank = p.scenes.length === 1 && !p.scenes[0].layers.length && !p.scenes[0].note && !p.audio.length;
  store.update(`Add scene ${scene.name}`, (d) => { if (blank) { scene.transition = { type: 'cut', frames: 0 }; d.scenes = [scene as Draft<Scene>]; } else d.scenes.splice(a.position ? a.position - 1 : d.scenes.length, 0, scene as Draft<Scene>); d.audio.push(...clips); });
  return json({ scene: scene.name, id: scene.id, number: store.project.scenes.findIndex((s) => s.id === scene.id) + 1, seconds: Math.round((scene.duration / p.fps) * 100) / 100, layers: scene.layers.map((l) => l.name) });
}

import { layerCorners } from './render.ts';
import { spans } from './film.ts';
import { contrast, paint, rgb } from './motion/theme.ts';
import type { Content, Project, Theme } from './types.ts';

/** What a client's brand book says, as far as a machine can hold a film to it. */
export interface Brand {
  name: string;
  colors: { name: string; value: string }[];
  /** Letters that may be used: the studio's own by name, or letters brought along (`font-` and the material's id). None means any. */
  fonts: string[];
  /** Words that must never be written or spoken, and words that have to be on the screen at some moment. */
  avoid: string[]; always: string[];
  logo?: { assetId: string; /** At least so many seconds, at least so wide in parts of the picture, with so much of its height free around it. */ seconds: number; least: number; clear: number };
}
export interface BrandFault { scene: number | null; layer?: string; what: 'colour' | 'letters' | 'words' | 'logo' | 'contrast'; text: string }

/** How far two colours are apart to the eye (OKLab, times 100). Below 3 they pass for the same. */
export function apart(a: string, b: string): number {
  const lab = (c: string) => { const v = rgb(c); if (!v) return null; const [r, g, q] = v.map((x) => { const y = x / 255; return y <= 0.04045 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4; }), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459945 * q), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * q), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * q); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
  const x = lab(a), y = lab(b); return x && y ? Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100 : 0;
}
/** Colours that belong to letters, shapes and graphics. What is drawn or painted, such as a person's skin, is not the brand's business. */
function colorsOf(c: Content): string[] {
  switch (c.type) { case 'text': return [c.color, c.outline, c.accent ?? '']; case 'number': case 'icon': case 'formula': return [c.color]; case 'shape': return [c.fill, c.fill2 ?? '', c.stroke]; case 'chart': case 'plot': case 'diagram': return c.colors; default: return []; }
}
const wordsOf = (c: Content): string => (c.type === 'text' ? (c.accent ? c.text.replaceAll('*', '') : c.text) : c.type === 'chart' ? `${c.title} ${c.source}` : c.type === 'diagram' || c.type === 'screen' ? c.source : c.type === 'code' ? c.title : '');
const has = (text: string, word: string) => { const t = text.toLowerCase(), w = word.trim().toLowerCase(); if (!w) return false; for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) if (!/[\p{L}\p{N}]/u.test(t[i - 1] ?? ' ') && !/[\p{L}\p{N}]/u.test(t[i + w.length] ?? ' ')) return true; return false; };

/** Hold a film against its brand. White, black and see-through are always allowed. */
export function brandFaults(p: Project, b = p.brand): BrandFault[] {
  if (!b) return []; const out: BrandFault[] = [], seen = new Set<string>(), fine = ['#ffffff', '#000000', ...b.colors.map((c) => c.value)], say = (f: BrandFault, key = `${f.scene}|${f.text}`) => { if (!seen.has(key)) { seen.add(key); out.push(f); } };
  const off = (c: string) => { const v = c && paint(p.theme, c); if (!v || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)) return null; const plain = v.slice(0, 7); return fine.some((x) => apart(plain, x) < 3) ? null : plain; };
  const near = (c: string) => [...b.colors].sort((x, y) => apart(c, x.value) - apart(c, y.value))[0];
  p.scenes.forEach((s, i) => {
    if (b.colors.length) { const c = off(s.background); if (c && !s.layers.some((l) => ['image', 'video', 'prop'].includes(l.content.type))) say({ scene: i + 1, what: 'colour', text: `The paper is ${c}, which is not one of the brand’s colours; ${near(c).name} (${near(c).value}) is nearest` }); }
    for (const l of s.layers.filter((x) => x.visible)) {
      if (b.colors.length) for (const c of colorsOf(l.content)) { const v = off(c); if (v) say({ scene: i + 1, layer: l.id, what: 'colour', text: `${l.name} uses ${v}, which is not one of the brand’s colours; ${near(v).name} (${near(v).value}) is nearest` }); }
      if (b.fonts.length && 'font' in l.content && !b.fonts.includes(l.content.font)) say({ scene: i + 1, layer: l.id, what: 'letters', text: `${l.name} is set in ${l.content.font}, which the brand does not use` });
      const words = wordsOf(l.content); for (const w of b.avoid) if (has(words, w)) say({ scene: i + 1, layer: l.id, what: 'words', text: `${l.name} says “${w}”, which the brand does not say` });
      if (l.content.type === 'text' && !l.content.outline && s.layers.every((x) => !['image', 'video', 'prop', 'shape'].includes(x.content.type)) && /^#[0-9a-f]{6}$/i.test(paint(p.theme, l.content.color))) { const k = contrast(paint(p.theme, l.content.color), paint(p.theme, s.background)); if (k < 3) say({ scene: i + 1, layer: l.id, what: 'contrast', text: `${l.name} is hard to read on its paper (${k.toFixed(1)} to 1; 3 to 1 is the least for large letters)` }); }
    }
  });
  if (b.fonts.length && p.theme && !b.fonts.includes(p.theme.font) && p.scenes.some((s) => s.layers.some((l) => ['chart', 'plot', 'diagram', 'screen'].includes(l.content.type)))) say({ scene: null, what: 'letters', text: `The theme’s letters are ${p.theme.font}, which the brand does not use` });
  for (const c of p.audio) for (const w of b.avoid) if (c.track === 'dialogue' && has(c.text, w)) { const i = p.scenes.findIndex((s) => s.id === c.sceneId); say({ scene: i < 0 ? null : i + 1, what: 'words', text: `A line says “${w}”, which the brand does not say` }); }
  const all = p.scenes.flatMap((s) => s.layers.filter((l) => l.visible).map((l) => wordsOf(l.content))).join('\n'); for (const w of b.always) if (!has(all, w)) say({ scene: null, what: 'words', text: `“${w}” has to be on the screen, and it is not` });
  if (b.logo) {
    let frames = 0, small = 0, tight: string | null = null; const at = spans(p);
    p.scenes.forEach((s, i) => { for (const l of s.layers) if (l.visible && l.content.type === 'image' && l.content.assetId === b.logo!.assetId) {
      const from = l.start, to = Math.min(s.duration, l.end ?? s.duration), mid = Math.floor((from + to) / 2), box = (x: typeof l) => { const c = layerCorners(p, s, x, mid); if (!c) return null; const q = c.map((z) => z[0]), r = c.map((z) => z[1]); return { l: Math.min(...q), r: Math.max(...q), t: Math.min(...r), b: Math.max(...r) }; }, me = box(l); if (!me || me.r < 0 || me.l > p.width) continue; frames += Math.max(0, to - from - (at[i + 1] ? Math.max(0, at[i].end - at[i + 1].start) : 0)); if (me.r - me.l < b.logo!.least * p.width * 0.995) small = Math.max(small, (me.r - me.l) / p.width);
      const free = (me.b - me.t) * b.logo!.clear; if (Math.min(me.l, me.t, p.width - me.r, p.height - me.b) < free * 0.98) tight = `the edge of the picture in scene ${i + 1}`;
      for (const o of s.layers) if (o !== l && o.visible && ['text', 'icon', 'number', 'image'].includes(o.content.type) && mid >= o.start && mid < (o.end ?? s.duration)) { const q = box(o); if (q && q.r - q.l < p.width * 0.9 && q.l < me.r + free && q.r > me.l - free && q.t < me.b + free && q.b > me.t - free) tight = `${o.name} in scene ${i + 1}`; }
    } });
    if (!frames) say({ scene: null, what: 'logo', text: 'The logo is never seen' }); else if (frames < b.logo.seconds * p.fps) say({ scene: null, what: 'logo', text: `The logo is seen for ${(frames / p.fps).toFixed(1)} seconds; the brand asks for ${b.logo.seconds}` });
    if (small) say({ scene: null, what: 'logo', text: `The logo is ${Math.round(small * 100)}% of the picture’s width; the brand asks for ${Math.round(b.logo.least * 100)}%` }); if (tight) say({ scene: null, what: 'logo', text: `The logo stands too close to ${tight}` });
  }
  return out;
}
/** A theme from the brand's colours: the most readable pair for words and paper, and the strongest two for what shall stand out. */
export function brandTheme(b: Brand, base: Theme): Theme {
  const all = b.colors.map((c) => c.value); if (!all.length) return { ...base, name: b.name.slice(0, 60), ...(b.fonts[0] && { font: b.fonts[0] }) }; const pool = [...new Set([...all, '#ffffff', '#111111'])], strength = (c: string) => { const [r, g, q] = rgb(c)!; return Math.max(r, g, q) - Math.min(r, g, q); };
  // The paper is the lightest of theirs, or white when none of theirs is light.
  const light = [...all].sort((x, y) => contrast(y, '#000000') - contrast(x, '#000000'))[0], bg = contrast(light, '#000000') > 14 ? light : '#ffffff', text = [...pool].sort((x, y) => contrast(y, bg) - contrast(x, bg))[0], strong = all.filter((c) => c !== bg && c !== text).sort((x, y) => strength(y) - strength(x)), readable = strong.filter((c) => contrast(c, bg) >= 3), accent = readable[0] ?? strong[0] ?? text, accent2 = strong.find((c) => c !== accent && apart(c, accent) > 12) ?? accent;
  const palette = [...strong, ...base.palette].filter((c, i, a) => a.indexOf(c) === i).slice(0, 8); return { name: b.name.slice(0, 60), bg, surface: bg, text, muted: text, accent, accent2, font: b.fonts[0] ?? base.font, palette };
}
/** Bring every colour and letter that is off the brand to the nearest one that is on it. Says how many were changed. */
export function mend(p: Project, b = p.brand): number {
  if (!b) return 0; let n = 0; const fine = ['#ffffff', '#000000', ...b.colors.map((c) => c.value)], to = (c: string) => { const v = c && paint(p.theme, c); if (!v || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v) || fine.some((x) => apart(v.slice(0, 7), x) < 3)) return c; n++; return [...fine].sort((x, y) => apart(v, x) - apart(v, y))[0] + v.slice(7); };
  for (const s of p.scenes) { if (b.colors.length && !s.layers.some((l) => ['image', 'video', 'prop'].includes(l.content.type))) s.background = to(s.background); for (const l of s.layers) { const c = l.content; if (b.fonts.length && 'font' in c && !b.fonts.includes(c.font)) { c.font = b.fonts[0]; n++; } if (!b.colors.length) continue; if (c.type === 'text') { c.color = to(c.color); c.outline = to(c.outline); if (c.accent) c.accent = to(c.accent); } else if (c.type === 'number' || c.type === 'icon' || c.type === 'formula') c.color = to(c.color); else if (c.type === 'shape') { c.fill = to(c.fill); c.stroke = to(c.stroke); if (c.fill2) c.fill2 = to(c.fill2); } else if (c.type === 'chart' || c.type === 'plot' || c.type === 'diagram') c.colors = c.colors.map(to); } }
  return n;
}

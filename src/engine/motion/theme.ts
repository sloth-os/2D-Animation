import { lerp } from '../anim.ts';
import type { Content, Pot, Project, Scene, Theme } from '../types.ts';

/** Orders of eight hues that neighbours can be told apart in, also by colour-blind viewers. Checked against each theme's paper. */
const LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

const theme = (name: string, bg: string, surface: string, text: string, muted: string, accent: string, accent2: string, font: string, palette: string[]): Theme => ({ name, bg, surface, text, muted, accent, accent2, font, palette });
export const THEMES: Record<string, Theme> = {
  clean: theme('clean', '#ffffff', '#f1f4f9', '#141a26', '#5b6475', '#257de0', '#f47230', 'sans', LIGHT),
  midnight: theme('midnight', '#0b1020', '#182138', '#f3f6ff', '#a0abc8', '#5aa2ff', '#ff8a4c', 'sans', DARK),
  paper: theme('paper', '#f8f2e6', '#fffbf2', '#2b2620', '#6d6456', '#c2491f', '#1f6f78', 'serif', LIGHT),
  mono: theme('mono', '#101012', '#1e1e22', '#fafafa', '#a3a3ab', '#ffd60a', '#ffffff', 'sans', DARK),
  sunrise: theme('sunrise', '#fff5ee', '#ffffff', '#2d1b2e', '#7a6276', '#e0433f', '#6a4ce2', 'rounded', LIGHT),
  mint: theme('mint', '#f0faf5', '#ffffff', '#12302a', '#527067', '#00805f', '#f47230', 'rounded', LIGHT),
  blueprint: theme('blueprint', '#0d2b52', '#14396b', '#eef6ff', '#a9c8ea', '#ffd166', '#6fd3ff', 'mono', DARK),
  grape: theme('grape', '#160f2e', '#271c4d', '#f7f3ff', '#b3a6d6', '#b58cff', '#ff7ac6', 'rounded', DARK),
};
export const COLOR_NAMES = ['bg', 'surface', 'text', 'muted', 'accent', 'accent2', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'] as const;

/** The colours and letters a block draws with. */
export interface Look extends Theme { grid: string; dark: boolean }

export function rgb(color: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
export function luminance(color: string): number {
  const c = rgb(color);
  if (!c) return 1;
  const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** One colour part of the way to another. Only for #rrggbb; anything else switches halfway. */
export function mix(a: string, b: string, k: number): string {
  const x = rgb(a), y = rgb(b);
  return x && y ? '#' + x.map((v, i) => Math.round(lerp(v, y[i], k)).toString(16).padStart(2, '0')).join('') : k < 0.5 ? a : b;
}
export const alpha = (color: string, k: number) => { const c = rgb(color); return c ? `rgba(${c.join(',')},${k})` : color; };
export const inkOn = (fill: string) => (contrast(fill, '#ffffff') >= 3 ? '#ffffff' : '#16181d');

/** What a colour such as @accent stands for. Plain colours come back unchanged. */
export function paint(theme: Theme | undefined, color: string): string {
  if (color[0] !== '@') return color;
  const t = theme ?? THEMES.clean, name = color.slice(1), n = /^c([1-8])$/.exec(name);
  if (n) return t.palette[(Number(n[1]) - 1) % Math.max(1, t.palette.length)] ?? t.accent;
  const v = (t as unknown as Record<string, unknown>)[name];
  return typeof v === 'string' && v[0] === '#' ? v : t.accent;
}
const looks = new WeakMap<object, Map<string, Look>>(), none = {};
/** The film's theme, with inks that can be read on the scene's own paper. */
export function lookFor(project: Pick<Project, 'theme'>, scene: Pick<Scene, 'background'>): Look {
  const own = project.theme, key = own ?? none, bg = paint(own, scene.background);
  let known = looks.get(key);
  if (!known) looks.set(key, known = new Map());
  let look = known.get(bg);
  if (!look) {
    const dark = luminance(bg) < 0.22, base = own ?? (dark ? THEMES.midnight : THEMES.clean), fits = contrast(base.text, bg) >= 4.5, ink = fits ? base : dark ? THEMES.midnight : THEMES.clean;
    look = { ...base, bg, text: ink.text, muted: ink.muted, surface: own && fits ? base.surface : mix(bg, dark ? '#ffffff' : '#000000', dark ? 0.1 : 0.05), palette: fits ? base.palette : dark ? DARK : LIGHT, grid: mix(bg, ink.text, 0.16), dark };
    if (known.size > 40) known.clear();
    known.set(bg, look);
  }
  return look;
}

/** What the colours of a scene stand for: plain ones themselves, @accent and the like the theme's, and @pot_… what is in that pot, in the light of this scene. */
export type Mix = (color: string) => string;
const mixers = new WeakMap<object, { theme: Theme | undefined; pots: Pot[] | undefined; light: Scene['light']; mix: Mix }[]>();
export function mixer(project: Pick<Project, 'theme' | 'pots'>, scene?: Pick<Scene, 'light'>): Mix {
  const { theme, pots } = project, light = scene?.light, key = light ?? pots ?? theme ?? none, list = mixers.get(key) ?? [], known = list.find((x) => x.theme === theme && x.pots === pots && x.light === light); if (known) return known.mix;
  const held = new Map(pots?.map((q) => [`@${q.id}`, light?.[q.id] || q.color])), mix: Mix = (color) => (color[0] !== '@' ? color : held.get(color) ?? (color.startsWith('@pot_') ? '#888888' : paint(theme, color)));
  mixers.set(key, [...list.slice(-6), { theme, pots, light, mix }]); return mix;
}
const COLOR_KEYS = ['color', 'fill', 'fill2', 'stroke', 'outline', 'accent'] as const;
const painted = new WeakMap<object, { mix: Mix; out: Content }>();
/** The content with every theme colour and every pot looked up. */
export function themed(content: Content, mix: Mix): Content {
  const known = painted.get(content);
  if (known && known.mix === mix) return known.out;
  const c = content as unknown as Record<string, unknown>, change: Record<string, unknown> = {};
  for (const k of COLOR_KEYS) if (typeof c[k] === 'string' && (c[k] as string)[0] === '@') change[k] = mix(c[k] as string);
  if (Array.isArray(c.colors) && c.colors.some((x) => typeof x === 'string' && x[0] === '@')) change.colors = c.colors.map((x: string) => mix(x));
  const out = Object.keys(change).length ? ({ ...c, ...change } as unknown as Content) : content;
  painted.set(content, { mix, out });
  return out;
}

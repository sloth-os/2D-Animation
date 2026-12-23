import type { Draft } from 'immer';
import { newBlock, newLayer } from '../engine/defaults.ts';
import { blockProblem, cueProblem } from '../engine/motion/block.ts';
import { CUES, isCued } from '../engine/motion/cues.ts';
import { LOOP_NAMES, MOVE_NAMES } from '../engine/motion/enter.ts';
import { ICONS, iconName } from '../engine/motion/icon.ts';
import { PARTS, screenTargets } from '../engine/motion/screen.ts';
import { typesetAll } from '../engine/motion/tex.ts';
import { THEMES } from '../engine/motion/theme.ts';
import { CHARTS, DEVICES, FLOWS, LANGUAGES, type Content, type Cue, type Project, type Scene, type Theme } from '../engine/types.ts';
import type { Store } from '../state/store.ts';
import { fail, findLayer, findScene, inLayer, insert, json, PLACE, SCENE, setMotion, tool, type Tool, type ToolResult } from './film-tools.ts';
import { S } from './schema.ts';
import { codeSize, deviceSize } from './sizes.ts';
import { addTemplate, TEMPLATE_FIELDS, TEMPLATES } from './templates.ts';

const CUE = S.obj({ at: S.num('Seconds from the start of the scene', 0), do: S.str('What happens; see list_motion'), target: S.str(), text: S.str() }, ['at', 'do']);
export const CUE_LIST = S.list(CUE, 'What happens inside it over time. The verbs, targets and texts for each kind are in list_motion');
const SIZE = { width: S.num(undefined, 1, 20000), height: S.num(undefined, 1, 20000) };
const COLORS = S.list(S.color(), 'Own colours in order; "" keeps the theme’s');
const FIELDS = {
  data: S.str('A CSV table: the first row names the columns, the first column names the rows'), chart: S.one(CHARTS), title: S.str(), source: S.str('Where the numbers come from, in small print'), prefix: S.str('Before each number, such as $'), suffix: S.str('After each number, such as %'), values: S.bool('Write the numbers on the bars'), colors: COLORS, seconds: S.num('How long it takes to build up', 0, 600),
  functions: S.str('One curve a line, "sin(a x) : wave", and numbers that can change, "a = 2". x is across, t is seconds'), x_range: S.list(S.num(), 'From and to', 2), y_range: S.list(S.num(), 'From and to. Fitted to the curves by default', 2),
  diagram: S.str('One arrow a line: "Browser (globe) -> Server (server): request". --> is dashed, <-> both ways, -- no head. "Server (server) | small words" describes a box'), flow: S.one(FLOWS, 'Which way it runs'),
  code: S.str(), language: S.one(LANGUAGES, 'terminal types the lines that start with "$ " and prints the rest'), file: S.str('The file name on the window'), size: S.num('Letter height in pixels', 4, 400), lines: S.bool('Line numbers'), typing: S.bool('Type it out'), dark: S.bool(),
  tex: S.str('The formula in LaTeX'), color: S.color(), writing: S.bool('Write it by hand as it appears. Default true'),
  screen: S.str(`The app’s pages, one part a line. Parts: ${Object.keys(PARTS).join(', ')}. list_motion shows how each is written`), device: S.one(DEVICES), url: S.str('Address or window title'), follow: S.bool('Go closer to taps and typing by itself. Default true'),
};
type FieldName = keyof typeof FIELDS;
const pick = (...names: FieldName[]) => Object.fromEntries(names.map((n) => [n, FIELDS[n]]));
/** Which tool fields each block has, and what they are called in the film. */
const OWN: Record<string, Partial<Record<FieldName, string>>> = {
  chart: { data: 'data', chart: 'kind', title: 'title', source: 'source', prefix: 'prefix', suffix: 'suffix', values: 'values', colors: 'colors', seconds: 'seconds' },
  plot: { functions: 'functions', x_range: 'x', y_range: 'y', colors: 'colors', seconds: 'seconds' },
  diagram: { diagram: 'source', flow: 'flow', colors: 'colors', seconds: 'seconds' },
  code: { code: 'code', language: 'language', file: 'title', size: 'size', lines: 'lines', typing: 'typing', dark: 'dark' },
  formula: { tex: 'tex', size: 'size', color: 'color', writing: 'writing' },
  screen: { screen: 'source', device: 'device', url: 'url', dark: 'dark', follow: 'follow' },
};
const taken = (type: string, a: any) => Object.fromEntries(Object.entries(OWN[type]).filter(([from]) => a[from] != null).map(([from, to]) => [to, a[from]]));

/** Cues in scene time turned into the layer's own frames, each one checked against what the block holds. */
export function readCues(c: Content, list: { at: number; do: string; target?: string; text?: string }[], start: number, fps: number): Cue[] {
  if (!isCued(c)) return list.length ? fail('Only charts, plots, diagrams, code, formulas and screens have cues.') : [];
  const cues = list.map((q) => ({ frame: Math.max(0, Math.round(q.at * fps) - start), do: q.do, target: q.target ?? '', text: q.text ?? '' })).sort((x, y) => x.frame - y.frame), whole = { ...c, cues } as Content;
  for (const q of cues) { const why = cueProblem(whole, q); if (why) fail(`The cue "${q.do}" at ${Math.round(((q.frame + start) / fps) * 100) / 100}s does nothing: ${why}.`); }
  return cues;
}
async function ready<T extends Content>(c: T): Promise<T> {
  const why = blockProblem(c); if (why) fail(`Not done: ${why}.`);
  return c.type === 'formula' ? { ...c, set: await typesetAll(c) } : c;
}
/** Put a new block in a scene, checked and ready to draw. */
async function addBlock(store: Store, a: any, name: string, make: (p: Project, s: Scene) => Content, label: string): Promise<ToolResult> {
  const p = store.project, s = findScene(p, a.scene), start = Math.round((a.start ?? 0) * p.fps); let c = make(p, s);
  if (a.width != null && 'width' in c) c.width = a.width; if (a.height != null && 'height' in c) c.height = a.height;
  if (a.cues) c = { ...c, cues: readCues(c, a.cues, start, p.fps) } as Content;
  c = await ready(c);
  const layer = newLayer(name, c, a.x ?? p.width / 2, a.y ?? p.height / 2), out = insert(store, s.id, layer, a, label), late = (a.cues ?? []).filter((q: any) => q.at * p.fps >= s.duration);
  return late.length ? json({ ...JSON.parse(out.text), warning: `${late.length} cue(s) come after the scene ends at ${s.duration / p.fps}s. Make the scene longer or move them.` }) : out;
}
/** A size that suits the picture, wide or tall. */
const room = (p: Project, w: number, h: number) => { const k = Math.min((p.width * 0.86) / w, (p.height * 0.72) / h); return { width: Math.round(w * k), height: Math.round(h * k) }; };
const wide = (p: Project) => p.width >= p.height;

export const motionTools: Tool[] = [
  tool({
    name: 'list_motion', title: 'List the motion graphics kit', readOnly: true, description: 'List what motion graphics are made from: ready-made scenes for add_template and their fields, themes, icons, entrances, how app screens are written, and the cue verbs for charts, plots, diagrams, code, formulas and screens.', parameters: S.obj({}),
    run: () => json({
      templates: Object.fromEntries(Object.entries(TEMPLATES).map(([k, t]) => [k, { makes: t.makes, needs: t.needs, takes: t.takes }])), themes: Object.fromEntries(Object.values(THEMES).map((t) => [t.name, `${t.bg} paper, ${t.accent} accent, ${t.font} letters`])), enter_and_exit: MOVE_NAMES, loops: LOOP_NAMES,
      cues: Object.fromEntries(Object.entries(CUES).map(([type, verbs]) => [type, Object.fromEntries(Object.entries(verbs).map(([k, v]) => [k, `${v.does}${v.target ? `; target: ${v.target}` : ''}${v.text ? `; text: ${v.text}` : ''}`]))])), screen_parts: Object.values(PARTS), icons: ICONS.join(' '),
      advice: 'Set a theme first and use @accent, @text and the like for colours. One idea a scene. Show a thing before you name it. Give people about a second for every three words, and hold a chart for 2 seconds after it has moved.',
    }),
  }),
  tool({
    name: 'set_theme', title: 'Set the theme', description: 'Choose the colours and letters of the whole film. Everything written as @accent, @text, @bg and so on follows it at once. Start from a ready one and change any colour, for instance to a brand’s.',
    parameters: S.obj({ theme: S.one(Object.keys(THEMES)), bg: S.color('Paper'), surface: S.color('Panels'), text: S.color(), muted: S.color('Small print'), accent: S.color('Main colour'), accent2: S.color('Second colour'), font: S.one(['rounded', 'sans', 'serif', 'comic', 'mono']), scenes: S.bool('Also give every scene the theme’s paper. Default true') }),
    run: (a, { store }) => {
      const base: Theme = a.theme ? THEMES[a.theme] : store.project.theme ?? THEMES.clean, next: Theme = structuredClone(base);
      for (const k of ['bg', 'surface', 'text', 'muted', 'accent', 'accent2'] as const) if (a[k] != null) { if (!/^#[0-9a-f]{6}$/i.test(a[k])) fail(`${k} must be a whole colour such as #257de0`); next[k] = a[k]; }
      if (a.font) next.font = a.font;
      store.update(`Theme: ${next.name}`, (d) => { d.theme = next; if (a.scenes !== false) for (const s of d.scenes) s.background = '@bg'; });
      return json({ theme: next });
    },
  }),
  tool({
    name: 'add_template', title: 'Add a ready-made scene', description: 'Add a whole designed scene in one step: title, quote, stat, bullets, cards, steps, timeline, compare, chart, diagram, code, formula, plot, screen, feature, logo or end. It fits wide, square and tall pictures, uses the film’s theme, and everything in it can be changed afterwards. The quickest way to motion graphics, data, explainer, promo and UI demo videos.',
    parameters: S.obj({ template: S.one(Object.keys(TEMPLATES)), ...TEMPLATE_FIELDS, cues: CUE_LIST }, ['template']),
    run: (a, { store }) => addTemplate(store, a, readCues, ready),
  }),
  tool({
    name: 'add_chart', title: 'Add an animated chart', description: 'Add a chart that builds up and can change: columns, bars, stacked, line, area, scatter (columns: across, up, and maybe size), donut, pie, or race (one column for each moment). A "data" cue moves it to a new table: rows with the same names travel, so people can follow them. "highlight" and "note" point at the part that matters.',
    parameters: S.obj({ scene: SCENE, ...PLACE, ...SIZE, ...pick('data', 'chart', 'title', 'source', 'prefix', 'suffix', 'values', 'colors', 'seconds'), cues: CUE_LIST }, ['scene', 'data']),
    run: (a, { store }) => addBlock(store, a, 'Chart', (p) => newBlock('chart', { ...room(p, wide(p) ? 1000 : 900, wide(p) ? 540 : 900), title: '', ...(a.chart === 'race' && a.seconds == null && { seconds: 8 }), ...taken('chart', a) }), 'Add a chart'),
  }),
  tool({
    name: 'add_diagram', title: 'Add a diagram', description: 'Add boxes and arrows that draw themselves, laid out for you. Cues "show" bring boxes in when you talk about them, "flow" sends a pulse along the arrows, "highlight" dims the rest.',
    parameters: S.obj({ scene: SCENE, ...PLACE, ...SIZE, ...pick('diagram', 'flow', 'colors', 'seconds'), cues: CUE_LIST }, ['scene', 'diagram']),
    run: (a, { store }) => addBlock(store, a, 'Diagram', (p) => newBlock('diagram', { ...room(p, wide(p) ? 1100 : 900, wide(p) ? 520 : 1200), ...taken('diagram', a) }), 'Add a diagram'),
  }),
  tool({
    name: 'add_code', title: 'Add code or a terminal', description: 'Add a code window with coloured code. A "code" cue changes it to new code while the parts that stay glide to their new place; "highlight" picks lines. Language terminal makes a shell session that types its commands.',
    parameters: S.obj({ scene: SCENE, ...PLACE, ...SIZE, ...pick('code', 'language', 'file', 'size', 'lines', 'typing', 'dark'), cues: CUE_LIST }, ['scene', 'code']),
    run: (a, { store }) => addBlock(store, a, 'Code', (p) => { const own = taken('code', a) as { code: string; language?: (typeof LANGUAGES)[number] }, terminal = own.language === 'terminal', texts = [own.code, ...(a.cues ?? []).filter((q: any) => q.do === 'code').map((q: any) => String(q.text ?? ''))]; return newBlock('code', { title: terminal ? 'Terminal' : '', typing: terminal, ...codeSize(texts, p.width * 0.86, p.height * 0.72, !terminal && a.lines !== false), ...own }); }, 'Add code'),
  }),
  tool({
    name: 'add_formula', title: 'Add a formula', description: 'Add a typeset formula, written stroke by stroke. A "tex" cue changes it to another one while the symbols that stay glide to their new place. Colour a symbol with \\color{#e76624}{x}.',
    parameters: S.obj({ scene: SCENE, ...PLACE, ...SIZE, ...pick('tex', 'size', 'color', 'writing'), cues: CUE_LIST }, ['scene', 'tex']),
    run: (a, { store }) => addBlock(store, a, 'Formula', (p) => newBlock('formula', { size: Math.round(Math.min(p.width, p.height) * 0.14), width: Math.round(p.width * 0.84), height: Math.round(p.height * 0.34), ...taken('formula', a) }), 'Add a formula'),
  }),
  tool({
    name: 'add_plot', title: 'Plot functions', description: 'Draw curves of functions on axes. Knows + - * / ^, sqrt, sin, cos, tan, exp, ln, log, abs, min, max, sigmoid, relu, gauss and more. Cues "set" change a number such as a, "point" and "tangent" travel along a curve, "area" shades under it.',
    parameters: S.obj({ scene: SCENE, ...PLACE, ...SIZE, ...pick('functions', 'x_range', 'y_range', 'colors', 'seconds'), cues: CUE_LIST }, ['scene', 'functions']),
    run: (a, { store }) => addBlock(store, a, 'Plot', (p) => newBlock('plot', { ...room(p, 1000, wide(p) ? 560 : 900), ...taken('plot', a) } as never), 'Add a plot'),
  }),
  tool({
    name: 'add_screen', title: 'Add an app screen', description: 'Add a mock-up of an app or website in a device frame, written as text, or a real screenshot with "picture: <asset id>". Cues tap, type, set, page, scroll, hover, toast and zoom play a demo: the pointer moves by itself, taps ripple, numbers count, and the picture goes closer to what happens.',
    parameters: S.obj({ scene: SCENE, ...PLACE, ...SIZE, ...pick('screen', 'device', 'url', 'dark', 'follow'), cues: CUE_LIST }, ['scene', 'screen']),
    run: (a, { store }) => addBlock(store, a, 'Screen', (p) => { const d = a.device ?? (wide(p) ? 'browser' : 'phone'); return newBlock('screen', { ...deviceSize(d, p.width * 0.86, p.height * 0.8), url: '', ...taken('screen', a), device: d }); }, 'Add an app screen'),
  }),
  tool({
    name: 'add_icon', title: 'Add an icon', description: 'Add a line icon by name (list_motion has them all; many plain words work too, such as warning, idea, money). With enter "draw" a pen draws it.', parameters: S.obj({ scene: SCENE, icon: S.str('Such as rocket'), ...PLACE, size: S.num('Pixels', 4, 4000), color: S.color(), stroke_width: S.num('2 is normal', 0.2, 12) }, ['scene', 'icon']),
    run: (a, { store }) => { const name = iconName(a.icon) ?? fail(`There is no icon "${a.icon}". Close ones: ${near(a.icon)}`), size = a.size ?? 160; return addBlock(store, a, name, () => newBlock('icon', { name, width: size, height: size, ...(a.color && { color: a.color }), strokeWidth: a.stroke_width ?? 2 }), `Add ${name}`); },
  }),
  tool({
    name: 'add_number', title: 'Add a counting number', description: 'Add a big number that counts up or down to its value.', parameters: S.obj({ scene: SCENE, to: S.num('Where it ends'), from: S.num('Where it starts. Default 0'), ...PLACE, seconds: S.num(undefined, 0, 600), decimals: S.int(undefined, 0, 6), prefix: S.str(), suffix: S.str(), size: S.num('Letter height in pixels', 4, 2000), color: S.color(), font: S.one(['rounded', 'sans', 'serif', 'comic', 'mono']), align: S.one(['left', 'center', 'right']) }, ['scene', 'to']),
    run: (a, { store }) => addBlock(store, a, 'Number', (p) => newBlock('number', { suffix: '', font: p.theme?.font ?? 'sans', size: Math.round(Math.min(p.width, p.height) * 0.22), ...Object.fromEntries(['to', 'from', 'seconds', 'decimals', 'prefix', 'suffix', 'size', 'color', 'font', 'align'].filter((k) => a[k] != null).map((k) => [k, a[k]])) }), 'Add a number'),
  }),
  tool({
    name: 'change_block', title: 'Change a chart, diagram, code, formula, plot or screen', description: 'Change what a block shows: its table, text, code, formula, functions, page source, title or look. Give only what changes. Its cues stay.', parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id'), ...FIELDS, ...SIZE }, ['scene', 'layer']),
    run: async (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), l = findLayer(s, a.layer), own = OWN[l.content.type] ?? fail(`"${l.name}" is a ${l.content.type}. Use update_layer.`), wrong = Object.keys(a).filter((k) => a[k] != null && !['scene', 'layer', 'width', 'height'].includes(k) && !Object.hasOwn(own, k));
      if (wrong.length) fail(`A ${l.content.type} has no ${wrong.join(', ')}. It has: ${Object.keys(own).join(', ')}`);
      const next = await ready({ ...l.content, ...taken(l.content.type, a), ...(a.width && { width: a.width }), ...(a.height && { height: a.height }) } as Content), lost = isCued(next) ? next.cues.map((q) => cueProblem(next, q)).find(Boolean) : null;
      store.update(`Change ${l.name}`, (d) => { inLayer(d, s.id, l.id).content = next as Draft<Content>; });
      return json({ ok: true, ...(lost && { warning: `A cue no longer fits: ${lost}. Set the cues again with set_cues.` }) });
    },
  }),
  tool({
    name: 'set_cues', title: 'Time what happens in a block', description: 'Set what happens over time inside a chart, plot, diagram, code window, formula or app screen. Times are seconds from the start of the scene, so they can follow the spoken lines.', parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id'), cues: CUE_LIST, replace: S.bool('Forget the earlier cues first. Default true') }, ['scene', 'layer', 'cues']),
    run: async (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), l = findLayer(s, a.layer), c = l.content; if (!isCued(c)) return fail(`"${l.name}" is a ${c.type}, which has no cues.`);
      const old = a.replace === false ? c.cues.map((q) => ({ at: (q.frame + l.start) / p.fps, do: q.do, target: q.target, text: q.text })) : [], next = await ready({ ...c, cues: readCues(c, [...old, ...a.cues], l.start, p.fps) } as Content);
      store.update(`Cues of ${l.name}`, (d) => { inLayer(d, s.id, l.id).content = next as Draft<Content>; });
      const late = a.cues.filter((q: any) => q.at * p.fps >= s.duration).length; return json({ cues: (next as typeof c).cues.length, ...(late && { warning: `${late} come after the scene ends at ${s.duration / p.fps}s.` }), ...(c.type === 'screen' && { labels: screenTargets(c).slice(0, 60) }) });
    },
  }),
  tool({
    name: 'set_motion', title: 'Set entrances and exits', description: 'Choose how layers arrive, leave and move while they stay, without keys. Give several layers and a stagger to bring them in one after another.',
    parameters: S.obj({ scene: SCENE, layers: S.list(S.str('Layer name or id'), 'In the order they come in', 1), enter: PLACE.enter, enter_seconds: S.num(undefined, 0.02, 60), exit: PLACE.exit, exit_seconds: S.num(undefined, 0.02, 60), loop: PLACE.loop, shadow: PLACE.shadow, start: S.num('Seconds into the scene when the first one comes in', 0), stagger: S.num('Seconds between one and the next', 0, 60) }, ['scene', 'layers']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), ids = a.layers.map((x: string) => findLayer(s, x).id), first = a.start != null ? Math.round(a.start * p.fps) : Math.min(...ids.map((id: string) => s.layers.find((l) => l.id === id)!.start));
      store.update('Set motion', (d) => ids.forEach((id: string, i: number) => { const l = inLayer(d, s.id, id); setMotion(l, a, p.fps); if (a.start != null || a.stagger != null) { l.start = first + Math.round((a.stagger ?? 0) * i * p.fps); if (l.end !== null && l.end <= l.start) l.end = l.start + 1; } }));
      return json({ ok: true, layers: ids.length });
    },
  }),
];
function near(name: string) { const n = name.toLowerCase(), close = ICONS.filter((i) => i.split('-').some((x) => x.startsWith(n.slice(0, 3)))); return (close.length ? close : ICONS.filter((_, i) => i % 12 === 0)).slice(0, 20).join(', '); }

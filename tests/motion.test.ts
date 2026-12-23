import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { checkFilm } from '../src/engine/check.ts';
import { BLOCKS, newLayer, newProject, newScene, newShape, newText } from '../src/engine/defaults.ts';
import { filmLength } from '../src/engine/film.ts';
import { cueProblem } from '../src/engine/motion/block.ts';
import { readTable } from '../src/engine/motion/chart.ts';
import { readCode } from '../src/engine/motion/code.ts';
import { common, compact, CUES, figure } from '../src/engine/motion/cues.ts';
import { readDiagram } from '../src/engine/motion/diagram.ts';
import { pose } from '../src/engine/motion/enter.ts';
import { compile } from '../src/engine/motion/expr.ts';
import { GLYPHS } from '../src/engine/motion/glyphs.ts';
import { iconName } from '../src/engine/motion/icon.ts';
import { readPath } from '../src/engine/motion/path.ts';
import { readPlot } from '../src/engine/motion/plot.ts';
import { readScreen } from '../src/engine/motion/screen.ts';
import { typeset } from '../src/engine/motion/tex.ts';
import { contrast, lookFor, THEMES } from '../src/engine/motion/theme.ts';
import { renderFilm, renderScene } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { LOOPS, MOVES, TEXT_EFFECTS, TRANSITIONS, type Content, type Project } from '../src/engine/types.ts';
import { SAMPLES, sampleFilm, type SampleId } from '../src/sample.ts';
import { TEMPLATES } from '../src/tools/templates.ts';
import { host } from './help.ts';

const res = { createCanvas: (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never }; }, image: () => null, video: () => null };
const W = 192;
/** The pixels of a film frame, or of a scene's. */
const shot = (p: Project, frame: number, scene?: number) => { const k = W / p.width, c = createCanvas(W, Math.round(p.height * k)), x = c.getContext('2d') as never; if (scene === undefined) renderFilm(x, p, frame, res, { scale: k }); else renderScene(x, p, scene, frame, res, { scale: k }); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
const differ = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n / (a.length / 4); };
const one = (c: Content, extra = {}) => { const p = newProject({ width: 960, height: 540 }); p.scenes = [newScene(p, { background: '#ffffff', duration: 96, layers: [newLayer('It', c, 480, 270, extra)] })]; return p; };

describe('reading what people write', () => {
  it('tables: quotes, tabs, units, gaps', () => {
    expect(readTable('Year,"Sales, net",Cost\n2023,"1,200",$5\n2024,,7%')).toEqual({ corner: 'Year', columns: ['Sales, net', 'Cost'], rows: [{ name: '2023', values: [1200, 5] }, { name: '2024', values: [null, 7] }] });
    expect(readTable('a\tb\nx\t1').rows[0]).toEqual({ name: 'x', values: [1] });
  });
  it('diagrams: icons, notes, chains, kinds of arrow', () => {
    const g = readDiagram('App (smartphone) -> API -> Data store (db): asks\nAPI --> Cache | 1 ms\nCache <-> Worker\nPerson (Ada)');
    expect(g.nodes.map((n) => [n.name, n.icon, n.note])).toEqual([['App', 'smartphone', ''], ['API', '', ''], ['Data store', 'database', ''], ['Cache', '', '1 ms'], ['Worker', '', ''], ['Person (Ada)', '', '']]);
    expect(g.edges.map((e) => [e.from, e.to, e.label, e.dashed, e.both])).toEqual([[0, 1, '', false, false], [1, 2, 'asks', false, false], [1, 3, '', true, false], [3, 4, '', false, true]]);
  });
  it('code: every character comes back, coloured by kind', () => {
    for (const [lang, code] of [['typescript', 'const a = `x ${1}`; // no\nif (a) run("b");'], ['python', "def f(x):\n    return 'a' + x  # ok"], ['sql', 'SELECT * FROM t -- all'], ['html', '<a href="x">hi - there</a>'], ['css', 'a { color: #fff; }'], ['json', '{"a": [1, true]}'], ['terminal', '$ npm install\nadded 3']] as const) {
      const rows: string[] = []; for (const t of readCode(code, lang)) rows[t.line] = (rows[t.line] ?? '').padEnd(t.col) + t.text;
      expect(rows.join('\n')).toBe(code);
    }
    expect(readCode('const a = "b" // c', 'typescript').map((t) => t.kind)).toEqual(['word', 'plain', 'mark', 'text', 'note']);
  });
  it('functions: ordinary maths, and nothing that could run code', () => {
    for (const [s, x, y] of [['2x^2 - 1', 3, 17], ['-x^2', 2, -4], ['sin(pi x)/2', 0.5, 0.5], ['|x| + sqrt 4', -3, 5], ['2^3^2', 0, 512], ['max(x, 2)', 1, 2], ['e^0 x', 4, 4], ['sin^2(x) + cos^2(x)', 1.3, 1]] as const) expect(compile(s)({ x }), s).toBeCloseTo(y, 9);
    for (const bad of ['x +', '(x', 'alert(1);', 'x["constructor"]', '']) expect(() => compile(bad), bad).toThrow();
    expect(readPlot('sin(a x) : wave\na = 2')).toMatchObject({ curves: [{ name: 'wave', source: 'sin(a x)' }], numbers: { a: 2 }, problems: [] }); expect(readPlot('b x').problems[0]).toMatch(/b, which has no value/);
  });
  it('app pages', () => { const { pages, unknown } = readScreen('brand: Acme\nside: Home (house) | Team\ntitle: Hi\npage: Team\nstats: Users = 1,204 (+3%)\nwobble: x'); expect(pages.map((p) => [p.name, p.brand, p.side.length, p.parts.length])).toEqual([['Home', 'Acme', 2, 1], ['Team', 'Acme', 2, 2]]); expect(pages[1].parts[0].items[0]).toEqual({ label: 'Users', value: '1,204', icon: '', note: '+3%' }); expect(unknown).toEqual(['wobble']); });
  it('numbers and matching', () => { expect([figure(-1234.5, 1), compact(12900), compact(4.2e6), compact(0.5)]).toEqual(['−1,234.5', '12.9K', '4.2M', '0.5']); expect(common(['a', 'b', 'c'], ['b', 'x', 'c'])).toEqual([[1, 0], [2, 2]]); });
  it('outlines: arcs, short forms, and every icon', () => { expect(readPath('M0 0h10v10H0z').length).toBeCloseTo(40); expect(readPath('M5 0a5 5 0 1 1-10 0a5 5 0 1 110 0').length).toBeCloseTo(Math.PI * 10, 0); for (const [n, d] of Object.entries(GLYPHS)) { const p = readPath(d); expect(p.length, n).toBeGreaterThan(4); for (const op of p.ops) for (const v of op.slice(1) as number[]) expect(v > -2 && v < 26, `${n} ${v}`).toBe(true); } expect(iconName('Money')).toBe('dollar-sign'); });
});

describe('themes', () => {
  it('can all be read, on their own paper and on any other', () => { for (const t of Object.values(THEMES)) { expect(contrast(t.text, t.bg), t.name).toBeGreaterThan(7); expect(contrast(t.muted, t.bg), t.name).toBeGreaterThan(4.5); expect(contrast(t.text, t.surface), t.name).toBeGreaterThan(7); expect(contrast(t.accent, t.bg), `${t.name} accent`).toBeGreaterThan(3); for (const bg of ['#ffffff', '#000000', '#0b1020', '@accent']) { const look = lookFor({ theme: t }, { background: bg }); expect(contrast(look.text, look.bg), `${t.name} on ${bg}`).toBeGreaterThan(3); } } });
});

describe('blocks', () => {
  it('draw something, build up, and come back the same after saving', () => {
    for (const [type, block] of Object.entries(BLOCKS)) {
      const p = one({ ...structuredClone(block), ...(type === 'formula' && { set: {} }) } as Content), empty = one(newText('')), late = shot(p, 90);
      expect(differ(late, shot(empty, 90)), type).toBeGreaterThan(0.01); if (!['icon', 'formula', 'code', 'screen'].includes(type)) expect(differ(late, shot(p, 4)), `${type} builds up`).toBeGreaterThan(0.005);
      expect(sanitize(JSON.parse(JSON.stringify(p))).scenes[0].layers[0].content).toEqual(p.scenes[0].layers[0].content); expect(shot(p, 40)).toEqual(shot(p, 40));
    }
  });
  it('do what every cue says', async () => {
    const wave = { plot: [['set', '', 'a = 3'], ['point', 'wave', 'x = 1'], ['tangent', 'wave', 'x = 1'], ['area', 'wave', '0..2'], ['highlight', 'line', '']], chart: [['data', '', 'Quarter,Sales\nWinter,20\nSpring,90'], ['highlight', 'Winter', ''], ['note', 'Winter', 'Record']], diagram: [['show', 'Database', ''], ['highlight', 'Server', ''], ['flow', 'Browser -> Server', 'hi']], code: [['code', '', 'function greet() {\n  return 1;\n}'], ['highlight', '2', '']], screen: [['tap', 'Share', ''], ['hover', 'Share', ''], ['set', 'Orders', '9,000'], ['toast', '', 'Saved'], ['zoom', 'Orders', ''], ['page', 'Two', ''], ['type', 'Name', 'Ada Lovelace'], ['scroll', 'Way down', '']], formula: [['tex', '', 'a^2 + b^2']] } as Record<string, string[][]>;
    for (const [type, list] of Object.entries(wave)) {
      expect(new Set(list.map((q) => q[0])), `${type}: every verb is tried`).toEqual(new Set(Object.keys(CUES[type as 'chart'])));
      const base = structuredClone(BLOCKS[type as 'chart']) as any; if (type === 'plot') base.functions = 'sin(a x) : wave\nx/4 : line\na = 1'; if (type === 'screen') base.source += '\ninput: Name\nchart: Big = 1,2\nchart: Bigger = 3,4\ntoggle: Way down = on\npage: Two\ntitle: The second page'; if (type === 'formula') base.set = { [base.tex]: await typeset(base.tex), 'a^2 + b^2': await typeset('a^2 + b^2') };
      for (const [verb, target, text] of list) { const cue = { frame: 48, do: verb, target, text }, c = { ...base, seconds: 0.5, cues: [cue] }; expect(cueProblem(c, cue), `${type} ${verb}`).toBeNull(); const still = one({ ...c, cues: [] }), moved = one(c), at = verb === 'flow' ? 58 : verb === 'show' ? 40 : 70; expect(differ(shot(moved, at), shot(still, at)), `${type} ${verb}`).toBeGreaterThan(0.0005); if (verb !== 'show' && type !== 'screen') expect(differ(shot(moved, 40), shot(still, 40)), `${type} ${verb} waits`).toBe(0); }
    }
  });
  it('typeset formulas, and say what is wrong with one', async () => { const f = await typeset('\\frac{a}{b} + \\color{red}{x}'); expect(f.marks.length).toBe(5); expect(f.marks.some((m) => m.color === 'red')).toBe(true); expect(f.width).toBeGreaterThan(1500); await expect(typeset('\\nope')).rejects.toThrow(/Undefined control sequence/); });
  it('survive nonsense', () => {
    for (const type of Object.keys(BLOCKS)) for (const junk of [{ type }, { type, data: 5, source: [], functions: {}, code: null, tex: 7, cues: [{ frame: 'x', do: 3 }, null, { frame: 2, do: 'flow', target: '->' }], width: -4, x: ['a'], set: { a: { marks: [{ shape: 'M0 0L' }] } }, colors: ['url(x)'] }, { type, source: ')->(', data: ',,,\n,,', functions: '((((', code: '"', tex: '\\', cues: [{ frame: 0, do: 'tap', target: '' }, { frame: 0, do: 'data', text: '' }, { frame: 1, do: 'code', text: '' }] }]) {
      const p = sanitize({ format: '2d-animation', scenes: [{ duration: 24, layers: [{ content: junk }] }] }); expect(p.scenes[0].layers, type).toHaveLength(1); for (const f of [0, 1, 12, 23]) shot(p, f); expect(() => checkFilm(p)).not.toThrow();
    }
  });
});

describe('movement', () => {
  it('every entrance, exit and idle movement starts and ends where it should', () => {
    const scene = { duration: 100 }, project = { width: 960, height: 540, fps: 24 };
    for (const enter of MOVES) { const l = newLayer('x', newShape(), 0, 0, { motion: { enter, enterFrames: 12, exit: enter, exitFrames: 10, loop: 'none' } }); expect(pose(project, scene, l, 50)).toEqual({ alpha: 1, dx: 0, dy: 0, scale: 1, turn: 0, blur: 0, wipe: 1, draw: 1 }); if (enter !== 'none') { const a = pose(project, scene, l, 0), z = pose(project, scene, l, 99); for (const p of [a, z]) expect(Math.min(p.alpha, p.scale, p.wipe, p.draw), enter).toBeLessThan(0.02); } }
    for (const loop of LOOPS) { const l = newLayer('x', newShape(), 0, 0, { motion: { enter: 'none', enterFrames: 1, exit: 'none', exitFrames: 1, loop } }), p = pose(project, scene, l, 40); expect(Math.abs(p.dy) + Math.abs(p.turn) + Math.abs(p.scale - 1) > 0, loop).toBe(loop !== 'none'); }
  });
  it('text effects end on the same words', () => { const plain = shot(one(newText('Every *word* here', { accent: '#c2491f', size: 80 })), 90); for (const effect of TEXT_EFFECTS) if (effect !== 'wave') expect(differ(shot(one(newText('Every *word* here', { accent: '#c2491f', size: 80, effect })), 90), plain), effect).toBeLessThan(0.02); });
  it('transitions begin on the old scene and end on the new one', () => {
    for (const type of TRANSITIONS) { if (type === 'cut') continue; const p = newProject({ width: 960, height: 540 }); p.scenes = [newScene(p, { background: '#204080', duration: 60, layers: [newLayer('Box', newShape({ width: 100, height: 100 }), 200, 200)] }), newScene(p, { background: '#f0e0c0', duration: 60, transition: { type, frames: 24 }, layers: [newLayer('Box', newShape({ width: 500, height: 200 }), 600, 300)] })]; expect(filmLength(p)).toBe(96); const k = differ(shot(p, 37), shot(p, 0, 0)), z = differ(shot(p, 58), shot(p, 22, 1)); expect(k, `${type} starts`).toBeLessThan(type === 'crossfade' || type === 'fade' || type === 'morph' || type === 'zoom' ? 1.01 : 0.35); expect(z, `${type} ends`).toBeLessThan(type === 'fade' || type === 'crossfade' ? 1.01 : 0.25); expect(differ(shot(p, 48), shot(p, 0, 0)), `${type} moves`).toBeGreaterThan(0.05); }
  });
  it('a shape grows into the shape of the next scene', () => { const p = newProject({ width: 960, height: 540 }); p.scenes = [newScene(p, { background: '#ffffff', duration: 60, layers: [newLayer('Box', newShape({ width: 100, height: 100, fill: '#000000' }), 200, 270)] }), newScene(p, { background: '#ffffff', duration: 60, transition: { type: 'morph', frames: 24 }, layers: [newLayer('Box', newShape({ width: 300, height: 300, fill: '#000000' }), 760, 270)] })]; const px = shot(p, 48), dark = (x: number, y: number) => px[(Math.round(y / 5) * W + Math.round(x / 5)) * 4] < 60; expect(dark(480, 270)).toBe(true); expect(dark(200, 270)).toBe(false); expect(dark(850, 270)).toBe(false); });
});

describe('ready-made scenes', () => {
  it('fit wide, square and tall pictures with nothing wrong', async () => {
    for (const [width, height] of [[1280, 720], [1080, 1080], [720, 1280]]) { const { ok, store } = host(newProject({ width, height })); await ok('set_theme', { theme: 'midnight' }); for (const [template, t] of Object.entries(TEMPLATES)) await ok('add_template', { template, ...t.example }); expect(store.project.scenes).toHaveLength(Object.keys(TEMPLATES).length); expect(checkFilm(store.project).filter((i) => i.level === 'problem' || /outside|after it is gone/.test(i.text)), `${width}x${height}`).toEqual([]); store.project.scenes.forEach((s, i) => shot(store.project, Math.floor(s.duration * 0.6), i)); }
  });
  it('are one step to undo, follow what is said, and explain a mistake', async () => {
    const { ok, run, store } = host(); await ok('add_template', { template: 'title', title: 'One' }); expect(store.past).toHaveLength(1); const r = await ok('add_template', { template: 'title', title: 'Two', seconds: 1, say: 'This line takes a good deal longer than a single second to say out loud.' }); expect(r.seconds).toBeGreaterThan(3); store.undo(); expect(store.project.scenes).toHaveLength(1);
    for (const [args, say] of [[{ template: 'chart', title: 'x' }, /needs data/], [{ template: 'title', title: 'x', tex: 'y' }, /has no tex/], [{ template: 'chart', title: 'x', data: 'a,b\nc,1', cues: [{ at: 1, do: 'highlight', target: 'z' }] }, /no row or column "z"/]] as const) expect((await run('add_template', args)).text).toMatch(say);
  });
});

describe('the motion tools', () => {
  it('build, change and time a block', async () => {
    const { ok, run, store } = host(); await ok('set_theme', { theme: 'mint', accent: '#7a1fa2' }); expect(store.project.scenes[0].background).toBe('@bg');
    await ok('add_chart', { scene: 1, data: 'Year,Users\n2023,1\n2024,3', chart: 'bars', name: 'Users', start: 1, cues: [{ at: 2, do: 'highlight', target: '2024' }] }); let c = store.project.scenes[0].layers[0].content as any; expect(c.cues).toEqual([{ frame: 24, do: 'highlight', target: '2024', text: '' }]); expect((await ok('get_scene', { scene: 1 })).layers[0].cues[0].at).toBe(2);
    expect((await ok('change_block', { scene: 1, layer: 'Users', data: 'Year,Users\n2025,4' })).warning).toMatch(/no longer fits/); await ok('set_cues', { scene: 1, layer: 'Users', cues: [{ at: 1.5, do: 'note', target: '2025', text: 'So far' }] }); c = store.project.scenes[0].layers[0].content; expect(c.cues[0].frame).toBe(12); await ok('update_film', { fps: 48 }); expect((store.project.scenes[0].layers[0].content as any).cues[0].frame).toBe(24);
    await ok('add_formula', { scene: 1, tex: 'x^2', cues: [{ at: 1, do: 'tex', text: 'x^3' }] }); expect(Object.keys((store.project.scenes[0].layers[1].content as any).set)).toEqual(['x^2', 'x^3']); await ok('set_motion', { scene: 1, layers: ['Users', 'Formula'], enter: 'up', start: 0.5, stagger: 0.25 }); expect(store.project.scenes[0].layers.map((l) => [l.start, l.motion?.enter])).toEqual([[24, 'up'], [36, 'up']]);
    for (const [name, args, say] of [['add_chart', { data: 'nothing' }, /first row with column names/], ['add_diagram', { diagram: '' }, /Browser -> Server/], ['add_formula', { tex: '\\oops' }, /Undefined control/], ['add_plot', { functions: 'q x' }, /q, which has no value/], ['add_screen', { screen: 'title: Hi', cues: [{ at: 1, do: 'tap', target: 'Save' }] }, /called "Save"/], ['add_icon', { icon: 'unicorn' }, /no icon/], ['set_cues', { layer: 'Formula', cues: [{ at: 0, do: 'dance' }] }, /has no "dance"/], ['change_block', { layer: 'Formula', data: 'x' }, /has no data/]] as const) { const r = await run(name, { scene: 1, ...args }); expect(r.isError, name).toBe(true); expect(r.text, name).toMatch(say); }
  });
  it('lists the whole kit', async () => { const k = await host().ok('list_motion'); expect(Object.keys(k.templates)).toEqual(Object.keys(TEMPLATES)); expect(k.icons.split(' ').length).toBeGreaterThan(200); expect(Object.keys(k.cues)).toEqual(Object.keys(CUES)); });
});

describe('the samples', () => {
  it('all open, have nothing wrong, and draw from end to end', async () => {
    for (const id of Object.keys(SAMPLES) as SampleId[]) { const p = await sampleFilm(id), n = filmLength(p); expect(p.name.length).toBeGreaterThan(3); expect(checkFilm(p).filter((i) => i.level === 'problem'), id).toEqual([]); for (let i = 0; i <= 12; i++) shot(p, Math.min(n - 1, Math.round((n * i) / 12))); }
  }, 30000);
});

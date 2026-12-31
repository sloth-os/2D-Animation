import type { Draft } from 'immer';
import { useEffect, useRef, useState } from 'preact/hooks';
import { newBlock, newProject } from '../engine/defaults.ts';
import { blockProblem, cueProblem } from '../engine/motion/block.ts';
import { readTable } from '../engine/motion/chart.ts';
import { cueName, CUES, isCued } from '../engine/motion/cues.ts';
import { readDiagram } from '../engine/motion/diagram.ts';
import { LOOP_NAMES, MOVE_NAMES, newMotion } from '../engine/motion/enter.ts';
import { drawIcon, ICONS } from '../engine/motion/icon.ts';
import { readPlot } from '../engine/motion/plot.ts';
import { PARTS, readScreen, screenTargets } from '../engine/motion/screen.ts';
import { typesetAll } from '../engine/motion/tex.ts';
import { lookFor, THEMES } from '../engine/motion/theme.ts';
import { renderScene } from '../engine/render.ts';
import { CHARTS, DEVICES, FLOWS, LANGUAGES, type Content, type Cue, type Cued, type Layer } from '../engine/types.ts';
import { Store } from '../state/store.ts';
import { motionTools } from '../tools/motion-tools.ts';
import { runTool } from '../tools/registry.ts';
import { TEMPLATES } from '../tools/templates.ts';
import { Button, lettersOf, cap, Check, Color, Dialog, Icon, nice, Num, Select, studio, Text, useStudio } from './common.tsx';
import { add, editLayer, tool } from './edit.ts';

type Block = Exclude<Content, { type: 'space' | 'physics' | 'group' | 'drawing' | 'shape' | 'text' | 'image' | 'video' | 'prop' | 'character' | 'puppet' }>;
export const isBlock = (c: Content): c is Block => ['number', 'icon', 'chart', 'plot', 'diagram', 'code', 'formula', 'screen'].includes(c.type);

const CHART_NAMES: Record<(typeof CHARTS)[number], string> = { columns: 'Columns', bars: 'Bars', stacked: 'Stacked columns', line: 'Lines', area: 'Area', scatter: 'Scatter', donut: 'Donut', pie: 'Pie', race: 'Race over time' };
const FLOW_NAMES: Record<(typeof FLOWS)[number], string> = { auto: 'Whatever fits', right: 'Left to right', down: 'Top to bottom', cycle: 'In a circle', hub: 'Around a centre' };

export function BlockPanel({ layer }: { layer: Layer }) {
  const c = layer.content as Block, wrong = blockProblem(c);
  const set = (label: string, patch: Partial<Block>, merge?: string) => editLayer(layer.id, label, (l) => { Object.assign(l.content, patch); }, merge && `blk-${merge}`);
  const size = 'width' in c && <div class="two"><Num label="Width" value={c.width} min={10} onChange={(v) => set('Change width', { width: v } as Partial<Block>, 'w')} /><Num label="Height" value={c.height} min={10} onChange={(v) => set('Change height', { height: v } as Partial<Block>, 'h')} /></div>;
  const build = 'seconds' in c && <Num label="Builds up in" suffix="s" step={0.1} min={0} max={600} digits={1} value={c.seconds} onChange={(v) => set('Change speed', { seconds: v } as Partial<Block>, 's')} />;
  return <>
    <section><h3>{{ number: 'Number', icon: 'Icon', chart: 'Chart', plot: 'Curves', diagram: 'Diagram', code: 'Code', formula: 'Formula', screen: 'App screen' }[c.type]}</h3>
      {c.type === 'number' && <><div class="two"><Num label="From" value={c.from} digits={c.decimals} step={10 ** -c.decimals} onChange={(v) => set('Change number', { from: v }, 'from')} /><Num label="To" value={c.to} digits={c.decimals} step={10 ** -c.decimals} onChange={(v) => set('Change number', { to: v }, 'to')} /></div>
        <div class="two"><Text label="Before it" value={c.prefix} placeholder="$" onChange={(v) => set('Change number', { prefix: v.slice(0, 40) }, 'pre')} /><Text label="After it" value={c.suffix} placeholder="%" onChange={(v) => set('Change number', { suffix: v.slice(0, 40) }, 'suf')} /></div>
        <div class="two"><Num label="Decimals" value={c.decimals} min={0} max={6} onChange={(v) => set('Change number', { decimals: Math.round(v) }, 'dec')} />{build}</div>
        <div class="two"><Select label="Letters" value={c.font} options={lettersOf(studio.project)} onChange={(v) => set('Change font', { font: v })} /><Num label="Size" value={c.size} min={4} onChange={(v) => set('Change size', { size: v }, 'size')} /></div><Color label="Colour" value={c.color} onChange={(v) => set('Change colour', { color: v }, 'col')} /></>}
      {c.type === 'icon' && <><IconPicker value={c.name} onChange={(name) => set('Change icon', { name })} /><div class="two"><Color label="Colour" value={c.color} onChange={(v) => set('Change colour', { color: v }, 'col')} /><Num label="Line" value={c.strokeWidth} step={0.1} digits={1} min={0.2} max={12} onChange={(v) => set('Change line', { strokeWidth: v }, 'line')} /></div>{size}</>}
      {c.type === 'chart' && <><Select label="Kind" value={c.kind} options={CHART_NAMES} onChange={(v) => set('Change chart', { kind: v })} />
        <Text label="Table" area rows={7} value={c.data} onChange={(v) => set('Change table', { data: v }, 'data')} hint={c.kind === 'race' ? 'One row for each bar, one column for each moment. Paste from a spreadsheet if you like.' : c.kind === 'scatter' ? 'Columns: name, across, up, and maybe size.' : 'First row: names of the columns. First column: names of the rows. Paste from a spreadsheet if you like.'} />
        <Text label="Title" value={c.title} onChange={(v) => set('Change title', { title: v }, 'title')} /><Text label="Source" value={c.source} placeholder="Where the numbers come from" onChange={(v) => set('Change source', { source: v }, 'src')} />
        <div class="two"><Text label="Before numbers" value={c.prefix} placeholder="$" onChange={(v) => set('Change unit', { prefix: v.slice(0, 20) }, 'pre')} /><Text label="After numbers" value={c.suffix} placeholder="%" onChange={(v) => set('Change unit', { suffix: v.slice(0, 20) }, 'suf')} /></div>{build}<Check label="Write the values" value={c.values} onChange={(v) => set('Show values', { values: v })} />{size}</>}
      {c.type === 'plot' && <><Text label="Curves" area rows={4} value={c.functions} onChange={(v) => set('Change curves', { functions: v }, 'fun')} hint="One a line, as sin(a x) : wave. Give numbers as a = 2. t is time in seconds." /><div class="two"><Num label="x from" value={c.x[0]} digits={2} onChange={(v) => set('Change range', { x: [v, c.x[1]] }, 'x0')} /><Num label="x to" value={c.x[1]} digits={2} onChange={(v) => set('Change range', { x: [c.x[0], v] }, 'x1')} /></div><div class="two"><Num label="y from" value={c.y[0]} digits={2} onChange={(v) => set('Change range', { y: [v, c.y[1]] }, 'y0')} /><Num label="y to" value={c.y[1]} digits={2} onChange={(v) => set('Change range', { y: [c.y[0], v] }, 'y1')} /></div><p class="hint">Leave both y at 0 to fit the curves.</p>{build}{size}</>}
      {c.type === 'diagram' && <><Text label="Boxes and arrows" area rows={6} value={c.source} onChange={(v) => set('Change diagram', { source: v }, 'src')} hint="Browser (globe) -> Server (server): request. Use --> for dashed, <-> for both ways, and Name | small words to describe a box." /><Select label="Runs" value={c.flow} options={FLOW_NAMES} onChange={(v) => set('Change direction', { flow: v })} />{build}{size}</>}
      {c.type === 'code' && <><Text label="Code" area rows={8} value={c.code} onChange={(v) => set('Change code', { code: v }, 'code')} /><div class="two"><Select label="Language" value={c.language} options={LANGUAGES} onChange={(v) => set('Change language', { language: v })} /><Num label="Letters" value={c.size} min={4} digits={1} onChange={(v) => set('Change size', { size: v }, 'size')} /></div><Text label="File name" value={c.title} onChange={(v) => set('Change file name', { title: v }, 'title')} /><div class="two"><Check label="Dark" value={c.dark} onChange={(v) => set('Dark or light', { dark: v })} /><Check label="Line numbers" value={c.lines} onChange={(v) => set('Line numbers', { lines: v })} /></div><Check label="Type it out" hint={c.language === 'terminal' ? 'Lines that start with $ are typed, the rest is printed' : undefined} value={c.typing} onChange={(v) => set('Typing', { typing: v })} />{size}</>}
      {c.type === 'formula' && <><Tex layer={layer} /><div class="two"><Num label="Size" value={c.size} min={4} onChange={(v) => set('Change size', { size: v }, 'size')} /><Color label="Colour" value={c.color || lookFor(studio.project, studio.scene).text} onChange={(v) => set('Change colour', { color: v }, 'col')} /></div><Check label="Write it by hand" value={c.writing} onChange={(v) => set('Writing', { writing: v })} />{size}</>}
      {c.type === 'screen' && <><Text label="Pages" area rows={11} value={c.source} onChange={(v) => set('Change screen', { source: v }, 'src')} /><details class="more"><summary>What can go on a page</summary><ul>{Object.entries(PARTS).map(([k, v]) => <li key={k}><code>{v}</code></li>)}</ul></details><div class="two"><Select label="In a" value={c.device} options={DEVICES} onChange={(v) => set('Change device', { device: v })} /><Text label="Address" value={c.url} onChange={(v) => set('Change address', { url: v }, 'url')} /></div><Check label="Dark" value={c.dark} onChange={(v) => set('Dark or light', { dark: v })} /><Check label="Go closer to taps and typing" value={c.follow} onChange={(v) => set('Follow', { follow: v })} />{size}</>}
      {wrong && <p class="hint bad">{cap(wrong)}.</p>}
    </section>
    {isCued(c) && <Cues layer={layer} content={c} />}
  </>;
}

/** The formula box: what is typed is typeset first, and reaches the film when it is right. */
function Tex({ layer }: { layer: Layer }) {
  const c = layer.content as Extract<Content, { type: 'formula' }>, [text, setText] = useState(c.tex), [why, setWhy] = useState('');
  useEffect(() => { setText(c.tex); setWhy(''); }, [c.tex]);
  useEffect(() => {
    if (text === c.tex && c.set[text]) return;
    const t = setTimeout(() => { void keep(layer.id, { tex: text }).then(setWhy); }, 350); return () => clearTimeout(t);
  }, [text]);
  return <><Text label="LaTeX" area rows={3} value={text} onChange={setText} placeholder="E = mc^2" />{why && <p class="hint bad">{why}</p>}</>;
}
/** Change a formula block and typeset what it needs. Answers with what is wrong, or nothing. */
async function keep(id: string, patch: { tex?: string; cues?: Cue[] }): Promise<string> {
  const now = studio.scene.layers.find((l) => l.id === id)?.content; if (now?.type !== 'formula') return '';
  const next = { ...now, ...patch };
  try { const set = await typesetAll(next); editLayer(id, 'Change formula', (l) => { if (l.content.type === 'formula') Object.assign(l.content, patch, { set }); }, 'tex'); return ''; }
  catch (e) { return e instanceof Error ? e.message : 'The formula could not be read.'; }
}

/** What happens inside a block over time. Times are the scene's, as on the timeline. */
function Cues({ layer, content: c }: { layer: Layer; content: Cued }) {
  const s = useStudio(), fps = s.project.fps, verbs = CUES[c.type], [draft, setDraft] = useState<Record<number, string>>({}), [why, setWhy] = useState('');
  const change = (label: string, fn: (q: Cue[]) => void, merge?: string) => editLayer(layer.id, label, (l) => { if ('cues' in l.content) { const q = l.content.cues as Draft<Cue[]>; fn(q); q.sort((a, b) => a.frame - b.frame); } }, merge && `cue-${merge}`);
  const targets = c.type === 'screen' ? [...screenTargets(c), ...readScreen(c.source).pages.map((p) => p.name)] : c.type === 'diagram' ? readDiagram(c.source).nodes.map((n) => n.name) : c.type === 'chart' ? [...readTable(c.data).rows.map((r) => r.name), ...readTable(c.data).columns] : c.type === 'plot' ? readPlot(c.functions).curves.map((x) => x.name) : [], id = `targets-${layer.id}`;
  const fresh = (): Cue => { const verb = Object.keys(verbs)[0], start = { data: c.type === 'chart' ? c.data : '', code: c.type === 'code' ? c.code : '', tex: c.type === 'formula' ? c.tex : '', set: 'a = 2' }[verb] ?? ''; return { frame: Math.max(0, s.ui.frame - layer.start), do: verb, target: verbs[verb].target && targets[0] || '', text: verbs[verb].text ? start : '' }; };
  return <section><h3>What happens <small>over time</small></h3>
    <datalist id={id}>{[...new Set(targets)].slice(0, 80).map((t) => <option key={t} value={t} />)}</datalist>
    {c.cues.map((q, i) => { const v = verbs[q.do], bad = cueProblem(c, q), long = q.do === 'code' || q.do === 'data' || q.do === 'tex'; return <div class="cue-edit" key={i}>
      <div class="two"><Num label="At" suffix="s" digits={2} step={0.1} min={layer.start / fps} value={(layer.start + q.frame) / fps} onChange={(x) => change('Move cue', (list) => { list[i].frame = Math.max(0, Math.round(x * fps) - layer.start); }, `at${i}`)} /><Select label="It" value={q.do} options={Object.fromEntries(Object.keys(verbs).map((k) => [k, cueName(k)])) as Record<string, string>} onChange={(x) => change('Change cue', (list) => { list[i].do = x; })} /></div>
      {v?.target && <label class="field"><span>{cap(v.target)}</span><input type="text" value={q.target} list={id} onInput={(e) => { const x = e.currentTarget.value; change('Change cue', (list) => { list[i].target = x; }, `target${i}`); }} /></label>}
      {v?.text && <Text label={cap(v.text)} area={long} rows={q.do === 'tex' ? 2 : 5} value={c.type === 'formula' ? draft[i] ?? q.text : q.text} onChange={(x) => { if (c.type === 'formula') { setDraft({ ...draft, [i]: x }); void keep(layer.id, { cues: c.cues.map((k, n) => (n === i ? { ...k, text: x } : k)) }).then(setWhy); } else change('Change cue', (list) => { list[i].text = x; }, `text${i}`); }} />}
      <div class="row-buttons"><Button onClick={() => s.seek(layer.start + q.frame)}>Go there</Button><Button icon="trash" tip="Remove" onClick={() => { setDraft({}); change('Remove cue', (list) => { list.splice(i, 1); }); }} /></div>{bad && <p class="hint bad">{cap(bad)}.</p>}
    </div>; })}
    {why && <p class="hint bad">{why}</p>}
    <Button icon="plus" class="full" onClick={() => change('Add cue', (list) => { list.push(fresh()); })}>Add at the playhead</Button>
    <details class="more"><summary>What each one does</summary><dl>{Object.entries(verbs).map(([k, v]) => <><dt>{cueName(k)}</dt><dd>{cap(v.does)}.</dd></>)}</dl></details>
  </section>;
}

export function MotionSection({ layer }: { layer: Layer }) {
  const s = useStudio(), fps = s.project.fps, m = layer.motion ?? newMotion(fps), set = (label: string, patch: Partial<typeof m>, merge?: string) => editLayer(layer.id, label, (l) => { l.motion = { ...(l.motion ?? newMotion(fps)), ...patch }; }, merge);
  return <section><h3>Coming and going</h3>
    <div class="two"><Select label="Arrives" value={m.enter} options={MOVE_NAMES} onChange={(v) => set('Change entrance', { enter: v })} />{m.enter !== 'none' && <Num label="In" suffix="s" step={0.1} digits={2} min={0.03} value={m.enterFrames / fps} onChange={(v) => set('Change entrance', { enterFrames: Math.max(1, Math.round(v * fps)) }, 'entert')} />}</div>
    <div class="two"><Select label="Leaves" value={m.exit} options={MOVE_NAMES} onChange={(v) => set('Change exit', { exit: v })} />{m.exit !== 'none' && <Num label="In" suffix="s" step={0.1} digits={2} min={0.03} value={m.exitFrames / fps} onChange={(v) => set('Change exit', { exitFrames: Math.max(1, Math.round(v * fps)) }, 'exitt')} />}</div>
    <div class="two"><Select label="Meanwhile" value={m.loop} options={LOOP_NAMES} onChange={(v) => set('Change idle movement', { loop: v })} /><Num label="Shadow" step={0.1} digits={1} min={0} max={1} value={layer.shadow ?? 0} onChange={(v) => editLayer(layer.id, 'Change shadow', (l) => { if (v) l.shadow = v; else delete l.shadow; }, 'shadow')} /></div>
  </section>;
}

export function ThemeSection() {
  const s = useStudio(), t = s.project.theme;
  return <section><h3>Theme</h3>
    <div class="swatches">{Object.values(THEMES).map((x) => <button type="button" key={x.name} class={t?.name === x.name ? 'on' : ''} aria-pressed={t?.name === x.name} title={nice(x.name)} aria-label={`Theme ${x.name}`} style={{ background: x.bg, color: x.text }} onClick={() => void tool('set_theme', { theme: x.name })}><i style={{ background: x.accent }} /><i style={{ background: x.accent2 }} />Aa</button>)}</div>
    {t ? <><div class="colors">{([['bg', 'Paper'], ['surface', 'Panels'], ['text', 'Words'], ['muted', 'Small print'], ['accent', 'Main'], ['accent2', 'Second']] as const).map(([k, label]) => <Color key={k} label={label} value={t[k]} onChange={(v) => s.store.update('Change theme', (d) => { if (d.theme) { d.theme[k] = v; d.theme.name = 'own'; } }, `theme-${k}`)} />)}</div><p class="hint">Motion graphics follow these colours in every scene.</p></> : <p class="hint">Gives the whole film one set of colours for motion graphics. It also sets every scene’s paper.</p>}
  </section>;
}

function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [find, setFind] = useState(''), list = ICONS.filter((n) => n.includes(find.trim().toLowerCase().replace(/\s+/g, '-')));
  return <><input class="search" type="search" placeholder="Find an icon" aria-label="Find an icon" value={find} onInput={(e) => setFind(e.currentTarget.value)} /><div class="icons">{list.slice(0, 120).map((n) => <button type="button" key={n} class={n === value ? 'on' : ''} title={nice(n)} aria-label={nice(n)} onClick={() => onChange(n)}><Glyph name={n} /></button>)}</div>{list.length === 0 && <p class="hint">No icon with that name.</p>}</>;
}
function Glyph({ name }: { name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current!, r = Math.min(2, devicePixelRatio || 1); c.width = c.height = 24 * r; const x = c.getContext('2d')!; x.scale(r, r); drawIcon(x, name, 12, 12, 20, 20, getComputedStyle(c).color, 2); }, [name]);
  return <canvas ref={ref} aria-hidden="true" />;
}

/** The library's motion graphics part: blocks to put in this scene, and a door to the ready-made scenes. */
export function MotionKit() {
  const s = useStudio(), put = (type: string, args: Record<string, unknown>) => void add(type, args);
  const kit: [string, string, () => void][] = [
    ['chart', 'Chart', () => put('add_chart', { data: newBlock('chart').data, title: 'Sales by season' })], ['diagram', 'Diagram', () => put('add_diagram', { diagram: newBlock('diagram').source })], ['code', 'Code', () => put('add_code', { code: newBlock('code').code, language: 'typescript', file: 'greet.ts' })],
    ['formula', 'Formula', () => put('add_formula', { tex: newBlock('formula').tex })], ['curve', 'Curves', () => put('add_plot', { functions: newBlock('plot').functions, x_range: [-6.5, 6.5] })], ['screen', 'App screen', () => put('add_screen', { screen: newBlock('screen').source, url: 'app.acme.com' })],
    ['number', 'Number', () => put('add_number', { to: 100, suffix: '%', color: '@accent' })], ['spark', 'Icon', () => put('add_icon', { icon: 'sparkles', enter: 'draw' })],
  ];
  return <section><h3>Motion graphics</h3><Button icon="film" kind="primary" class="full" onClick={() => s.set({ dialog: 'templates' })}>Ready-made scenes</Button><div class="kit">{kit.map(([icon, label, go]) => <button type="button" key={label} title={`Add ${label.toLowerCase()}`} onClick={go}><Icon name={icon} size={20} /><span>{label}</span></button>)}</div></section>;
}

const shots = new Map<string, string>();
/** Every ready-made scene, drawn in this film's own size and theme. */
export function Templates({ onClose }: { onClose: () => void }) {
  const s = useStudio(), p = s.project, key = `${p.width}x${p.height}:${JSON.stringify(p.theme ?? null)}`, [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const [id, t] of Object.entries(TEMPLATES)) {
        if (!live) return; if (shots.has(`${key}:${id}`)) continue;
        try {
          const store = new Store(newProject({ width: p.width, height: p.height, fps: p.fps, ...(p.theme && { theme: p.theme }) })), r = await runTool(motionTools, 'add_template', { template: id, ...t.example }, { store }); if (r.isError) continue;
          const film = store.project, k = Math.min(300 / p.width, 220 / p.height), c = document.createElement('canvas'); c.width = Math.round(p.width * k); c.height = Math.round(p.height * k); s.media.beginFrame(); renderScene(c.getContext('2d')!, film, 0, Math.round(film.scenes[0].duration * 0.86), s.media, { scale: k });
          if (shots.size > 200) shots.clear(); shots.set(`${key}:${id}`, c.toDataURL('image/webp', 0.8)); if (live) bump((n) => n + 1);
        } catch (e) { console.error(e); }
        await new Promise((r) => setTimeout(r, 0));
      }
    })();
    return () => { live = false; };
  }, [key]);
  const use = async (id: string) => { const r = await tool('add_template', { template: id, ...TEMPLATES[id].example, position: s.sceneIndex + 2 }); if (r?.id) { onClose(); s.goScene(r.id); s.set({ right: 'inspect' }); s.play('scene'); } };
  return <Dialog title="Ready-made scenes" wide onClose={onClose}><p class="hint">Each becomes a new scene after this one, in your film’s size and colours. Change anything in it afterwards.</p>
    <div class="templates">{Object.entries(TEMPLATES).map(([id, t]) => <button type="button" key={id} onClick={() => void use(id)}>{shots.get(`${key}:${id}`) ? <img src={shots.get(`${key}:${id}`)} alt="" /> : <span class="ph" style={{ aspectRatio: `${p.width} / ${p.height}` }} />}<b>{t.label}</b><span>{nice(t.makes)}</span></button>)}</div>
  </Dialog>;
}

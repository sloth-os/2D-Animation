import type { Draft } from 'immer';
import { useEffect, useState } from 'preact/hooks';
import { boxOf, drawings, verdict, type Bend } from '../engine/between/bend.ts';
import type { Pin } from '../engine/between/match.ts';
import { apply, invert, type Matrix } from '../engine/render.ts';
import type { Content, Ease, Layer, Pose } from '../engine/types.ts';
import { bend } from '../tools/between-tools.ts';
import { Button, Check, drag, Num, Select, studio } from './common.tsx';
import { editLayer, tool } from './edit.ts';

type Picture = Extract<Content, { type: 'image' }>;
const edit = (layer: Layer, label: string, fn: (c: Draft<Picture>) => void, merge?: string) => editLayer(layer.id, label, (l) => { if (l.content.type === 'image') fn(l.content); }, merge);
const poseOf = (c: Draft<Picture>, frame: number) => c.poses?.find((q) => q.frame === frame);
const SAYS = { clean: 'Bends cleanly', look: 'Look at it halfway', jumps: 'Jumps halfway' } as const;
const EASED: { id: Ease; name: string }[] = [{ id: 'inOut', name: 'Soft' }, { id: 'in', name: 'Faster and faster' }, { id: 'out', name: 'Slower and slower' }, { id: 'back', name: 'A little too far' }, { id: 'linear', name: 'Even' }];

/** Matches drawings beside the page, and says so when it cannot. */
async function run(layer: Layer, changes: Parameters<typeof bend>[3], label: string) { try { return await bend(studio, studio.scene.id, layer.id, changes, label); } catch (e) { studio.note(e instanceof Error ? e.message : String(e), 'error'); return null; } }

export function DrawingsPanel({ layer, c }: { layer: Layer; c: Picture }) {
  const s = studio, p = s.project, fps = p.fps, own = s.ui.frame - layer.start, [busy, setBusy] = useState<number[]>([]), all = drawings(c), many = all.length > 1, pictures = p.assets.filter((a) => a.kind === 'image'), name = (id: string) => pictures.find((a) => a.id === id)?.name ?? 'Missing picture', up = all.findLast((q) => q.frame <= own);
  const work = async (frames: number[], fn: () => Promise<unknown>) => { setBusy((b) => [...b, ...frames]); try { await fn(); } finally { setBusy((b) => b.filter((f) => !frames.includes(f))); } };
  const add = (id: string) => {
    const a = pictures.find((x) => x.id === id), first = pictures.find((x) => x.id === c.assetId); if (!a) return; if (own < 1) { s.note('Go to the moment when the next drawing should be up, and choose it there.'); return; }
    const k = first?.width ? c.width / first.width : 1, q: Pose = { frame: own, assetId: id, width: Math.round((a.width ?? c.width / k) * k), height: Math.round((a.height ?? c.height / k) * k), x: up?.x ?? 0, y: up?.y ?? 0 };
    edit(layer, 'Add a drawing', (x) => { const list = (x.poses ??= []), i = list.findIndex((y) => y.frame >= own); if (i < 0) list.push(q); else if (list[i].frame === own) list[i] = q; else { list.splice(i, 0, q); delete list[i + 1].bend; } }); void work([own], () => run(layer, [{ frame: own }], 'Bend drawings'));
  };
  const sheet = () => work([-1], async () => {
    const r = await tool('cut_sheet', { asset: c.assetId }) as { drawings: { asset: string }[] } | null; if (!r) return; const gap = Math.max(4, Math.round(Math.min(fps, ((layer.end ?? s.scene.duration) - layer.start) / 4))), width = Math.round(c.width / 2), height = Math.round(c.height / 2);
    edit(layer, 'Cut the sheet into drawings', (x) => { x.assetId = r.drawings[0].asset; x.width = width; x.height = height; x.poses = r.drawings.map((d, i) => ({ frame: i * gap, assetId: d.asset, width, height, x: 0, y: 0 })); }); await run(layer, [1, 2, 3].map((i) => ({ frame: i * gap })), 'Bend drawings');
  });
  return <div class="drawings"><h4>Drawings <small>each stays until the next</small></h4>
    {many && all.map((q, i) => { const b = q.bend, from = all[i - 1], good = !!b && b.from === from?.assetId, wait = busy.includes(q.frame), pinning = s.ui.pins?.layer === layer.id && s.ui.pins.frame === q.frame, v = good ? verdict(b) : null; return <div key={q.frame} class={`one ${q === up ? 'on' : ''}`}>
      <div class="line"><button type="button" class="link" onClick={() => s.seek(layer.start + q.frame)}>{name(q.assetId)}</button><small>{((layer.start + q.frame) / fps).toFixed(2)} s</small>{i > 0 && <Button onClick={() => { s.set({ pins: null }); edit(layer, 'Take a drawing out', (x) => { x.poses = x.poses!.filter((y) => y.frame !== q.frame); if (!x.poses.length) delete x.poses; }); }}>Take out</Button>}</div>
      {i > 0 && <Check label={`Bend into ${name(q.assetId)}`} value={good || wait} onChange={(on) => { if (!on) { s.set({ pins: null }); edit(layer, 'Do not bend', (x) => { const y = poseOf(x, q.frame); if (y) delete y.bend; }); } else void work([q.frame], () => run(layer, [{ frame: q.frame }], 'Bend drawings')); }} />}
      {wait && <p class="hint">Matching the two drawings…</p>}
      {good && !wait && <><p class={`hint verdict ${v}`}>{SAYS[v!]}{v === 'jumps' ? '. One more drawing in the middle would help.' : v === 'look' ? '. If a hand or a foot jumps, show where it goes.' : '.'}</p>
        <div class="two"><Num label="Takes" suffix="s" digits={2} step={0.04} min={1 / fps} max={20} value={b.over / fps} onChange={(x) => edit(layer, 'How long it bends', (y) => { const z = poseOf(y, q.frame)?.bend; if (z) z.over = Math.max(1, Math.round(x * fps)); }, 'over')} /><Select label="How" value={b.ease} options={EASED.some((e) => e.id === b.ease) ? EASED : [...EASED, { id: b.ease, name: b.ease }]} onChange={(x) => edit(layer, 'How it bends', (y) => { const z = poseOf(y, q.frame)?.bend; if (z) z.ease = x as Ease; })} /></div>
        <div class="row-buttons"><Button onClick={() => s.seek(layer.start + q.frame - Math.ceil(Math.min(b.over, q.frame - from.frame) / 2))}>Halfway</Button><Button onClick={() => { if (pinning) s.set({ pins: null }); else { s.seek(layer.start + Math.max(from.frame, q.frame - b.over - 1)); s.set({ pins: { layer: layer.id, frame: q.frame } }); } }}>{pinning ? 'Done' : 'Show where things go'}</Button>{b.pins.length > 0 && <Button onClick={() => void work([q.frame], () => run(layer, [{ frame: q.frame, pins: [] }], 'Forget what was shown'))}>Forget what was shown</Button>}</div>
        {pinning && <p class="hint">The next drawing shines through. Drag from a hand, a foot or a nose to where it is on that drawing.</p>}</>}
    </div>; })}
    <Select label={many ? 'Another drawing, at the playhead' : 'Next drawing, at the playhead'} value="" options={[{ id: '', name: pictures.length > 1 ? 'Choose a picture…' : 'Bring in another picture first' }, ...pictures.filter((a) => a.id !== up?.assetId).map((a) => ({ id: a.id, name: a.name }))]} onChange={(id) => { if (id) add(id); }} />
    {!many && <div class="row-buttons"><Button disabled={busy.includes(-1)} onClick={() => void sheet()} tip="For a picture with four poses, two above and two below">{busy.includes(-1) ? 'Cutting and matching…' : 'It is a sheet of four poses'}</Button></div>}
  </div>;
}

/** Pairs of places on the stage: where something is, and where it is on the next drawing, which shines through. */
export function PinHandles({ layer, c, frame, matrix, scale, at }: { layer: Layer; c: Picture; frame: number; matrix: Matrix; scale: number; at: (e: { clientX: number; clientY: number }) => [number, number] }) {
  const s = studio, all = drawings(c), i = all.findIndex((q) => q.frame === frame), to = all[i], kept: Bend | undefined = to?.bend, [mine, setMine] = useState<Pin[] | null>(null), [url, setUrl] = useState<string | null>(null), pins = mine ?? kept?.pins ?? [], back = invert(matrix);
  useEffect(() => { let on = true; if (to) void s.media.url(to.assetId).then((u) => { if (on) setUrl(u ?? null); }); return () => { on = false; }; }, [to?.assetId]);
  if (!to || i < 1) return null; const box = boxOf(to), show = (q: readonly [number, number]) => apply(matrix, q[0], q[1]), read = (e: { clientX: number; clientY: number }): [number, number] => { const [x, y] = apply(back, ...at(e)); return [Math.round(x * 10) / 10, Math.round(y * 10) / 10]; };
  const keep = (next: Pin[]) => { setMine(next); s.note('Matching the two drawings…'); void run(layer, [{ frame, pins: next }], 'Show where it goes').then((r) => { setMine((m) => (m === next ? null : m)); if (r) s.note(`${SAYS[r[0].result]}.`); }); };
  const pull = (e: PointerEvent, base: Pin[], n: number, end: 'from' | 'to') => { e.stopPropagation(); let now = base; drag(e, (_x, _y, m) => { const q = read(m); now = base.map((v, j) => (j === n ? { ...v, [end]: q } : v)); setMine(now); }, (moved) => { if (moved) keep(now); else if (base !== pins) setMine(null); }); };
  return <g class="pins">
    {url && <image class="ghost" href={url} x={box[0]} y={box[1]} width={box[2]} height={box[3]} preserveAspectRatio="none" transform={`matrix(${matrix.join(' ')})`} />}
    <rect class="paint" x={0} y={0} width={s.project.width} height={s.project.height} onPointerDown={(e) => { const q = read(e); pull(e, [...pins, { from: q, to: q }], pins.length, 'to'); }} />
    {pins.map((v, n) => { const [a, b] = [show(v.from), show(v.to)], gone = () => keep(pins.filter((_, j) => j !== n)); return <g key={n}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke-width={2.4 / scale} /><circle class="handle pin from" cx={a[0]} cy={a[1]} r={5 / scale} stroke-width={1.6 / scale} onPointerDown={(e) => pull(e, pins, n, 'from')} onDblClick={gone}><title>Here now. Double-click takes it away</title></circle><circle class="handle pin" cx={b[0]} cy={b[1]} r={7 / scale} stroke-width={1.6 / scale} onPointerDown={(e) => pull(e, pins, n, 'to')} onDblClick={gone}><title>Here on the next drawing. Double-click takes it away</title></circle></g>; })}
  </g>;
}

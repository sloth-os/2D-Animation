import { useEffect, useRef, useState } from 'preact/hooks';
import type { Detail } from '../engine/details.ts';
import type { Asset } from '../engine/types.ts';
import { BRAINS } from '../agents/models.ts';
import { spokenBefore, wanted } from '../review/find.ts';
import { Button, drag, studio, Text } from './common.tsx';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), round = (v: number) => Math.round(v * 1000) / 1000;
/** Names for what is painted in a picture. Drag over a thing to frame it, and write what the lines call it. */
export function DetailsPanel({ asset }: { asset: Asset }) {
  const all = asset.details ?? [], [url, setUrl] = useState<string | null>(null), [mine, setMine] = useState<Detail[] | null>(null), box = useRef<HTMLDivElement>(null), shown = mine ?? all;
  useEffect(() => { let on = true; void studio.media.url(asset.id).then((u) => { if (on) setUrl(u ?? null); }); return () => { on = false; }; }, [asset.id]);
  const save = (label: string, next: Detail[], merge?: string) => studio.store.update(label, (d) => { const a = d.assets.find((x) => x.id === asset.id); if (a) { if (next.length) a.details = next; else delete a.details; } }, merge);
  const read = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)] as const; };
  const pull = (e: PointerEvent, base: Detail[], change: (d: Detail[], x: number, y: number) => Detail[], label: string) => { e.stopPropagation(); let now = base; const [x0, y0] = read(e); drag(e, (_x, _y, m) => { const [x, y] = read(m); now = change(base, x - x0, y - y0); setMine(now); }, (moved) => { setMine(null); if (moved && now.every((q) => q.width > 0.01 && q.height > 0.01)) save(label, now); }); };
  const draw = (e: PointerEvent) => { const [x, y] = read(e); pull(e, all, (d, dx, dy) => [...d, { name: `Detail ${d.length + 1}`, x: round(Math.min(x, x + dx)), y: round(Math.min(y, y + dy)), width: round(Math.abs(dx)), height: round(Math.abs(dy)) }], 'Name a detail'); };
  const move = (e: PointerEvent, n: number) => pull(e, all, (d, dx, dy) => d.map((q, i) => (i === n ? { ...q, x: round(clamp(q.x + dx, 0, 1 - q.width)), y: round(clamp(q.y + dy, 0, 1 - q.height)) } : q)), 'Move a detail');
  const finder = studio.finder, b = studio.settings.brain, others = spokenBefore(studio.project), lines = wanted(studio.project, asset.id).lines.length, unsure = finder.unsure?.assetId === asset.id ? finder.unsure.names : [];
  return <div class="details"><h4>What is in the picture</h4><p class="hint">Drag closely around a window, a door or a tree and write its name. A camera that cuts then shows it when a line speaks of it, in every scene with this picture.</p>
    <div class="canvas" ref={box} style={{ aspectRatio: `${asset.width ?? 16} / ${asset.height ?? 9}` }} onPointerDown={draw}>{url && <img src={url} alt="" draggable={false} />}{shown.map((d, i) => <div key={i} class="spot" style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }} onPointerDown={(e) => move(e, i)}><span>{d.name}</span></div>)}</div>
    {all.map((d, i) => <div class="line-row" key={i}><Text label={i ? 'Name' : 'Name, or several with commas'} value={d.name} onChange={(v) => save('Name a detail', all.map((q, j) => (j === i ? { ...q, name: v } : q)), `detail-${asset.id}-${i}`)} /><Button icon="trash" tip={`Forget ${d.name}`} onClick={() => save('Forget a detail', all.filter((_, j) => j !== i))} /></div>)}
    <div class="row-buttons"><Button onClick={() => save('Name a detail', [...all, { name: `Detail ${all.length + 1}`, x: 0.35, y: 0.35, width: 0.3, height: 0.3 }])}>Name a detail</Button>{asset.kind === 'image' && b.model && !finder.busy && <Button icon="spark" onClick={() => void finder.run([asset.id])}>Find them</Button>}</div>
    {asset.kind === 'image' && (finder.busy ? <div class="working" role="status"><span>{finder.stage}</span><progress max={finder.total || 1} value={finder.done} /><Button onClick={() => finder.stop()}>Stop</Button></div>
      : !b.model ? <p class="hint">A language model that sees pictures can find them for you. <button type="button" class="link" onClick={() => studio.set({ dialog: 'settings' })}>Choose one in Settings</button></p>
      : <p class="hint">{b.model} ({BRAINS[b.brain].label}) looks {lines ? 'for what the lines speak of' : 'for what stands out, because no line is spoken here yet'}. It gets this picture, and each thing it finds once more from near.{BRAINS[b.brain].needsKey ? ' Your provider charges for that.' : ''}{others.length > 1 && <> <button type="button" class="link" onClick={() => void finder.run(others)}>Search all {others.length} pictures with lines</button></>}</p>)}
    {unsure.length > 0 && <p class="hint">Not sure where: {unsure.join(', ')}. Frame {unsure.length > 1 ? 'them' : 'it'} yourself if you see {unsure.length > 1 ? 'them' : 'it'}.</p>}
    {finder.error && <p class="hint bad" role="alert">{finder.error}</p>}
  </div>;
}

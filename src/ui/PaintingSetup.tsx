import type { Draft } from 'immer';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Painting } from '../engine/space/painting.ts';
import type { V2 } from '../engine/space/vec.ts';
import { Button, Check, Dialog, drag, Num, studio, Text } from './common.tsx';

type Way = 'horizon' | 'wall' | 'cut' | 'sky';
const SAYS: Record<Way, string> = {
  horizon: 'Drag the cross to where the lines of the ground meet, far away. In a room or a street, all lines that run away from you meet there.',
  wall: 'Drag from one corner of the back wall to the other. For a street, take the far end of it, up to the sky.',
  cut: 'Draw round something that stands by itself: a tree, a table, the moon. Then people can walk behind it, and the camera sees past it.',
  sky: 'Draw round the sky, with the mountains in it. It stays far away while the camera goes down the street.',
};
/** The outline without points that change nothing. */
export function thinned(line: V2[], off = 0.0016): V2[] { if (line.length < 4) return line; const a = line[0], b = line[line.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); let far = 0, k = 0; line.forEach((p, i) => { const d = L < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L; if (d > far) { far = d; k = i; } }); if (far < off) return [a, b]; return [...thinned(line.slice(0, k + 1), off).slice(0, -1), ...thinned(line.slice(k), off)]; }
/** Tells the studio by hand how a painting lies in depth. */
export function PaintingSetup({ painting: p, change, close }: { painting: Painting; change: (label: string, fn: (d: Draft<Painting>) => void) => void; close: () => void }) {
  const [url, setUrl] = useState<string | null>(null), [way, setWay] = useState<Way>('horizon'), [line, setLine] = useState<V2[] | null>(null), [done, setDone] = useState(false), [name, setName] = useState(''), [loose, setLoose] = useState(true), [far, setFar] = useState(false), [away, setAway] = useState(1000), box = useRef<SVGSVGElement>(null), wide = 16, high = 9;
  useEffect(() => { let on = true; void studio.media.url(p.assetId).then((u) => { if (on) setUrl(u ?? null); }); return () => { on = false; }; }, [p.assetId]);
  const at = (e: { clientX: number; clientY: number }): V2 => { const r = box.current!.getBoundingClientRect(), v = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1e4) / 1e4; return [v((e.clientX - r.left) / r.width), v((e.clientY - r.top) / r.height)]; }, wall = (a: V2, b: V2): Painting['room'] => [Math.min(a[0], b[0]), Math.min(a[1], b[1], p.horizon - 0.02), Math.max(a[0], b[0], Math.min(a[0], b[0]) + 0.03), Math.min(0.99, Math.max(a[1], b[1], p.horizon + 0.012))], pts = (l: V2[]) => l.map((q) => `${q[0] * wide},${q[1] * high}`).join(' '), forget = () => { setLine(null); setDone(false); setName(''); };
  const down = (e: PointerEvent) => {
    const a = at(e); if (way === 'horizon') { const put = (q: V2) => change('Move the horizon', (d) => { d.centre = Math.max(0.02, Math.min(0.98, q[0])); d.horizon = Math.max(d.room ? d.room[1] + 0.02 : 0.02, Math.min(d.room ? d.room[3] - 0.012 : 0.95, q[1])); }); put(a); drag(e, (_x, _y, m) => put(at(m))); return; }
    if (way === 'wall') { drag(e, (_x, _y, m) => { const b = at(m); change('Change the back wall', (d) => { d.room = wall(a, b); }); }); return; }
    forget(); let l: V2[] = [a]; setLine(l); drag(e, (_x, _y, m) => { const b = at(m), z = l[l.length - 1]; if (Math.hypot((b[0] - z[0]) * wide, (b[1] - z[1]) * high) < 0.03) return; l = [...l, b]; setLine(l); }, () => { const t = thinned(l); if (t.length < 3) { forget(); return; } setLine(t); if (way === 'sky') { change('Say where the sky is', (d) => { d.sky = t; }); forget(); } else setDone(true); });
  };
  const keep = () => { if (!line) return; const says = name.trim() || `Piece ${p.cut.length + 1}`; change(`Cut out ${says}`, (d) => { const i = d.cut.findIndex((c) => c.name.toLowerCase() === says.toLowerCase()), made = { id: i < 0 ? `cut${Date.now().toString(36)}` : d.cut[i].id, name: says, outline: line, ...(loose && { loose: true }), ...(far && { away }) }; if (i < 0) d.cut.push(made as never); else d.cut[i] = made as never; }); forget(); };
  return <Dialog title="How the painting lies in depth" wide onClose={close} footer={<Button kind="primary" onClick={close}>Done</Button>}>
    <div class="paint-setup"><div class="ways" role="group" aria-label="What to show">{([['horizon', 'Horizon'], ['wall', 'Back wall'], ['cut', 'Cut something out'], ['sky', 'Sky']] as [Way, string][]).map(([id, label]) => <Button key={id} on={way === id} onClick={() => { setWay(id); forget(); }}>{label}</Button>)}</div>
      <p class="hint">{SAYS[way]}</p>
      <div class="pic">{url ? <img src={url} alt="The painting" draggable={false} /> : <p class="hint">The painting is being opened.</p>}<svg ref={box} viewBox={`0 0 ${wide} ${high}`} preserveAspectRatio="none" role="img" aria-label="Draw on the painting" onPointerDown={down}>
        {p.sky && <polygon class="sky" points={pts(p.sky)} />}{p.cut.map((c) => c.outline && <polygon key={c.id} class="cut" points={pts(c.outline)}><title>{c.name}</title></polygon>)}
        {p.room && <><rect class="wall" x={p.room[0] * wide} y={p.room[1] * high} width={(p.room[2] - p.room[0]) * wide} height={(p.room[3] - p.room[1]) * high} />{([[0, 1], [2, 1], [0, 3], [2, 3]] as const).map(([a, b]) => { const x = p.room![a] - p.centre, y = p.room![b] - p.horizon; return <line key={`${a}${b}`} class="wall" x1={p.room![a] * wide} y1={p.room![b] * high} x2={(p.centre + x * 20) * wide} y2={(p.horizon + y * 20) * high} />; })}</>}
        <line class="far" x1={0} x2={wide} y1={p.horizon * high} y2={p.horizon * high} /><line class="far" x1={p.centre * wide} x2={p.centre * wide} y1={(p.horizon - 0.06) * high} y2={(p.horizon + 0.06) * high} />{line && <polygon class="new" points={pts(line)} />}</svg></div>
      {done && <div class="one"><Text label="What is it" value={name} onChange={setName} /><Check label="Find its real edge" hint="Draw a little outside. The sky between its branches is let through" value={loose} onChange={setLoose} /><Check label="It is far away and does not stand on the ground" hint="The moon, the sun, a cloud" value={far} onChange={setFar} />{far && <Num label="How far" suffix="m" min={0.5} max={2000} value={away} onChange={setAway} />}<div class="row-buttons"><Button kind="primary" onClick={keep}>Cut it out</Button><Button onClick={forget}>Draw it again</Button></div></div>}
      {way === 'sky' && p.sky && <div class="row-buttons"><Button onClick={() => change('Take the sky away', (d) => { delete d.sky; })}>No far sky</Button></div>}{way === 'wall' && p.room && <div class="row-buttons"><Button onClick={() => change('Make it open', (d) => { delete d.room; })}>It is open land</Button></div>}</div>
  </Dialog>;
}

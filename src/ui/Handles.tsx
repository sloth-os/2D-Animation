import type { Draft } from 'immer';
import { useState } from 'preact/hooks';
import { sample } from '../engine/anim.ts';
import { spineAt } from '../engine/bend.ts';
import { moved, pulled, redrawn, strokeAt, strokesIn, trimmed, widened } from '../engine/lines.ts';
import { poured } from '../engine/pour.ts';
import { apply, cameraMatrix, invert, multiply, placeOf, type Matrix } from '../engine/render.ts';
import { lineOf, ringsOf, simplify, smooth, spline, strokesBounds, widthOf } from '../engine/strokes.ts';
import type { Bender, Layer, Stroke } from '../engine/types.ts';
import { drag, studio } from './common.tsx';
import { editLayer, editStrokes, inView, pick, picked } from './edit.ts';

type Spot = { clientX: number; clientY: number };
type At = (e: Spot) => [number, number];
/** What a hand is doing right now, seen on the picture but not in the film yet: a frame around lines, or a line drawn over another. */
let frame: [number, number, number, number] | null = null, trail: number[] = [];
const show = (f: typeof frame, t: number[] = []) => { frame = f; trail = t; studio.emit(); };

/** A press on the drawing with the tool for lines. `read` gives places on the drawing, `near` how many pixels of the screen one of its pixels takes. */
export function grabLine(e: PointerEvent, read: At, near: number) {
  const v = inView(); if (!v?.source) { studio.note('There is no drawing here yet.'); return; } const { lineWay: way, reach } = studio.ui, base = v.strokes, [x, y] = read(e), hit = strokeAt(base, x, y, 9 / near), merge = `line-${Date.now()}`, end = () => editStrokes('Change lines', poured, merge, false);
  if (way === 'redraw') {
    const path = [x, y, 1]; show(null, path);
    drag(e, (_x, _y, m) => { for (const c of m.getCoalescedEvents?.().length ? m.getCoalescedEvents() : [m]) { const [a, b] = read(c); path.push(a, b, m.pointerType === 'pen' ? 0.12 + 0.88 * c.pressure ** 0.8 : 1); } show(null, path); }, (went) => { show(null); if (!went || path.length < 9) return; const line = simplify(smooth(path, (2 + studio.ui.steady * 1.6) / near), 0.35 / Math.max(0.3, near)), r = redrawn(base, line, 26 / near, picked()); if (!r) { studio.note('Begin and end on the line that you want to draw again.'); return; } editStrokes('Draw a line again', () => r.strokes); pick([r.index]); }); return;
  }
  if (!hit) {
    // Nothing under the pointer: a frame is drawn around lines.
    const was = e.shiftKey ? picked() : []; if (!was.length) pick([]); drag(e, (_x, _y, m) => show([x, y, ...read(m)]), (went) => { const f = frame; show(null); if (went && f) pick([...was, ...strokesIn(base, ...f)]); }); return;
  }
  if (way === 'trim') { if (base[hit.index].tool === 'fill') return; editStrokes('Trim a line', (s) => trimmed(s, hit.index, hit.at)); pick([]); return; }
  let list = picked(); if (e.shiftKey) { pick(list.includes(hit.index) ? list.filter((i) => i !== hit.index) : [...list, hit.index]); return; } if (!list.includes(hit.index)) { list = [hit.index]; pick(list); }
  if (way === 'pull') drag(e, (_x, _y, m) => { const [a, b] = read(m); editStrokes('Bend a line', () => base.map((s, i) => (i === hit.index ? pulled(s, s.tool === 'fill' ? nearestOnFill(s, x, y) : hit.at, a - x, b - y, reach) : s)), merge, false); }, (went) => went && end());
  else if (way === 'width') drag(e, (dx, dy) => { const k = Math.exp((dx - dy) / 120), set = new Set(list); editStrokes('Change how thick', () => base.map((s, i) => (i === hit.index && list.length === 1 ? widened(s, hit.at, k, reach) : set.has(i) && s.tool !== 'fill' ? { ...s, size: Math.max(0.3, Math.round(s.size * k * 100) / 100) } : s)), merge, false); }, (went) => went && end());
  else { const set = new Set(list); drag(e, (_x, _y, m) => { const [a, b] = read(m); editStrokes('Move lines', () => base.map((s, i) => (set.has(i) ? moved(s, [1, 0, 0, 1, a - x, b - y]) : s)), merge, false); }, (went) => went && end()); }
}
function nearestOnFill(s: Stroke, x: number, y: number) { let best = 0, d = Infinity; for (let i = 0; i < s.points.length; i += 3) { const q = Math.hypot(s.points[i] - x, s.points[i + 1] - y); if (q < d) { d = q; best = i / 3; } } return best; }

const pathOf = (s: Stroke) => { const d = (c: ArrayLike<number>, step: number) => { let out = ''; for (let i = 0; i < c.length; i += step) out += `${i ? 'L' : 'M'}${Math.round(c[i] * 10) / 10} ${Math.round(c[i + 1] * 10) / 10}`; return out; }; return s.tool === 'fill' ? ringsOf(s).map((r) => `${d(s.seed ? r : spline(r, true), 3)}Z`).join('') : d(lineOf(s.points).c, 3); };
/** The lines in hand and the one under the pointer, and a frame to turn and size them by. */
export function LineMarks({ matrix, scale, hover, at }: { matrix: Matrix; scale: number; hover: [number, number] | null; at: At }) {
  const v = inView(); if (!v?.source) return null; const list = picked(), near = scale * Math.hypot(matrix[0], matrix[1]), inv = invert(matrix), over = hover && !frame && !trail.length ? strokeAt(v.strokes, ...apply(inv, ...hover), 9 / near) : null, box = studio.ui.lineWay === 'move' && list.length ? strokesBounds(list.map((i) => v.strokes[i])) : null, base = v.strokes, set = new Set(list), way = studio.ui.lineWay;
  const change = (e: PointerEvent, name: string, make: (from: [number, number], to: [number, number], m: PointerEvent) => Matrix) => { e.stopPropagation(); const from = apply(inv, ...at(e)), merge = `lines-${Date.now()}`; drag(e, (_x, _y, m) => { const k = make(from, apply(inv, ...at(m)), m); editStrokes(name, () => base.map((s, i) => (set.has(i) ? moved(s, k, true) : s)), merge, false); }, (went) => went && editStrokes(name, poured, merge, false)); };
  const about = (cx: number, cy: number, m: [number, number, number, number]): Matrix => [m[0], m[1], m[2], m[3], cx - m[0] * cx - m[2] * cy, cy - m[1] * cx - m[3] * cy];
  return <g class="lines" transform={`matrix(${matrix.join(' ')})`}>
    {list.map((i) => <path key={i} class="on" d={pathOf(v.strokes[i])} stroke-width={2 / near} />)}
    {over && !set.has(over.index) && <path class="near" d={pathOf(v.strokes[over.index])} stroke-width={2 / near} />}
    {over && (way === 'pull' || way === 'width') && v.strokes[over.index].tool !== 'fill' && <circle class="spot" cx={over.x} cy={over.y} r={Math.max(4 / near, widthOf(v.strokes[over.index]) / 2 + 2 / near)} stroke-width={1.6 / near} />}
    {frame && <rect class="frame" x={Math.min(frame[0], frame[2])} y={Math.min(frame[1], frame[3])} width={Math.abs(frame[2] - frame[0])} height={Math.abs(frame[3] - frame[1])} stroke-width={1.4 / near} />}
    {trail.length > 3 && <polyline class="near" points={Array.from({ length: trail.length / 3 }, (_, i) => `${trail[i * 3]},${trail[i * 3 + 1]}`).join(' ')} stroke-width={2.5 / near} />}
    {box && <g class="sel" stroke-width={1.4 / near}><polygon points={`${box.x},${box.y} ${box.x + box.width},${box.y} ${box.x + box.width},${box.y + box.height} ${box.x},${box.y + box.height}`} />
      {[[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, w], i) => { const x = box.x + box.width * u, y = box.y + box.height * w, cx = box.x + box.width * (1 - u), cy = box.y + box.height * (1 - w); return <rect key={i} class="handle" x={x - 5 / near} y={y - 5 / near} width={10 / near} height={10 / near} onPointerDown={(e) => change(e, 'Size lines', (_f, to, m) => { let kx = Math.abs(x - cx) < 1 ? 1 : (to[0] - cx) / (x - cx), ky = Math.abs(y - cy) < 1 ? 1 : (to[1] - cy) / (y - cy); if (!m.altKey) { const k = Math.max(0.02, (Math.abs(kx) * box.width + Math.abs(ky) * box.height) / (box.width + box.height)); kx = ky = k; } return about(cx, cy, [kx, 0, 0, ky]); })} />; })}
      <circle class="handle turn" cx={box.x + box.width / 2} cy={box.y - 26 / near} r={6 / near} onPointerDown={(e) => { const cx = box.x + box.width / 2, cy = box.y + box.height / 2; change(e, 'Turn lines', (f, to, m) => { let a = Math.atan2(to[1] - cy, to[0] - cx) - Math.atan2(f[1] - cy, f[0] - cx); if (m.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); return about(cx, cy, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a)]); }); }} /></g>}
  </g>;
}

const putKey = (b: Draft<Bender>, frame: number, to: number[]) => { const i = b.keys.findIndex((k) => k.frame >= frame), key = { frame, ease: 'inOut' as const, to }; if (i < 0) b.keys.push(key); else if (b.keys[i].frame === frame) b.keys[i].to = to; else b.keys.splice(i, 0, key); };
const tidy = (v: number) => Math.round(v * 10) / 10;
/** Pulls the end of a chain to a point; the pieces keep their lengths (after Aristidou and Lasenby's FABRIK). */
function reach(points: number[], x: number, y: number): number[] {
  const n = points.length / 2, p = points.slice(), long = Array.from({ length: n - 1 }, (_, i) => Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1])), all = long.reduce((a, b) => a + b, 0), far = Math.hypot(x - p[0], y - p[1]) || 1; if (far > all) { x = p[0] + ((x - p[0]) * all) / far; y = p[1] + ((y - p[1]) * all) / far; }
  const pull = (i: number, j: number, l: number) => { const dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1], d = Math.hypot(dx, dy) || 1; p[j * 2] = p[i * 2] + (dx / d) * l; p[j * 2 + 1] = p[i * 2 + 1] + (dy / d) * l; };
  for (let k = 0; k < 30; k++) { p[n * 2 - 2] = x; p[n * 2 - 1] = y; for (let i = n - 1; i > 0; i--) pull(i, i - 1, long[i - 1]); p[0] = points[0]; p[1] = points[1]; for (let i = 0; i < n - 1; i++) pull(i, i + 1, long[i]); if (Math.hypot(p[n * 2 - 2] - x, p[n * 2 - 1] - y) < 0.2) break; } return p.map(tidy);
}
/** The spine of a drawing on the stage: laid with one drag, then bent by its points. */
export function BendHandles({ layer, matrix, scale, at }: { layer: Layer; matrix: Matrix; scale: number; at: At }) {
  const c = layer.content, [line, setLine] = useState<number[] | null>(null); if (c.type !== 'drawing') return null; const inv = invert(matrix), read = (e: Spot) => apply(inv, ...at(e)), p = studio.project, laying = !c.bend || studio.ui.spine === 'lay', f = studio.ui.frame;
  const curve = (q: number[]) => { const pts: number[] = []; for (let i = 0; i < q.length; i += 2) pts.push(...apply(matrix, q[i], q[i + 1]), 1); const s = spline(pts, false, undefined, false), out: string[] = []; for (let i = 0; i < s.length; i += 3) out.push(`${s[i]},${s[i + 1]}`); return out.join(' '); };
  if (!c.bend) return <g class="spine"><rect class="paint" x={-p.width * 2} y={-p.height * 2} width={p.width * 5} height={p.height * 5} onPointerDown={(e) => { e.stopPropagation(); const a = read(e); drag(e, (_x, _y, m) => { const b = read(m); setLine(Array.from({ length: 4 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / 3, a[1] + ((b[1] - a[1]) * i) / 3]).flat().map(tidy)); }, (went) => { setLine((l) => { if (went && l && Math.hypot(l[6] - l[0], l[7] - l[1]) > 12) editLayer(layer.id, 'Give it a spine', (d) => { if (d.content.type === 'drawing') d.content.bend = { rest: l, keys: [] }; }); return null; }); }); }} />{line && <polyline points={curve(line)} stroke-width={3 / scale} />}</g>;
  const bend = c.bend, now = laying ? bend.rest : spineAt(bend, f), n = now.length / 2;
  const grab = (e: PointerEvent, i: number) => {
    e.stopPropagation(); const base = now.slice(), from = read(e); drag(e, (_x, _y, m) => {
      const [x, y] = read(m), dx = x - from[0], dy = y - from[1], next = !laying && i === n - 1 && n > 2 && !m.altKey ? reach(base, base[i * 2] + dx, base[i * 2 + 1] + dy) : base.map((v, k) => { const j = Math.floor(k / 2); return tidy(j === i || (!laying && j > i && !m.altKey) || (!laying && i === 0 && !m.altKey) ? v + (k % 2 ? dy : dx) : v); });
      editLayer(layer.id, laying ? 'Lay the spine' : 'Bend it', (d) => { if (d.content.type !== 'drawing' || !d.content.bend) return; if (laying) { const shift = next.map((v, k) => v - base[k]); d.content.bend.rest = next; for (const k of d.content.bend.keys) k.to = k.to.map((v, q) => tidy(v + shift[q])); } else putKey(d.content.bend, studio.ui.frame, next); }, `spine-${e.timeStamp}`);
    });
  };
  // A press beside a point takes the nearest one, and one far from all of them leaves everything as it is.
  const nearest = (e: PointerEvent) => { e.stopPropagation(); const q = at(e); let best = -1, far = 30 / scale; for (let i = 0; i < n; i++) { const [x, y] = apply(matrix, now[i * 2], now[i * 2 + 1]), d = Math.hypot(x - q[0], y - q[1]); if (d < far) { far = d; best = i; } } if (best >= 0) grab(e, best); };
  return <g class="spine"><rect class="paint" x={-p.width * 2} y={-p.height * 2} width={p.width * 5} height={p.height * 5} onPointerDown={(e) => { if (!e.button) nearest(e); }} />{!laying && <polyline class="rest" points={curve(bend.rest)} stroke-width={1.5 / scale} />}<polyline points={curve(now)} stroke-width={3 / scale} />{Array.from({ length: n }, (_, i) => { const [x, y] = apply(matrix, now[i * 2], now[i * 2 + 1]); return <circle key={i} class={`handle joint ${i === n - 1 ? 'grip' : ''}`} cx={x} cy={y} r={7 / scale} stroke-width={1.6 / scale} onPointerDown={(e) => grab(e, i)}><title>{laying ? 'Drag it to where the drawing bends' : i === n - 1 ? 'Pull the end. With Alt only this point moves' : i ? 'Drag it, and what comes after goes along' : 'Drag the whole spine'}</title></circle>; })}</g>;
}

/** The way a layer goes through the picture: a dot for every frame, so that its spacing shows, and handles that bend it. */
export function PathHandles({ scale, at, whole }: { scale: number; at: At; whole: boolean }) {
  const layer = studio.layer, { project: p, scene } = studio, f = studio.ui.frame; if (!layer || layer.held || layer.locked) return null; const { x, y } = layer.transform, frames = [...new Set([...x.keys, ...y.keys].map((k) => k.frame))].sort((a, b) => a - b); if (frames.length < 2 || frames.length > 60) return null;
  const up = layer.parent ? scene.layers.find((l) => l.id === layer.parent) : undefined, plane = placeOf(p, scene, layer, f).plane, cam: Matrix = plane.pinned || whole ? [1, 0, 0, 1, 0, 0] : cameraMatrix(p, scene.camera, f, plane.depth), [px, py] = layer.pivot ?? [0, 0], from = (g: number): Matrix => (up ? multiply(cam, placeOf(p, scene, up, g).matrix) : cam), spot = (g: number) => apply(from(g), sample(x, g) + px, sample(y, g) + py);
  const first = frames[0], last = frames[frames.length - 1], step = Math.max(1, Math.ceil((last - first) / 400)), dots: { g: number; q: [number, number] }[] = []; for (let g = first; g <= last; g += step) dots.push({ g, q: spot(g) }); if (dots[dots.length - 1].g !== last) dots.push({ g: last, q: spot(last) });
  const key = (a: 'x' | 'y', g: number) => layer.transform[a].keys.find((k) => k.frame === g), all = Math.max(...dots.map((d) => Math.abs(d.q[0] - dots[0].q[0]) + Math.abs(d.q[1] - dots[0].q[1]))); if (all < 2) return null;
  const both = (l: Draft<Layer>, g: number) => (['x', 'y'] as const).map((a) => { const t = l.transform[a]; let k = t.keys.find((q) => q.frame === g); if (!k) { const v = sample(layer.transform[a], g), near = (a === 'x' ? key('y', g) : key('x', g)); k = { frame: g, value: v, ease: near?.ease ?? 'inOut', ...(near?.curve && { curve: [...near.curve] as [number, number, number, number] }) }; t.keys.push(k); t.keys.sort((u, w) => u.frame - w.frame); k = t.keys.find((q) => q.frame === g)!; } return k; });
  const move = (e: PointerEvent, g: number) => { e.stopPropagation(); const inv = invert(from(g)), a = apply(inv, ...at(e)), was = [sample(x, g), sample(y, g)], arm = e.altKey, merge = `path-${e.timeStamp}`; drag(e, (_x, _y, m) => { const b = apply(inv, ...at(m)), d = [b[0] - a[0], b[1] - a[1]]; editLayer(layer.id, arm ? 'Bend the way' : 'Move a key', (l) => { both(l, g).forEach((k, i) => { if (arm) { k.out = tidy(d[i]); k.in = tidy(-d[i]); } else k.value = tidy(was[i] + d[i]); }); }, merge); }, (went) => { if (!went) studio.seek(g); }); };
  const lean = (e: PointerEvent, g: number, side: 'out' | 'in') => { e.stopPropagation(); const inv = invert(from(g)), at0 = [sample(x, g) + px, sample(y, g) + py], merge = `arm-${e.timeStamp}`; drag(e, (_x, _y, m) => { const b = apply(inv, ...at(m)), d = [b[0] - at0[0], b[1] - at0[1]], other = side === 'out' ? 'in' : 'out'; editLayer(layer.id, 'Bend the way', (l) => { const ks = both(l, g), was = Math.hypot(ks[0][other] ?? 0, ks[1][other] ?? 0), now = Math.hypot(...d) || 1; ks.forEach((k, i) => { k[side] = tidy(d[i]); if (!m.altKey && k[other] !== undefined) k[other] = tidy((-d[i] / now) * was); }); }, merge); }); };
  const straight = (g: number) => editLayer(layer.id, 'Straighten the way', (l) => { for (const a of ['x', 'y'] as const) for (const k of l.transform[a].keys) if (k.frame === g) { delete k.in; delete k.out; } });
  return <g class="path"><polyline points={dots.map((d) => d.q.join(',')).join(' ')} stroke-width={1.6 / scale} />
    {step === 1 && dots.map((d) => <circle key={d.g} class={d.g === f ? 'dot now' : 'dot'} cx={d.q[0]} cy={d.q[1]} r={(d.g === f ? 3.4 : 1.8) / scale} />)}
    {frames.map((g) => { const [cx, cy] = spot(g), arms = (['out', 'in'] as const).flatMap((side) => { const u = key('x', g)?.[side], v = key('y', g)?.[side]; return u === undefined && v === undefined ? [] : [{ side, q: apply(from(g), sample(x, g) + px + (u ?? 0), sample(y, g) + py + (v ?? 0)) }]; }); return <g key={g}>
      {arms.map(({ side, q }) => <g key={side}><line x1={cx} y1={cy} x2={q[0]} y2={q[1]} stroke-width={1.4 / scale} /><circle class="handle arm" cx={q[0]} cy={q[1]} r={4.5 / scale} stroke-width={1.4 / scale} onPointerDown={(e) => lean(e, g, side)} onDblClick={() => straight(g)}><title>Bends the way. Alt moves this side alone, a double click makes it straight</title></circle></g>)}
      <rect class={`handle stop ${g === f ? 'now' : ''}`} x={cx - 4.5 / scale} y={cy - 4.5 / scale} width={9 / scale} height={9 / scale} stroke-width={1.4 / scale} transform={`rotate(45 ${cx} ${cy})`} onPointerDown={(e) => move(e, g)}><title>{`Key at frame ${g + 1}: drag it to move it, with Alt to bend the way`}</title></rect></g>; })}
  </g>;
}

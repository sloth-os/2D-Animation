import { cameraMatrix, multiply, placeOf, type Resources } from '../render.ts';
import type { Layer, Project, Scene } from '../types.ts';
import { lineOf, momentAt, tieLines, tieTint, tintOf, viewAt, whereIs } from './draw.ts';
import { wholeOf } from './figures.ts';
import { contours } from './outline.ts';
import type { V } from './shape.ts';
import { runOf } from './takes.ts';
import { floorOf } from './world.ts';

/** A script that rebuilds a physics layer in After Effects: every thing, piece, letter, rope and jelly becomes a shape layer with keys, and the camera moves them all. */
type Mat = readonly [number, number, number, number, number, number] | readonly number[];
interface Track { f: number[]; v: unknown[]; still: number[] }
interface Item { n: string; k: 'ball' | 'path'; d?: number; /** Rings with their points and, for soft outlines, where the curve goes out and comes in. */ p?: V[][]; closed: boolean; fill: number[] | null; line: number[] | null; lw: number; back: number[] | null; bw: number; at?: Track; turn?: Track; size?: number; way?: Track; from: number; to: number }
const paint = (c: string): number[] => { const m = /^#?([0-9a-f]{3,8})/i.exec(c), h = !m ? '888888' : m[1].length < 6 ? [...m[1]].slice(0, 3).map((x) => x + x).join('') : m[1]; return [0, 2, 4].map((i) => Math.round((parseInt(h.slice(i, i + 2), 16) / 255) * 1000) / 1000); };
const R2 = (x: number): number => Math.round(x * 100) / 100, R3 = (x: number): number => Math.round(x * 1000) / 1000;
/** Keys for every picture, but one at each end of a time in which nothing moves. */
function track(rows: { f: number; v: number | V | object }[]): Track {
  const s = rows.map((r) => JSON.stringify(r.v)), t: Track = { f: [], v: [], still: [] }; for (let i = 0; i < rows.length; i++) { const same = i > 0 && s[i] === s[i - 1], next = i + 1 < rows.length && s[i] === s[i + 1]; if (same && (next || i === rows.length - 1)) continue; t.f.push(rows[i].f); t.v.push(rows[i].v); if (!same && next) t.still.push(t.f.length); } return t;
}
/** The outline of a jelly as After Effects wants it: corners, and where the curve leaves and enters them. */
const soft = (p: V[]): V[][] => { const n = p.length, mid = p.map((a, i): V => { const b = p[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }), to = (from: V, q: V): V => [R2(((q[0] - from[0]) * 2) / 3), R2(((q[1] - from[1]) * 2) / 3)]; return [mid.map((v): V => [R2(v[0]), R2(v[1])]), mid.map((v, i) => to(v, p[i])), mid.map((v, i) => to(v, p[(i + 1) % n]))]; };

export interface Handed { script: string; layers: number; keys: number; left: string[] }
export function afterEffects(project: Project, scene: Scene, layer: Layer, res: Resources): Handed {
  const p = wholeOf(project, scene, layer), fps = project.fps, first = layer.start, last = Math.min(scene.duration, layer.end ?? scene.duration) - 1, run = runOf(p, (last - first + 1) / fps), M = p.metre, items: Item[] = [], left: string[] = [], hold = Math.max(1, p.look.hold);
  const style = p.look.style, dark = style === 'blueprint' || style === 'chalk' || style === 'neon', ink = paint(style === 'blueprint' ? '#dcebff' : style === 'chalk' ? '#f4f1e8' : p.look.ink), lw = style === 'flat' || style === 'shaded' ? 0 : p.look.line, plain = style === 'blueprint' || style === 'chalk';
  const base: Mat[] = [], when: ReturnType<typeof momentAt>[] = [], lead = p.follow ? run.things.findIndex((z) => z.id === p.follow && !z.piece) : -1; for (let f = first; f <= last; f++) { const m = placeOf(project, scene, layer, f).matrix, v = lead >= 0 ? viewAt(run, lead, (f - first) / fps) : [0, 0]; base.push(lead >= 0 ? multiply(m, [1, 0, 0, 1, -v[0] * M, -v[1] * M]) as Mat : m); when.push(momentAt(run, (Math.floor((f - first) / hold + 1e-6) * hold) / fps)); }
  const turned = (rows: { f: number; m: Mat }[]) => { let was = 0; const r = rows.map(({ f, m }, i) => { let a = (Math.atan2(m[1], m[0]) * 180) / Math.PI; if (i) a += 360 * Math.round((was - a) / 360); was = a; return { f, v: R2(a) }; }); return { at: track(rows.map(({ f, m }) => ({ f, v: [R2(m[4]), R2(m[5])] as V }))), turn: track(r), size: R3(Math.hypot(rows[0]?.m[0] ?? 1, rows[0]?.m[1] ?? 0)) }; };
  const put = (m: Mat, v: V): V => [R2(m[0] * v[0] + m[2] * v[1] + m[4]), R2(m[1] * v[0] + m[3] * v[1] + m[5])];
  if (p.walls !== 'none' && p.look.ground !== 'none') { const y = floorOf(p) * M, w = p.width / 2, h = p.height / 2; items.push({ n: 'Ground', k: 'path', p: [[[-w, y], [w, y], [w, Math.max(h, y + 2)], [-w, Math.max(h, y + 2)]]], closed: true, fill: p.look.ground && !dark ? paint(p.look.ground) : null, line: lw ? ink : null, lw: R2(lw), back: null, bw: 0, ...turned([{ f: first, m: base[0] }]), from: first, to: last }); }
  const byThing = (i: number): { f: number; m: Mat }[] => { const rows: { f: number; m: Mat }[] = []; for (let f = first; f <= last; f++) { const w = whereIs(when[f - first], i); if (!w.on) { if (rows.length) break; continue; } const c = Math.cos(w.a), s = Math.sin(w.a); rows.push({ f, m: multiply(base[f - first] as never, [c, s, -s, c, w.x * M, w.y * M]) as Mat }); } return rows; };
  p.joints.forEach((j, i) => { if (j.hidden) return; for (const part of [0, 1]) { const rows: { f: number; v: V[] }[] = []; for (let f = first; f <= last; f++) { const l = tieLines(run, when[f - first], i)[part]; if (!l) { if (rows.length) break; continue; } rows.push({ f, v: l.map((v) => put(base[f - first], v)) }); } if (!rows.length) continue; const w = Math.max(2, j.thick * M) * (j.kind === 'spring' ? 0.7 : 1); items.push({ n: `${j.kind[0].toUpperCase()}${j.kind.slice(1)} ${i + 1}`, k: 'path', p: [], closed: false, fill: null, line: plain ? ink : paint(tieTint(j)), lw: R2(plain ? Math.max(1.4, w * 0.4) : w), back: lw && !plain ? ink : null, bw: R2(w + lw * 1.7), way: track(rows.map((r) => ({ f: r.f, v: { v: r.v } }))), from: rows[0].f, to: rows[rows.length - 1].f }); } });
  run.things.forEach((t, i) => {
    if (t.of < 0) return; const b = p.bodies[t.of]; if (b.hidden) return; const rows = byThing(i); if (!rows.length) return; const track_ = t.form.form === 'line', tint = paint(tintOf(b)), l = track_ ? (t.form as { points: V[] }).points : lineOf(t.form), wide = track_ ? (t.form as { thick: number }).thick * M : 0, edge = R2(t.piece ? Math.max(0.8, Math.min(lw * 0.8, t.r * M * 0.12)) : lw);
    items.push({ n: t.piece ? `${b.name}, piece` : b.name, ...(t.form.form === 'ball' ? { k: 'ball' as const, d: R2(t.form.r * 2 * M) } : { k: 'path' as const, p: [l.map((v): V => [R2(v[0] * M), R2(v[1] * M)])] }), closed: track_ ? !!(t.form as { closed?: boolean }).closed : true, fill: track_ || plain ? null : tint, line: track_ ? tint : lw ? ink : null, lw: track_ ? R2(wide) : edge, back: track_ && lw ? ink : null, bw: track_ ? R2(wide + lw * 2) : 0, ...turned(rows), from: rows[0].f, to: rows[rows.length - 1].f });
  });
  /** The line that stood there until its letters fell. */
  const stood = scene.layers.find((x) => x.visible && x.end === first && first > 0 && (x.content.type === 'text' || x.content.type === 'shape' || x.content.type === 'image'))?.start ?? first;
  for (const x of scene.layers) { if (x.parent !== layer.id || !x.rides || !x.visible) continue; const from = x.start, to = Math.min(last, (x.end ?? scene.duration) - 1), rings = contours(project, scene, x, from, res, 0.0015, 240); if (!rings.length || to < from) continue; const rows: { f: number; m: Mat }[] = []; for (let f = from; f <= to; f++) { const m = placeOf(project, scene, x, f).matrix; if (Math.abs(m[4]) > 5e5) { if (rows.length) break; continue; } rows.push({ f, m }); } if (!rows.length) continue; const c = x.content, color = c.type === 'text' ? c.color : c.type === 'shape' ? c.fill : ''; if (!color) left.push(`the picture on ${x.name}, which is a grey shape`); items.push({ n: x.name, k: 'path', p: rings.map((r) => r.map((v): V => [R2(v[0]), R2(v[1])])), closed: true, fill: paint(color || '#8a8f99'), line: null, lw: 0, back: null, bw: 0, ...turned(rows), from: rows[0].f === first ? stood : rows[0].f, to: rows[rows.length - 1].f }); }
  run.blobs.forEach((b, i) => { const P = p.pours[b.pour], rows: { f: number; v: object }[] = []; for (let f = first; f <= last; f++) { const m = when[f - first], o = m.a.blobs[i], z = m.b.blobs[i] ?? o; if (!o) { if (rows.length) break; continue; } const s = soft(Array.from({ length: b.line }, (_, k): V => put(base[f - first], [(o[k * 2] + (z[k * 2] - o[k * 2]) * m.k) * M, (o[k * 2 + 1] + (z[k * 2 + 1] - o[k * 2 + 1]) * m.k) * M]))); rows.push({ f, v: { v: s[0], i: s[1], o: s[2] } }); } if (rows.length) items.push({ n: `Jelly ${i + 1}`, k: 'path', p: [], closed: true, fill: plain ? null : paint(P.color || '#e8527a'), line: lw ? ink : null, lw: R2(lw), back: null, bw: 0, way: track(rows), from: rows[0].f, to: rows[rows.length - 1].f }); });
  const wet = [...new Set(p.pours.filter((q) => q.kind !== 'jelly').map((q) => q.kind))]; left.push(...wet); if (p.smokes.length || p.events.some((e) => e.act === 'blast')) left.push('smoke and fire');
  const cam: { at: { f: number; v: V }[]; turn: { f: number; v: number }[]; size: { f: number; v: V }[] } = { at: [], turn: [], size: [] }; if (!layer.pinned) for (let f = 0; f < scene.duration; f++) { const m = cameraMatrix(project, scene.camera, f, layer.depth ?? 0); cam.at.push({ f, v: [R2(m[4]), R2(m[5])] }); cam.turn.push({ f, v: R2((Math.atan2(m[1], m[0]) * 180) / Math.PI) }); const z = R2(Math.hypot(m[0], m[1]) * 100); cam.size.push({ f, v: [z, z] }); }
  const data = { name: `${scene.name}: ${layer.name}`, w: project.width, h: project.height, fps, frames: scene.duration, paper: paint(scene.background), camera: cam.at.length ? { at: track(cam.at), turn: track(cam.turn), size: track(cam.size) } : null, items }, keys = items.reduce((n, q) => n + (q.at?.f.length ?? 0) + (q.turn?.f.length ?? 0) + (q.way?.f.length ?? 0), 0);
  return { script: SCRIPT(JSON.stringify(data).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`), left), layers: items.length, keys, left };
}
/** Old JavaScript on purpose: the scripts of After Effects know no newer one. Adding to a group makes what was added before invalid, so everything is set at once. */
const SCRIPT = (data: string, left: string[]): string => `// Made by 2D Animation Studio. In After Effects choose File > Scripts > Run Script File and pick this file.
// It makes one composition, with a shape layer and keys for everything that moves.${left.length ? `\n// Not in it: ${left.join(', ').replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '?')}.` : ''}
(function () {
  var D = ${data};
  app.beginUndoGroup("Physics from 2D Animation Studio");
  try {
    var comp = app.project.items.addComp(D.name, D.w, D.h, 1, D.frames / D.fps, D.fps), i;
    comp.bgColor = D.paper;
    function keys(prop, t, make) {
      var times = [], values = [], k;
      for (k = 0; k < t.f.length; k++) { times.push(t.f[k] / D.fps); values.push(make ? make(t.v[k]) : t.v[k]); }
      if (times.length === 1) { prop.setValue(values[0]); return; }
      prop.setValuesAtTimes(times, values);
      for (k = 0; k < t.still.length; k++) { if (t.still[k] <= prop.numKeys) prop.setInterpolationTypeAtKey(t.still[k], KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.HOLD); }
    }
    function shape(q, closed) {
      var s = new Shape();
      s.vertices = q.v;
      if (q.i) { s.inTangents = q.i; s.outTangents = q.o; }
      s.closed = closed;
      return s;
    }
    function stroke(v, color, wide) {
      var s = v.addProperty("ADBE Vector Graphic - Stroke");
      s.property("ADBE Vector Stroke Color").setValue([color[0], color[1], color[2], 1]);
      s.property("ADBE Vector Stroke Width").setValue(wide);
      s.property("ADBE Vector Stroke Line Cap").setValue(2);
      s.property("ADBE Vector Stroke Line Join").setValue(2);
    }
    var lead = comp.layers.addNull(D.frames / D.fps), L, T;
    lead.name = "Camera";
    T = lead.property("ADBE Transform Group");
    T.property("ADBE Anchor Point").setValue([0, 0]);
    T.property("ADBE Position").setValue([0, 0]);
    function add(q) {
      var layer = comp.layers.addShape(), group, v, e, r, tr;
      layer.name = q.n;
      layer.parent = lead;
      group = layer.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
      group.name = q.n;
      v = group.property("ADBE Vectors Group");
      if (q.k === "ball") {
        e = v.addProperty("ADBE Vector Shape - Ellipse");
        e.property("ADBE Vector Ellipse Size").setValue([q.d, q.d]);
      } else if (q.way) {
        e = v.addProperty("ADBE Vector Shape - Group");
        keys(e.property("ADBE Vector Shape"), q.way, function (x) { return shape(x, q.closed); });
      } else {
        for (r = 0; r < q.p.length; r++) {
          e = v.addProperty("ADBE Vector Shape - Group");
          e.property("ADBE Vector Shape").setValue(shape({ v: q.p[r] }, q.closed));
        }
      }
      if (q.line && q.lw > 0) { stroke(v, q.line, q.lw); }
      if (q.back) { stroke(v, q.back, q.bw); }
      if (q.fill) {
        e = v.addProperty("ADBE Vector Graphic - Fill");
        e.property("ADBE Vector Fill Color").setValue([q.fill[0], q.fill[1], q.fill[2], 1]);
        e.property("ADBE Vector Fill Rule").setValue(2);
      }
      tr = layer.property("ADBE Transform Group");
      tr.property("ADBE Anchor Point").setValue([0, 0]);
      if (q.way) {
        tr.property("ADBE Position").setValue([0, 0]);
      } else {
        tr.property("ADBE Scale").setValue([q.size * 100, q.size * 100]);
        keys(tr.property("ADBE Position"), q.at);
        keys(tr.property("ADBE Rotate Z"), q.turn);
      }
      layer.motionBlur = true;
      layer.inPoint = q.from / D.fps;
      layer.outPoint = (q.to + 1) / D.fps;
    }
    for (i = 0; i < D.items.length; i++) { add(D.items[i]); }
    if (D.camera) {
      keys(T.property("ADBE Position"), D.camera.at);
      keys(T.property("ADBE Rotate Z"), D.camera.turn);
      keys(T.property("ADBE Scale"), D.camera.size);
    }
    lead.moveToBeginning();
    comp.openInViewer();
  } catch (err) {
    alert("The physics could not be rebuilt: " + err.toString());
  } finally {
    app.endUndoGroup();
  }
})();
`;

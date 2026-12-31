import { FightHandles } from './Fight.tsx';
import { bentStroke, spineAt } from '../engine/bend.ts';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { sample, setValue } from '../engine/anim.ts';
import { reached } from '../engine/belong.ts';
import { holderOf } from '../engine/hold.ts';
import { apply, contentBox, groupOf, invert, isShown, layerCorners, layerMatrix, multiply, pick, type Matrix } from '../engine/render.ts';
import { drawStroke, simplify, smooth, taper } from '../engine/strokes.ts';
import { mixer } from '../engine/motion/theme.ts';
import type { BrushTool, Ctx, Layer, Stroke } from '../engine/types.ts';
import { FLAT, type Board } from '../studio.ts';
import { figures } from '../engine/space/figure.ts';
import { paintings } from '../engine/space/painting.ts';
import { drawAhead } from './ahead.ts';
import { PhysicsHandles } from './Physics.tsx';
import { Button, drag, studio, useStudio } from './common.tsx';
import { BendHandles, grabLine, LineMarks, PathHandles } from './Handles.tsx';
import { NoteForm, NotePins } from './Notes.tsx';
import { PinHandles } from './Between.tsx';
import { PuppetHandles } from './Puppet.tsx';
import { addStroke, drawingLayer, editLayer, editScene, pourAt } from './edit.ts';

const BRUSHES: BrushTool[] = ['pencil', 'ink', 'marker', 'eraser', 'fill'];
export const isBrush = (t: string): t is BrushTool => BRUSHES.includes(t as BrushTool);
/** Tools that work on what is drawn rather than on whole layers. */
const onDrawing = (t: string) => isBrush(t) || t === 'line' || t === 'pour' || t === 'drop' || t === 'bend';

/** The way from the film's pixels to the screen's, for a board that lies in a room of this size. */
function viewOf(room: { w: number; h: number }, p: { width: number; height: number }, b: Board): { m: Matrix; scale: number } {
  const pad = room.w < 700 ? 8 : 28, fit = Math.max(0.02, Math.min((room.w - pad) / p.width, (room.h - pad) / p.height)), scale = fit * b.zoom, a = (b.turn * Math.PI) / 180, c = Math.cos(a) * scale, s = Math.sin(a) * scale, f = b.flip ? -1 : 1;
  return { scale, m: multiply([c * f, s * f, -s, c, room.w / 2, room.h / 2], [1, 0, 0, 1, -(p.width / 2 + b.x), -(p.height / 2 + b.y)]) };
}
/** The board moved so that a point of the picture lies at a point of the screen. */
function putAt(room: { w: number; h: number }, p: { width: number; height: number }, b: Board, q: [number, number], at: [number, number]): Board { const { m } = viewOf(room, p, { ...b, x: 0, y: 0 }), [cx, cy] = apply(invert([m[0], m[1], m[2], m[3], 0, 0]), at[0] - room.w / 2, at[1] - room.h / 2); return { ...b, x: q[0] - cx - p.width / 2, y: q[1] - cy - p.height / 2 }; }
const closer = (z: number) => Math.max(0.1, Math.min(40, z));

export function Stage() {
  const s = useStudio(), p = s.project, ui = s.ui, box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), board = ui.board;
  const [room, setRoom] = useState({ w: 640, h: 360 }), live = useRef<{ layer: Layer; stroke: Stroke; under: HTMLCanvasElement | null } | null>(null), dirty = useRef(true), [hover, setHover] = useState<[number, number] | null>(null), [note, setNote] = useState<[number, number] | null>(null), fingers = useRef(new Map<number, [number, number]>()), abort = useRef<(() => void) | null>(null), penned = useRef(0), now = useRef({ room, view: viewOf(room, p, board) });

  useLayoutEffect(() => { const measure = () => { const r = box.current!.getBoundingClientRect(); setRoom({ w: Math.max(80, Math.round(r.width)), h: Math.max(45, Math.round(r.height)) }); }; measure(); const o = new ResizeObserver(measure); o.observe(box.current!); return () => o.disconnect(); }, []);
  // Action is drawn ahead when nothing has changed for a moment, and while it plays.
  const wide = Math.min(1, Math.ceil(((Math.hypot(viewOf(room, p, board).m[0], viewOf(room, p, board).m[1]) * 0.75 * Math.min(2, window.devicePixelRatio || 1))) * 8) / 8), spot = ui.playing ? Math.floor(ui.frame / 48) : -1;
  useEffect(() => { const t = setTimeout(() => drawAhead(p, s.scene, studio.ui.frame, wide), ui.playing ? 0 : 500); return () => clearTimeout(t); }, [s.scene, p.pots, p.theme, wide, spot, figures.stamp, paintings.stamp]);
  const view = viewOf(room, p, board), { scale, m: M } = view, back = invert(M), whole = ui.showCamera; now.current = { room, view }; dirty.current = true;
  useEffect(() => {
    let id = 0;
    const loop = () => {
      id = requestAnimationFrame(loop);
      if (!dirty.current) return;
      dirty.current = false;
      const c = canvas.current; if (!c) return; const { room: r, view: v } = now.current, ratio = Math.min(2, window.devicePixelRatio || 1), w = Math.max(2, Math.round(r.w * ratio)), h = Math.max(2, Math.round(r.h * ratio)), port = { width: w, height: h, m: multiply([ratio, 0, 0, ratio, 0, 0], v.m) };
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const line = live.current, ctx = c.getContext('2d')!;
      if (line && line.stroke.tool !== 'eraser') {
        // While a line is drawn nothing else changes, so the rest of the picture is drawn once and the line on top of it. That keeps the pen close.
        if (!line.under) { line.under = document.createElement('canvas'); line.under.width = w; line.under.height = h; studio.draw(line.under.getContext('2d')!, port); }
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h); ctx.drawImage(line.under, 0, 0); ctx.setTransform(...multiply(port.m, layerMatrix(studio.project, studio.scene, line.layer, studio.ui.frame, studio.ui.showCamera))); drawStroke(ctx, line.stroke, undefined, mixer(studio.project, studio.scene), (a, b) => studio.media.createCanvas(a, b)); ctx.setTransform(1, 0, 0, 1, 0, 0);
      } else studio.draw(ctx, port, line ? { layerId: line.layer.id, draw: (to: Ctx) => drawStroke(to, line.stroke) } : undefined);
    };
    loop(); return () => cancelAnimationFrame(id);
  }, []);

  const local = (e: { clientX: number; clientY: number }): [number, number] => { const r = canvas.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const at = (e: { clientX: number; clientY: number }): [number, number] => apply(back, ...local(e)), layer = s.layer;
  /** A drag, told in pixels of the film, however the board lies. */
  const pull = (e: PointerEvent, move: (dx: number, dy: number, m: PointerEvent) => void, end?: (moved: boolean) => void) => { const [x0, y0] = at(e); drag(e, (_x, _y, m) => { const [x, y] = at(m); move(x - x0, y - y0, m); }, end); };
  const zoom = (k: number, spot?: [number, number]) => { const b = studio.ui.board, to = spot ?? [room.w / 2, room.h / 2], q = apply(invert(viewOf(room, p, b).m), ...to); studio.set({ board: putAt(room, p, { ...b, zoom: closer(b.zoom * k) }, q, to) }); };
  const slide = (dx: number, dy: number, from: Board) => { const { m } = viewOf(room, p, from), [x, y] = apply(invert([m[0], m[1], m[2], m[3], 0, 0]), dx, dy); studio.set({ board: { ...from, x: from.x - x, y: from.y - y } }); };
  useEffect(() => {
    // Two fingers on a touchpad move the paper, a pinch or Ctrl and the wheel brings it closer.
    const c = box.current!, wheel = (e: WheelEvent) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01), local(e)); else { const k = e.deltaMode ? 30 : 1; slide(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k, e.shiftKey && !e.deltaX ? 0 : -e.deltaY * k, studio.ui.board); } };
    c.addEventListener('wheel', wheel, { passive: false }); return () => c.removeEventListener('wheel', wheel);
  });
  /** Two fingers on the glass move, enlarge and turn the paper together. */
  const pinch = () => {
    const [a, b] = [...fingers.current.keys()], spot = (id: number) => fingers.current.get(id)!, middle = (): [number, number] => [(spot(a)[0] + spot(b)[0]) / 2, (spot(a)[1] + spot(b)[1]) / 2], wide = () => Math.hypot(spot(a)[0] - spot(b)[0], spot(a)[1] - spot(b)[1]) || 1, lean = () => Math.atan2(spot(b)[1] - spot(a)[1], spot(b)[0] - spot(a)[0]); const from = studio.ui.board, q = apply(invert(viewOf(room, p, from).m), ...middle()), w0 = wide(), l0 = lean();
    const go = (m: PointerEvent) => { if (!fingers.current.has(m.pointerId)) return; fingers.current.set(m.pointerId, local(m)); if (!fingers.current.has(a) || !fingers.current.has(b)) return; let d = ((lean() - l0) * 180) / Math.PI; d = ((d + 540) % 360) - 180; let turn = from.turn + d; if (Math.abs(turn - Math.round(turn / 90) * 90) < 5) turn = Math.round(turn / 90) * 90; studio.set({ board: putAt(room, p, { ...from, zoom: closer((from.zoom * wide()) / w0), turn }, q, middle()) }); };
    const stop = (m: PointerEvent) => { fingers.current.delete(m.pointerId); if (fingers.current.size < 2) { window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); } }; window.addEventListener('pointermove', go); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, local(e)); const lift = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; fingers.current.delete(e.pointerId); window.removeEventListener('pointerup', lift); window.removeEventListener('pointercancel', lift); }; window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift);
      if (fingers.current.size === 2) { e.preventDefault(); abort.current?.(); pinch(); return; } if (fingers.current.size > 2) return;
    } else if (e.pointerType === 'pen') penned.current = Date.now();
    if (ui.playing) { s.stop(); return; }
    // The middle button, the hand, and fingers beside a pen move the paper.
    if (e.button === 1 || (e.button === 0 && (ui.tool === 'pan' || (e.pointerType === 'touch' && onDrawing(ui.tool) && Date.now() - penned.current < 60_000)))) { const from = studio.ui.board; drag(e, (dx, dy) => { if (fingers.current.size < 2) slide(dx, dy, from); }); return; }
    if (e.pointerType === 'pen' && (e.button === 5 || e.buttons & 32)) { brush(e, 'eraser'); return; } if (e.button !== 0) return;
    const [x, y] = at(e);
    if (isBrush(ui.tool)) { brush(e, ui.tool); return; }
    if (ui.tool === 'note') { e.preventDefault(); setNote([Math.max(0, Math.min(1, x / p.width)), Math.max(0, Math.min(1, y / p.height))]); return; }
    if (ui.tool === 'drop') { e.preventDefault(); drop(e); return; }
    if (ui.tool === 'pour' || ui.tool === 'line') {
      e.preventDefault(); let l = layer; if (l?.content.type !== 'drawing') { l = [...s.scene.layers].reverse().find((q) => { if (q.content.type !== 'drawing' || q.locked || !isShown(q, ui.frame)) return false; const b = contentBox(p, q, ui.frame), [u, v] = apply(invert(layerMatrix(p, s.scene, q, ui.frame, whole)), x, y); return !!b && u >= b.x - 9 && v >= b.y - 9 && u <= b.x + b.width + 9 && v <= b.y + b.height + 9; }) ?? null; if (!l) { s.note('Choose a drawing first.'); return; } s.select(l.id); } if (l.locked) { s.note(`"${l.name}" is locked.`); return; }
      const inv = invert(layerMatrix(p, s.scene, l, ui.frame, whole)), read = (m: { clientX: number; clientY: number }) => apply(inv, ...at(m)); if (ui.tool === 'pour') { pourAt(...read(e)); return; } grabLine(e, read, scale * Math.hypot(...(layerMatrix(p, s.scene, l, ui.frame, whole).slice(0, 2) as [number, number]))); return;
    }
    const hit = pick(p, s.scene, ui.frame, x, y, whole), top = hit && !e.altKey && ui.tool === 'select' ? outer(hit) : hit;
    if (e.shiftKey && top && ui.layerId && top.id !== ui.layerId && ui.tool === 'select') { s.set({ more: ui.more.includes(top.id) ? ui.more.filter((q) => q !== top.id) : [...ui.more, top.id] }); return; }
    if (top?.id !== ui.layerId && !(top && ui.more.includes(top.id))) s.select(top?.id ?? null);
    if (top) moveLayer(e, top, x, y);
  };
  /** A click on something in a group takes the group; with it in hand, or with Alt, a click takes what is in it. */
  const outer = (l: Layer): Layer => { const chain: Layer[] = [l]; for (let g = groupOf(s.scene, l); g; g = groupOf(s.scene, g)) chain.push(g); if (chain.length === 1) return l; const i = chain.findIndex((q) => q.id === ui.layerId); if (i >= 0) return i ? chain[i - 1] : l; const same = groupOf(s.scene, l)?.id; if (same && s.layer && groupOf(s.scene, s.layer)?.id === same) return l; return chain[chain.length - 1]; };
  const drop = (e: PointerEvent) => { const c = canvas.current!, r = c.getBoundingClientRect(), q = c.getContext('2d')!.getImageData(Math.round(((e.clientX - r.left) / r.width) * c.width), Math.round(((e.clientY - r.top) / r.height) * c.height), 1, 1).data; if (!q[3]) return; const hex = '#' + [q[0], q[1], q[2]].map((v) => v.toString(16).padStart(2, '0')).join(''), mix = mixer(p, s.scene), pot = p.pots?.find((x) => mix(`@${x.id}`).toLowerCase() === hex); s.set({ color: pot ? `@${pot.id}` : hex, tool: ui.last === 'drop' ? 'ink' : ui.last }); };
  const moveLayer = (e: PointerEvent, l: Layer, x0: number, y0: number) => {
    // What is in a hand stays there. Dragging it changes where the hand takes it.
    if (holderOf(s.scene, l, ui.frame)) {
      const box = contentBox(p, l, ui.frame), inv = invert(layerMatrix(p, s.scene, l, ui.frame, whole)), [u, v] = l.held!.grip, kept = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000; if (!box) return;
      pull(e, (dx, dy) => { const x = inv[0] * dx + inv[2] * dy, y = inv[1] * dx + inv[3] * dy; editLayer(l.id, 'Hold it elsewhere', (d) => { if (d.held) d.held.grip = [kept(u - x / box.width), kept(v - y / box.height)]; }, 'grip'); }); return;
    }
    // With Ctrl the end of a chain is pulled, and what it hangs on turns to follow.
    if ((e.ctrlKey || e.metaKey) && l.parent) { const start = layerMatrix(p, s.scene, l, ui.frame, whole), tip = apply(invert(start), x0, y0); pull(e, (dx, dy) => { const turns = reached(p, s.scene, l, tip, [x0 + dx, y0 + dy], ui.frame, 2, whole); editScene(`Reach with ${l.name}`, (d) => { for (const q of d.layers) if (turns.has(q.id)) setValue(q.transform.rotation, studio.ui.frame, turns.get(q.id)!, studio.ui.autoKey); }, 'reach'); }); return; }
    const all = [l, ...s.scene.layers.filter((q) => q.id !== l.id && (ui.more.includes(q.id) || (ui.more.length > 0 && q.id === ui.layerId)))].filter((q) => !q.locked).map((q) => { const m = layerMatrix(p, s.scene, q, ui.frame, whole), own = invert(m), t = q.transform, local = (dx: number, dy: number): [number, number] => { const x = own[0] * dx + own[2] * dy, y = own[1] * dx + own[3] * dy, a = (sample(t.rotation, ui.frame) * Math.PI) / 180, sx = sample(t.scaleX, ui.frame), sy = sample(t.scaleY, ui.frame); return [Math.cos(a) * sx * x - Math.sin(a) * sy * y, Math.sin(a) * sx * x + Math.cos(a) * sy * y]; }; return { q, x: sample(t.x, ui.frame), y: sample(t.y, ui.frame), local }; });
    pull(e, (dx, dy, m) => {
      if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      editScene(all.length > 1 ? 'Move layers' : `Move ${l.name}`, (d) => { for (const { q, x, y, local } of all) { const to = d.layers.find((z) => z.id === q.id); if (!to) continue; const [mx, my] = local(dx, dy); setValue(to.transform.x, studio.ui.frame, Math.round((x + mx) * 10) / 10, studio.ui.autoKey); setValue(to.transform.y, studio.ui.frame, Math.round((y + my) * 10) / 10, studio.ui.autoKey); } }, 'move');
    });
  };
  const brush = (e: PointerEvent, tool: BrushTool) => {
    const target = drawingLayer(), scene = studio.scene, m = layerMatrix(studio.project, scene, target, ui.frame, whole), m2 = m, inv = invert(m), pen = e.pointerType === 'pen', near = scale * (Math.hypot(m[0], m[1]) || 1);
    if (ui.frame < target.start || !isShown(target, ui.frame)) { s.note('This layer is not on show at this frame.'); return; }
    const grain = tool !== 'eraser' && tool !== 'fill' && ui.grain ? { grain: ui.grain } : {}, stroke: Stroke = { tool, color: ui.color, size: ui.size, points: [], ...grain }, all = stroke.points, rope = tool === 'fill' ? 0 : ((ui.steady ** 1.5) * 1.1) / near; let tip: [number, number, number] | null = null, hand: [number, number, number] | null = null;
    const put = (x: number, y: number, q: number) => { const n = all.length; if (n && Math.hypot(x - all[n - 3], y - all[n - 2]) < 0.6 / Math.min(1, near)) { all[n - 1] = Math.max(all[n - 1], q); return; } all.push(x, y, q); };
    // With a point that lines run to, the pen can only go towards it or away from it.
    const goal = ui.guide === 'point' && tool !== 'eraser' && tool !== 'fill' ? ui.vanish ?? [p.width / 2, p.height / 2] : null, f0 = at(e), long = goal ? Math.hypot(goal[0] - f0[0], goal[1] - f0[1]) : 0, led = (q: [number, number]): [number, number] => { if (!goal || long < 1) return q; const ux = (goal[0] - f0[0]) / long, uy = (goal[1] - f0[1]) / long, k = (q[0] - f0[0]) * ux + (q[1] - f0[1]) * uy; return [f0[0] + ux * k, f0[1] + uy * k]; };
    const add = (m: PointerEvent) => {
      const events = m.getCoalescedEvents?.() ?? []; for (const c of events.length ? events : [m]) {
        const [x, y] = apply(inv, ...led(at(c))), q = pen ? 0.12 + 0.88 * c.pressure ** 0.8 : 1; hand = [x, y, q]; if (m.shiftKey && all.length) { all.splice(3); all.push(x, y, q); tip = [x, y, q]; continue; }
        // The pen hangs on a short rope behind the hand, so that small shakes do not reach it.
        if (!tip) { tip = [x, y, q]; put(x, y, q); continue; } const d = Math.hypot(x - tip[0], y - tip[1]); if (d <= rope) continue; const k = (d - rope) / d; tip = [tip[0] + (x - tip[0]) * k, tip[1] + (y - tip[1]) * k, tip[2] + (q - tip[2]) * (rope ? 0.4 : 1)]; put(...tip);
      }
      dirty.current = true;
    };
    live.current = { layer: target, stroke, under: null }; add(e); e.preventDefault(); canvas.current!.setPointerCapture?.(e.pointerId);
    const c = canvas.current!, move = (m: PointerEvent) => { if (m.pointerId === e.pointerId) add(m); };
    const end = () => { c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', stop); c.removeEventListener('pointercancel', stop); abort.current = null; live.current = null; dirty.current = true; };
    const stop = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return; const straight = all.length === 6 && m.shiftKey; end(); if (m.type !== 'pointerup' || !all.length) return;
      // At the end the pen catches up with the hand.
      if (rope && hand && !straight) put(...hand); if (tool === 'fill' && all.length < 9) return; let points = straight ? all : smooth(all, (1.5 + ui.steady * 1.6) / near); if (tool !== 'fill' && tool !== 'eraser' && ui.thin) points = taper(points, ui.thin * 0.5, ui.thin * 0.5); const made = { ...stroke, points: simplify(points, 0.32 / Math.max(0.3, near)) };
      // On a drawing that is bent here, a line is laid where it lies on the drawing as it was, so that it is seen where the pen went.
      const b = target.content.type === 'drawing' && target.content.bend?.keys.length ? target.content.bend : null, spine = b && spineAt(b, ui.frame), flat = (q: Stroke): Stroke => (b && spine ? { ...bentStroke(q, spine, b.rest) } : q); if (ui.guide !== 'mirror') { addStroke(target.id, flat(made)); return; } const other: number[] = []; for (let i = 0; i < made.points.length; i += 3) { const [fx, fy] = apply(m2, made.points[i], made.points[i + 1]); other.push(...apply(inv, p.width - fx, fy), made.points[i + 2]); } studio.store.begin('Draw both sides'); try { addStroke(target.id, flat(made)); addStroke(target.id, flat({ ...made, points: other })); } finally { studio.store.end(); }
    };
    abort.current = end; c.addEventListener('pointermove', move); c.addEventListener('pointerup', stop); c.addEventListener('pointercancel', stop);
  };

  const quiet = onDrawing(ui.tool), corners = layer && !ui.playing && isShown(layer, ui.frame) && !quiet ? layerCorners(p, s.scene, layer, ui.frame, whole) : null, matrix = layer ? layerMatrix(p, s.scene, layer, ui.frame, whole) : null;
  const anchor = matrix && corners ? apply(matrix, ...(layer!.pivot ?? [0, 0])) : null;
  const resize = (e: PointerEvent, i: number) => {
    e.stopPropagation(); if (!layer || !anchor || !corners || layer.locked) return;
    const [cx, cy] = anchor, start = Math.hypot(corners[i][0] - cx, corners[i][1] - cy) || 1, sx = sample(layer.transform.scaleX, ui.frame), sy = sample(layer.transform.scaleY, ui.frame);
    drag(e, (_x, _y, m) => { const [x, y] = at(m), k = Math.max(0.02, Math.hypot(x - cx, y - cy) / start), r = (v: number) => Math.round(v * k * 1000) / 1000; editLayer(layer.id, `Resize ${layer.name}`, (l) => { setValue(l.transform.scaleX, studio.ui.frame, r(sx), studio.ui.autoKey); setValue(l.transform.scaleY, studio.ui.frame, r(sy), studio.ui.autoKey); }, 'resize'); });
  };
  const turn = (e: PointerEvent) => {
    e.stopPropagation(); if (!layer || !anchor || !matrix || layer.locked) return;
    const [cx, cy] = anchor, [x0, y0] = at(e), a0 = Math.atan2(y0 - cy, x0 - cx), r0 = sample(layer.transform.rotation, ui.frame), up = layer.parent ? (() => { const q = s.scene.layers.find((l) => l.id === layer.parent)!, n = layerMatrix(p, s.scene, q, ui.frame, whole); return n[0] * n[3] - n[1] * n[2] < 0 ? -1 : 1; })() : 1;
    drag(e, (_x, _y, m) => { const [x, y] = at(m); let d = ((Math.atan2(y - cy, x - cx) - a0) * 180) / Math.PI; d = (((d + 540) % 360) - 180) * up; const v = m.shiftKey ? Math.round((r0 + d) / 15) * 15 : Math.round((r0 + d) * 10) / 10; editLayer(layer.id, `Turn ${layer.name}`, (l) => setValue(l.transform.rotation, studio.ui.frame, v, studio.ui.autoKey), 'turn'); });
  };
  /** The point a layer turns around is put elsewhere; the layer stays where it is. */
  const pivot = (e: PointerEvent) => {
    e.stopPropagation(); if (!layer || !matrix || layer.locked) return; const inv = invert(matrix);
    drag(e, (_x, _y, m) => { const [x, y] = apply(inv, ...at(m)).map((v) => Math.round(v * 10) / 10); editLayer(layer.id, 'Move the pivot', (l) => { const t = layer.transform, now = layer.pivot ?? [0, 0], f = ui.frame, a = (sample(t.rotation, f) * Math.PI) / 180, sx = sample(t.scaleX, f), sy = sample(t.scaleY, f), away = ([px, py]: readonly [number, number]) => [px - Math.cos(a) * sx * px + Math.sin(a) * sy * py, py - Math.sin(a) * sx * px - Math.cos(a) * sy * py], [ax, ay] = away(now as [number, number]), [bx, by] = away([x, y]), dx = ax - bx, dy = ay - by; l.pivot = [x, y]; if (!x && !y) delete l.pivot; for (const [k, d] of [['x', dx], ['y', dy]] as const) { l.transform[k].value = t[k].value + d; l.transform[k].keys.forEach((q, i) => { q.value = t[k].keys[i].value + d; }); } }, 'pivot'); });
  };
  const top = corners && ([(corners[0][0] + corners[1][0]) / 2, (corners[0][1] + corners[1][1]) / 2] as const), above = top && corners && (() => { const mx = (corners[2][0] + corners[3][0]) / 2, my = (corners[2][1] + corners[3][1]) / 2, l = Math.hypot(top[0] - mx, top[1] - my) || 1; return [(top[0] - mx) / l, (top[1] - my) / l] as const; })();
  const cam = s.scene.camera, lens = whole && !ui.playing ? { x: sample(cam.x, ui.frame), y: sample(cam.y, ui.frame), zoom: sample(cam.zoom, ui.frame), r: sample(cam.rotation, ui.frame) } : null;
  const moveCamera = (e: PointerEvent) => { e.stopPropagation(); s.set({ camera: true, layerId: null, clipId: null }); pull(e, (dx, dy) => editScene('Move camera', (d) => { setValue(d.camera.x, studio.ui.frame, Math.round(lens!.x + dx), studio.ui.autoKey); setValue(d.camera.y, studio.ui.frame, Math.round(lens!.y + dy), studio.ui.autoKey); }, 'camera')); };
  const zoomCamera = (e: PointerEvent) => { e.stopPropagation(); s.set({ camera: true, layerId: null, clipId: null }); const [x0, y0] = at(e), d0 = Math.hypot(x0 - lens!.x, y0 - lens!.y) || 1; drag(e, (_x, _y, m) => { const [x, y] = at(m); editScene('Zoom camera', (d) => setValue(d.camera.zoom, studio.ui.frame, Math.round(Math.max(0.2, Math.min(12, (lens!.zoom * d0) / Math.max(8, Math.hypot(x - lens!.x, y - lens!.y)))) * 100) / 100, studio.ui.autoKey), 'camera-zoom'); }); };
  const paper = apply(M, p.width / 2, p.height / 2), size = matrix ? Math.hypot(matrix[0], matrix[1]) : 1, sheet = { left: `${paper[0] - (p.width * scale) / 2}px`, top: `${paper[1] - (p.height * scale) / 2}px`, width: `${p.width * scale}px`, height: `${p.height * scale}px` }, far = 40;
  const others = ui.playing || quiet ? [] : ui.more.flatMap((id) => { const l = s.scene.layers.find((q) => q.id === id), c = l && isShown(l, ui.frame) ? layerCorners(p, s.scene, l, ui.frame, whole) : null; return c ? [{ id, c }] : []; });

  return <div class="stage" ref={box} onDragOver={(e) => e.preventDefault()}>
    <canvas ref={canvas} role="img" aria-label={`Scene ${s.sceneIndex + 1}, ${s.scene.name}, frame ${ui.frame + 1}`} class={isBrush(ui.tool) ? 'drawing' : ui.tool === 'pan' ? 'pan' : quiet ? 'aim' : ''} onPointerDown={down} onAuxClick={(e) => e.preventDefault()} onPointerMove={(e) => (isBrush(ui.tool) || ui.tool === 'line') && setHover(at(e))} onPointerLeave={() => setHover(null)}
      onDblClick={() => layer?.content.type === 'character' && s.set({ dialog: { character: layer.content.characterId } })} />
    <svg class="overlay" viewBox={`0 0 ${room.w} ${room.h}`} aria-hidden="true"><g transform={`matrix(${M.join(' ')})`}>
      {!lens && <path class="around" fill-rule="evenodd" d={`M${-p.width * far} ${-p.height * far}h${p.width * far * 2}v${p.height * far * 2}h${-p.width * far * 2}z M0 0v${p.height}h${p.width}v${-p.height}z`} />}
      {lens && <g transform={`translate(${lens.x} ${lens.y}) rotate(${lens.r})`}>
        <path class="shade" fill-rule="evenodd" d={`M${-p.width * 4} ${-p.height * 4}h${p.width * 8}v${p.height * 8}h${-p.width * 8}z M${-p.width / 2 / lens.zoom} ${-p.height / 2 / lens.zoom}v${p.height / lens.zoom}h${p.width / lens.zoom}v${-p.height / lens.zoom}z`} />
        <rect class="lens" x={-p.width / 2 / lens.zoom} y={-p.height / 2 / lens.zoom} width={p.width / lens.zoom} height={p.height / lens.zoom} stroke-width={3 / scale} onPointerDown={moveCamera} />
        <circle class="handle" cx={p.width / 2 / lens.zoom} cy={p.height / 2 / lens.zoom} r={8 / scale} stroke-width={2 / scale} onPointerDown={zoomCamera} />
      </g>}
      {!ui.playing && isBrush(ui.tool) && ui.guide === 'mirror' && <line class="guide" x1={p.width / 2} y1={0} x2={p.width / 2} y2={p.height} stroke-width={1.2 / scale} stroke-dasharray={`${7 / scale} ${6 / scale}`} />}
      {!ui.playing && isBrush(ui.tool) && ui.guide === 'point' && (() => { const [vx, vy] = ui.vanish ?? [p.width / 2, p.height / 2]; return <g>{Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return <line key={i} class="guide" x1={vx + Math.cos(a) * (18 / scale)} y1={vy + Math.sin(a) * (18 / scale)} x2={vx + Math.cos(a) * p.width * 1.5} y2={vy + Math.sin(a) * p.width * 1.5} stroke-width={0.8 / scale} />; })}<circle class="handle stop" cx={vx} cy={vy} r={7 / scale} onPointerDown={(e) => { e.stopPropagation(); pull(e, (dx, dy) => studio.set({ vanish: [Math.round(vx + dx), Math.round(vy + dy)] })); }}><title>Lines run to this point. Drag it, also outside the picture</title></circle></g>; })()}
      {others.map(({ id, c }) => <g key={id} class="sel other" stroke-width={1.4 / scale}><polygon points={c.map((q) => q.join(',')).join(' ')} /></g>)}
      {!ui.playing && ui.tool === 'select' && <PathHandles scale={scale} at={at} whole={whole} />}
      {corners && top && above && anchor && <g class={layer?.locked ? 'sel locked' : 'sel'} stroke-width={1.6 / scale}>
        <polygon points={corners.map((c) => c.join(',')).join(' ')} />
        {!layer?.locked && corners.map((c, i) => <rect key={i} class="handle" x={c[0] - 5 / scale} y={c[1] - 5 / scale} width={10 / scale} height={10 / scale} onPointerDown={(e) => resize(e, i)} />)}
        {!layer?.locked && <g><line x1={top[0]} y1={top[1]} x2={top[0] + (above[0] * 24) / scale} y2={top[1] + (above[1] * 24) / scale} /><circle class="handle turn" cx={top[0] + (above[0] * 28) / scale} cy={top[1] + (above[1] * 28) / scale} r={6 / scale} onPointerDown={turn} /></g>}
        {layer?.locked ? <circle class="anchor" cx={anchor[0]} cy={anchor[1]} r={3.5 / scale} /> : <circle class={ui.pivoting ? 'anchor handle' : 'anchor'} cx={anchor[0]} cy={anchor[1]} r={(ui.pivoting ? 8 : 4) / scale} onPointerDown={ui.pivoting ? pivot : undefined}><title>It turns around this point</title></circle>}
      </g>}
      {layer?.content.type === 'puppet' && !layer.content.set && corners && !layer.locked && <PuppetHandles layer={layer} c={layer.content} matrix={matrix!} scale={scale} at={at} />}
      {layer?.content.type === 'physics' && matrix && corners && !layer.locked && !ui.playing && ui.tool === 'select' && <PhysicsHandles layer={layer} c={layer.content} matrix={matrix} scale={scale} at={at} />}
      {layer?.content.type === 'space' && matrix && corners && !layer.locked && !ui.playing && ui.tool === 'select' && <FightHandles layer={layer} c={layer.content} matrix={matrix} scale={scale} at={at} />}
      {ui.pins && ui.pins.layer === layer?.id && layer.content.type === 'image' && !ui.playing && <PinHandles key={`${layer.id}-${ui.pins.frame}`} layer={layer} c={layer.content} frame={ui.pins.frame} matrix={matrix!} scale={scale} at={at} />}
      {layer && matrix && !ui.playing && ui.tool === 'line' && <LineMarks matrix={matrix} scale={scale} hover={hover} at={at} />}
      {layer && matrix && !ui.playing && ui.tool === 'bend' && !layer.locked && <BendHandles layer={layer} matrix={matrix} scale={scale} at={at} />}
      <NotePins scale={scale} />
      {hover && isBrush(ui.tool) && <circle class="brush" cx={hover[0]} cy={hover[1]} r={Math.max(2 / scale, (ui.size * (layer?.content.type === 'drawing' ? size : 1)) / 2)} stroke-width={1.2 / scale} />}
    </g></svg>
    <div class="paper" style={sheet}>
      {note && ui.tool === 'note' && <NoteForm key={note.join()} spot={note} onDone={() => setNote(null)} />}
      {!s.scene.layers.length && !ui.playing && <div class="empty-note">This scene is empty. Pick a set or a character on the left, or just draw.</div>}
    </div>
    <div class="board" role="toolbar" aria-label="Drawing board"><Button icon="minus" tip="Zoom out (-)" onClick={() => zoom(1 / 1.25)} /><button type="button" class="btn" title="Show the whole picture (0)" onClick={() => s.set({ board: FLAT })}>{Math.round(scale * 100)}%</button><Button icon="plus" tip="Zoom in (+)" onClick={() => zoom(1.25)} /><Button icon="pan" tip="Move the paper, also with the middle mouse button or two fingers" on={ui.tool === 'pan'} onClick={() => s.set({ tool: ui.tool === 'pan' ? 'select' : 'pan' })} /><Button icon="turn" tip={`Turn the paper (R, back with Shift+R)${board.turn ? `: ${Math.round(board.turn)}°` : ''}`} on={!!board.turn} onClick={() => s.set({ board: { ...board, turn: (board.turn + 15) % 360 } })} /><Button icon="flip" tip="See it in a mirror (X)" on={board.flip} onClick={() => s.set({ board: { ...board, flip: !board.flip } })} /></div>
  </div>;
}

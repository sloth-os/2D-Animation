import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { sample, setValue } from '../engine/anim.ts';
import { holderOf } from '../engine/hold.ts';
import { apply, cameraMatrix, contentBox, invert, isShown, layerCorners, layerMatrix, pick } from '../engine/render.ts';
import { drawStroke, simplify } from '../engine/strokes.ts';
import type { BrushTool, Ctx, Layer, Stroke } from '../engine/types.ts';
import { drag, studio, useStudio } from './common.tsx';
import { NoteForm, NotePins } from './Notes.tsx';
import { PinHandles } from './Between.tsx';
import { PuppetHandles } from './Puppet.tsx';
import { addStroke, drawingLayer, editLayer, editScene } from './edit.ts';

const BRUSHES: BrushTool[] = ['pencil', 'ink', 'marker', 'eraser', 'fill'];
export const isBrush = (t: string): t is BrushTool => BRUSHES.includes(t as BrushTool);

export function Stage() {
  const s = useStudio(), p = s.project, ui = s.ui, box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [fit, setFit] = useState({ w: 640, h: 360 }), live = useRef<{ layer: Layer; stroke: Stroke } | null>(null), dirty = useRef(true), [hover, setHover] = useState<[number, number] | null>(null), [note, setNote] = useState<[number, number] | null>(null);

  useLayoutEffect(() => {
    const measure = () => { const r = box.current!.getBoundingClientRect(), pad = r.width < 700 ? 8 : 28, k = Math.min((r.width - pad) / p.width, (r.height - pad) / p.height); setFit({ w: Math.max(80, Math.floor(p.width * k)), h: Math.max(45, Math.floor(p.height * k)) }); };
    measure(); const o = new ResizeObserver(measure); o.observe(box.current!); return () => o.disconnect();
  }, [p.width, p.height]);
  dirty.current = true;
  useEffect(() => {
    let id = 0;
    const loop = () => {
      id = requestAnimationFrame(loop);
      if (!dirty.current) return;
      dirty.current = false;
      const c = canvas.current; if (!c) return;
      // Drawing at screen resolution keeps lines crisp; while playing, a lighter picture keeps up the pace.
      const ratio = Math.min(2, window.devicePixelRatio || 1) * (studio.ui.playing ? 0.75 : 1), w = Math.max(2, Math.round(c.clientWidth * ratio)), h = Math.max(2, Math.round((c.clientWidth * ratio * studio.project.height) / studio.project.width));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const now = live.current;
      studio.draw(c.getContext('2d')!, w / studio.project.width, now ? { layerId: now.layer.id, draw: (ctx: Ctx) => drawStroke(ctx, now.stroke) } : undefined);
    };
    loop(); return () => cancelAnimationFrame(id);
  }, []);

  const at = (e: { clientX: number; clientY: number }): [number, number] => { const r = canvas.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * p.width, ((e.clientY - r.top) / r.height) * p.height]; };
  const scale = fit.w / p.width, layer = s.layer, whole = ui.showCamera;

  const down = (e: PointerEvent) => {
    if (e.button !== 0 || ui.playing) { if (ui.playing) s.stop(); return; }
    const [x, y] = at(e);
    if (isBrush(ui.tool)) { brush(e, ui.tool); return; }
    if (ui.tool === 'note') { e.preventDefault(); setNote([Math.max(0, Math.min(1, x / p.width)), Math.max(0, Math.min(1, y / p.height))]); return; }
    const hit = pick(p, s.scene, ui.frame, x, y, whole);
    if (hit?.id !== ui.layerId) s.select(hit?.id ?? null);
    if (hit) moveLayer(e, hit);
  };
  const moveLayer = (e: PointerEvent, l: Layer) => {
    // What is in a hand stays there. Dragging it changes where the hand takes it.
    if (holderOf(s.scene, l, ui.frame)) {
      const box = contentBox(p, l, ui.frame), m = layerMatrix(p, s.scene, l, ui.frame, whole), inv = invert(m), [u, v] = l.held!.grip, kept = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000; if (!box) return;
      drag(e, (dx, dy) => { const x = (inv[0] * dx + inv[2] * dy) / scale, y = (inv[1] * dx + inv[3] * dy) / scale; editLayer(l.id, 'Hold it elsewhere', (d) => { if (d.held) d.held.grip = [kept(u - x / box.width), kept(v - y / box.height)]; }, 'grip'); }); return;
    }
    const from = { x: sample(l.transform.x, ui.frame), y: sample(l.transform.y, ui.frame) }, plane = l.pinned || whole ? null : cameraMatrix(p, s.scene.camera, ui.frame, l.depth);
    drag(e, (dx, dy, m) => {
      let mx = dx / scale, my = dy / scale;
      if (m.shiftKey) { if (Math.abs(mx) > Math.abs(my)) my = 0; else mx = 0; }
      if (plane) { const inv = invert(plane); [mx, my] = [inv[0] * mx + inv[2] * my, inv[1] * mx + inv[3] * my]; }
      editLayer(l.id, `Move ${l.name}`, (d) => { setValue(d.transform.x, studio.ui.frame, Math.round(from.x + mx), studio.ui.autoKey); setValue(d.transform.y, studio.ui.frame, Math.round(from.y + my), studio.ui.autoKey); }, 'move');
    });
  };
  const brush = (e: PointerEvent, tool: BrushTool) => {
    const target = drawingLayer(), scene = studio.scene, inv = invert(layerMatrix(p, scene, target, ui.frame, whole)), pen = e.pointerType === 'pen';
    if (ui.frame < target.start || !isShown(target, ui.frame)) { s.note('This layer is not on show at this frame.'); return; }
    const stroke: Stroke = { tool, color: ui.color, size: ui.size, points: [] }, add = (m: PointerEvent) => {
      for (const c of m.getCoalescedEvents?.().length ? m.getCoalescedEvents() : [m]) { const [x, y] = apply(inv, ...at(c)), n = stroke.points.length; if (n && Math.hypot(x - stroke.points[n - 3], y - stroke.points[n - 2]) < 1) continue; stroke.points.push(x, y, pen ? 0.2 + 0.8 * c.pressure : 1); }
      dirty.current = true;
    };
    live.current = { layer: target, stroke }; add(e); e.preventDefault(); canvas.current!.setPointerCapture?.(e.pointerId);
    const c = canvas.current!, move = (m: PointerEvent) => { if (m.pointerId === e.pointerId) add(m); };
    const stop = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', stop); c.removeEventListener('pointercancel', stop);
      live.current = null; dirty.current = true;
      if (m.type === 'pointerup' && stroke.points.length && (tool !== 'fill' || stroke.points.length >= 9)) addStroke(target.id, { ...stroke, points: simplify(stroke.points, 0.5 / Math.max(0.3, scale)) });
    };
    c.addEventListener('pointermove', move); c.addEventListener('pointerup', stop); c.addEventListener('pointercancel', stop);
  };

  const corners = layer && !ui.playing && isShown(layer, ui.frame) && !isBrush(ui.tool) ? layerCorners(p, s.scene, layer, ui.frame, whole) : null;
  const anchor = layer && corners ? apply(layerMatrix(p, s.scene, layer, ui.frame, whole), 0, 0) : null;
  const resize = (e: PointerEvent, i: number) => {
    e.stopPropagation(); if (!layer || !anchor || !corners || layer.locked) return;
    const [cx, cy] = anchor, start = Math.hypot(corners[i][0] - cx, corners[i][1] - cy) || 1, sx = sample(layer.transform.scaleX, ui.frame), sy = sample(layer.transform.scaleY, ui.frame);
    drag(e, (_x, _y, m) => { const [x, y] = at(m), k = Math.max(0.02, Math.hypot(x - cx, y - cy) / start), r = (v: number) => Math.round(v * k * 1000) / 1000; editLayer(layer.id, `Resize ${layer.name}`, (l) => { setValue(l.transform.scaleX, studio.ui.frame, r(sx), studio.ui.autoKey); setValue(l.transform.scaleY, studio.ui.frame, r(sy), studio.ui.autoKey); }, 'resize'); });
  };
  const turn = (e: PointerEvent) => {
    e.stopPropagation(); if (!layer || !anchor || layer.locked) return;
    const [cx, cy] = anchor, [x0, y0] = at(e), a0 = Math.atan2(y0 - cy, x0 - cx), r0 = sample(layer.transform.rotation, ui.frame);
    drag(e, (_x, _y, m) => { const [x, y] = at(m); let d = ((Math.atan2(y - cy, x - cx) - a0) * 180) / Math.PI; d = ((d + 540) % 360) - 180; const v = m.shiftKey ? Math.round((r0 + d) / 15) * 15 : Math.round(r0 + d); editLayer(layer.id, `Turn ${layer.name}`, (l) => setValue(l.transform.rotation, studio.ui.frame, v, studio.ui.autoKey), 'turn'); });
  };
  const top = corners && ([(corners[0][0] + corners[1][0]) / 2, (corners[0][1] + corners[1][1]) / 2] as const);
  const cam = s.scene.camera, view = whole && !ui.playing ? { x: sample(cam.x, ui.frame), y: sample(cam.y, ui.frame), zoom: sample(cam.zoom, ui.frame), r: sample(cam.rotation, ui.frame) } : null;
  const moveCamera = (e: PointerEvent) => { e.stopPropagation(); s.set({ camera: true, layerId: null, clipId: null }); drag(e, (dx, dy) => editScene('Move camera', (d) => { setValue(d.camera.x, studio.ui.frame, Math.round(view!.x + dx / scale), studio.ui.autoKey); setValue(d.camera.y, studio.ui.frame, Math.round(view!.y + dy / scale), studio.ui.autoKey); }, 'camera')); };
  const zoomCamera = (e: PointerEvent) => { e.stopPropagation(); s.set({ camera: true, layerId: null, clipId: null }); const [x0, y0] = at(e), d0 = Math.hypot(x0 - view!.x, y0 - view!.y) || 1; drag(e, (_x, _y, m) => { const [x, y] = at(m); editScene('Zoom camera', (d) => setValue(d.camera.zoom, studio.ui.frame, Math.round(Math.max(0.2, Math.min(12, (view!.zoom * d0) / Math.max(8, Math.hypot(x - view!.x, y - view!.y)))) * 100) / 100, studio.ui.autoKey), 'camera-zoom'); }); };

  return <div class="stage" ref={box} onDragOver={(e) => e.preventDefault()}>
    <div class="paper" style={{ width: `${fit.w}px`, height: `${fit.h}px` }}>
      <canvas ref={canvas} role="img" aria-label={`Scene ${s.sceneIndex + 1}, ${s.scene.name}, frame ${ui.frame + 1}`} class={isBrush(ui.tool) ? 'drawing' : ''} onPointerDown={down} onPointerMove={(e) => isBrush(ui.tool) && setHover([e.offsetX, e.offsetY])} onPointerLeave={() => setHover(null)}
        onDblClick={() => layer?.content.type === 'character' && s.set({ dialog: { character: layer.content.characterId } })} />
      <svg class="overlay" viewBox={`0 0 ${p.width} ${p.height}`} aria-hidden="true">
        {view && <g transform={`translate(${view.x} ${view.y}) rotate(${view.r})`}>
          <path class="shade" fill-rule="evenodd" d={`M${-p.width * 4} ${-p.height * 4}h${p.width * 8}v${p.height * 8}h${-p.width * 8}z M${-p.width / 2 / view.zoom} ${-p.height / 2 / view.zoom}v${p.height / view.zoom}h${p.width / view.zoom}v${-p.height / view.zoom}z`} />
          <rect class="lens" x={-p.width / 2 / view.zoom} y={-p.height / 2 / view.zoom} width={p.width / view.zoom} height={p.height / view.zoom} stroke-width={3 / scale} onPointerDown={moveCamera} />
          <circle class="handle" cx={p.width / 2 / view.zoom} cy={p.height / 2 / view.zoom} r={8 / scale} stroke-width={2 / scale} onPointerDown={zoomCamera} />
        </g>}
        {corners && top && anchor && <g class={layer?.locked ? 'sel locked' : 'sel'} stroke-width={1.6 / scale}>
          <polygon points={corners.map((c) => c.join(',')).join(' ')} />
          <circle class="anchor" cx={anchor[0]} cy={anchor[1]} r={3.5 / scale} />
          {!layer?.locked && corners.map((c, i) => <rect key={i} class="handle" x={c[0] - 5 / scale} y={c[1] - 5 / scale} width={10 / scale} height={10 / scale} onPointerDown={(e) => resize(e, i)} />)}
          {!layer?.locked && <g><line x1={top[0]} y1={top[1]} x2={top[0]} y2={top[1] - 24 / scale} /><circle class="handle turn" cx={top[0]} cy={top[1] - 28 / scale} r={6 / scale} onPointerDown={turn} /></g>}
        </g>}
        {layer?.content.type === 'puppet' && !layer.content.set && corners && !layer.locked && <PuppetHandles layer={layer} c={layer.content} matrix={layerMatrix(p, s.scene, layer, ui.frame, whole)} scale={scale} at={at} />}
        {ui.pins && ui.pins.layer === layer?.id && layer.content.type === 'image' && !ui.playing && <PinHandles key={`${layer.id}-${ui.pins.frame}`} layer={layer} c={layer.content} frame={ui.pins.frame} matrix={layerMatrix(p, s.scene, layer, ui.frame, whole)} scale={scale} at={at} />}
        <NotePins scale={scale} />
        {hover && isBrush(ui.tool) && <circle class="brush" cx={hover[0] / scale} cy={hover[1] / scale} r={Math.max(2 / scale, (ui.size * (layer ? Math.abs(sample(layer.transform.scaleX, ui.frame)) : 1)) / 2)} stroke-width={1.2 / scale} />}
      </svg>
      {note && ui.tool === 'note' && <NoteForm key={note.join()} spot={note} onDone={() => setNote(null)} />}
      {!s.scene.layers.length && !ui.playing && <div class="empty-note">This scene is empty. Pick a set or a character on the left, or just draw.</div>}
    </div>
  </div>;
}

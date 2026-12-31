import { openPaintings } from './space/painting.ts';
import { spaceAt, putSpace } from './space/index.ts';
import { glanced } from './space/glance.ts';
import { tinted } from './physics/clean.ts';
import { carried, putPhysics } from './physics/draw.ts';
import { wholeOf } from './physics/figures.ts';
import { runOf } from './physics/takes.ts';
import { inked } from './space/clean.ts';
import { TREATMENTS, treat } from './action.ts';
import { clamp, ease, lerp, random, sample, TAU } from './anim.ts';
import { characterBounds, drawCharacter, heart } from './character.ts';
import { clipStart, locate, spans } from './film.ts';
import { speechAt, voiced, type Speech } from './face/act.ts';
import { sampleMouth } from './lipsync.ts';
import { drawBlock, numberText } from './motion/block.ts';
import { pose, type Pose } from './motion/enter.ts';
import { drawIcon } from './motion/icon.ts';
import { lookFor, mix, mixer, themed } from './motion/theme.ts';
import { applyEffects, type Sheet } from './effects.ts';
import { drawnAt } from './bend.ts';
import { family, FONTS } from './fonts.ts';
import { renderFramed } from './view.ts';
import { drawProp, lightAt, PROPS } from './props.ts';
import { drawnThing, drawThing } from './things.ts';
import { bendAt, drawBend } from './between/bend.ts';
import type { Point, Rig } from './rig/bones.ts';
import { busyWith, figureAt, heldAt, holderOf, isBusy } from './hold.ts';
import { bonesFor, drawPuppet, faceFor, heldFrame, partsOf, type Hold } from './rig/puppet.ts';
import { boxAt, dress, drawSet } from './rig/set.ts';
import { celAt, drawStroke, strokesBounds, strokesOf } from './strokes.ts';
import type { Camera, Content, Ctx, Layer, Project, Scene } from './types.ts';

/** What the renderer needs from its host (a browser tab, or Node for headless renders and tests). */
export interface Resources {
  createCanvas(width: number, height: number): { canvas: CanvasImageSource; ctx: Ctx };
  /** A picture. A vector one comes as large as it is needed: `across` output pixels wide. */
  image(assetId: string, across?: number): CanvasImageSource | null;
  /** The decoded video frame nearest to `seconds`. Seek with `videosAt` first when exactness matters. */
  video(assetId: string, seconds: number): CanvasImageSource | null;
}
export interface RenderOptions {
  /** Output pixels per project pixel. */
  scale?: number;
  /** Ghosts of the drawings before and after, for one drawing layer. */
  onion?: { layerId: string; before: number; after: number; /** Drawings that lie on the light table: by their ids, seen under whatever drawing is up. */ table?: string[] };
  /** One layer by itself, with what it holds. `bare`: as solid as it can be, and even when it is hidden, for a picture program that sets both. */
  only?: { layer: string; bare?: boolean };
  /** Skip the paper colour (transparent PNG frames). */
  transparent?: boolean;
  captions?: boolean;
  /** Look at the scene without its camera. */
  ignoreCamera?: boolean;
  /** Strokes being drawn right now, not yet in the document. */
  live?: { layerId: string; draw: (ctx: Ctx) => void };
  /** The picture seen through a window of another size, moved, enlarged or turned, for the drawing board. `m` leads from pixels of the film to pixels of the window. */
  port?: { width: number; height: number; m: Matrix };
}
/** The size of what is drawn on, and the way from the film to it. */
function sizeOf(project: Pick<Project, 'width' | 'height'>, options: RenderOptions) {
  const port = options.port; if (port) return { w: port.width, h: port.height, k: Math.hypot(port.m[0], port.m[1]), base: port.m };
  const k = options.scale ?? 1; return { w: Math.round(project.width * k), h: Math.round(project.height * k), k, base: [k, 0, 0, k, 0, 0] as Matrix };
}
export type Matrix = [number, number, number, number, number, number];
export interface Box { x: number; y: number; width: number; height: number }

export { FONTS };

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}

/** Where a shaken camera is thrown at a frame: to the other side every time, never twice the same way. */
function jolt(frame: number): [number, number, number] {
  // Between two frames it is where the next one finds it, so that motion blur does not see the jump.
  const f = Math.ceil(frame - 1e-6), r = random(f * 6151 + 29), side = f % 2 ? 1 : -1;
  return [side * (0.45 + r() * 0.55), (r() - 0.5) * 2, r() - 0.5];
}
/** Camera view of a plane. Farther planes move less, which is what gives a pan its depth. */
export function cameraMatrix(project: Pick<Project, 'width' | 'height'>, camera: Camera, frame: number, depth = 0): Matrix {
  const cx = project.width / 2, cy = project.height / 2, near = 1 - clamp(depth, -2, 1);
  const s = camera.shake ? sample(camera.shake, frame) : 0, [jx, jy, turn] = s ? jolt(frame) : [0, 0, 0];
  const x = cx + (sample(camera.x, frame) - cx + jx * s) * near, y = cy + (sample(camera.y, frame) - cy + jy * s) * near;
  const zoom = Math.max(0.01, sample(camera.zoom, frame)) ** near, a = (-(sample(camera.rotation, frame) + turn * s * 0.022) * Math.PI) / 180;
  const cos = Math.cos(a) * zoom, sin = Math.sin(a) * zoom;
  return [cos, sin, -sin, cos, cx - (cos * x - sin * y), cy - (sin * x + cos * y)];
}
export function localMatrix(layer: Layer, frame: number): Matrix {
  const t = layer.transform, a = (sample(t.rotation, frame) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const sx = sample(t.scaleX, frame), sy = sample(t.scaleY, frame);
  const m: Matrix = [cos * sx, sin * sx, -sin * sy, cos * sy, sample(t.x, frame), sample(t.y, frame)];
  if (layer.pivot) { const [px, py] = layer.pivot; m[4] += px - m[0] * px - m[2] * py; m[5] += py - m[1] * px - m[3] * py; }
  return m;
}
/** Where a layer is in the scene, before the camera looks at it, and the layer on whose plane it lies: its own, that of who holds it, or that of the one it goes along with. */
export function placeOf(project: Project, scene: Scene, layer: Layer, frame: number, deep = 0): { matrix: Matrix; plane: Layer } {
  const held = layer.held ? heldAt(project, scene, layer, frame) : null;
  if (held) { const by = held.by.parent && deep < 24 ? above(project, scene, held.by, frame, deep) : null; return by ? { matrix: multiply(by.matrix, held.matrix), plane: by.plane } : { matrix: held.matrix, plane: held.by }; }
  const own = localMatrix(layer, frame), up = layer.parent && deep < 24 ? above(project, scene, layer, frame, deep) : null;
  if (up && layer.rides) { const base = scene.layers.find((l) => l.id === layer.parent); if (base?.content.type === 'physics') { const t = Math.max(0, (frame - base.start) / project.fps), on = carried(runOf(wholeOf(project, scene, base), t), layer.rides, t); return { matrix: multiply(multiply(up.matrix, on), own), plane: up.plane }; } }
  return up ? { matrix: multiply(up.matrix, own), plane: up.plane } : { matrix: own, plane: layer };
}
const above = (project: Project, scene: Scene, layer: Layer, frame: number, deep: number) => { const up = scene.layers.find((l) => l.id === layer.parent); return up ? placeOf(project, scene, up, frame, deep + 1) : null; };
/** The group a layer is drawn with, or null when it stands by itself. */
export function groupOf(scene: Scene, layer: Layer): Layer | null { let up: Layer | undefined = layer; for (let i = 0; up?.parent && i < 24; i++) { const id: string = up.parent; up = scene.layers.find((l) => l.id === id); if (up?.content.type === 'group') return up; } return null; }
/** Everything that goes along with a layer, near and far. */
export function followers(scene: Scene, id: string): Layer[] { const out: Layer[] = [], look = (of: string) => { for (const l of scene.layers) if (l.parent === of && !out.includes(l)) { out.push(l); look(l.id); } }; look(id); return out; }
/** Layer space to project pixels. */
export function layerMatrix(project: Project, scene: Scene, layer: Layer, frame: number, ignoreCamera = false): Matrix {
  const { matrix, plane } = placeOf(project, scene, layer, frame);
  return plane.pinned || ignoreCamera ? matrix : multiply(cameraMatrix(project, scene.camera, frame, plane.depth), matrix);
}
export const isShown = (layer: Layer, frame: number) =>
  layer.visible && frame >= layer.start && (layer.end === null || frame < layer.end);

/** Draw one film frame. The context must be a clean canvas of project size × scale. */
export function renderFilm(ctx: Ctx, project: Project, frame: number, res: Resources, options: RenderOptions = {}) {
  const at = locate(project, frame), scale = options.scale ?? 1;
  const w = Math.round(project.width * scale), h = Math.round(project.height * scale);
  if (!at) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.restore(); return; }
  if (!at.leaving) renderScene(ctx, project, at.index, at.local, res, options);
  else if (project.scenes[at.index].transition.type === 'morph' && !project.framing) renderMorph(ctx, project, at.leaving, at, at.leaving.progress, res, options);
  else {
    const { type } = project.scenes[at.index].transition, k = at.leaving.progress;
    const sheet = (index: number, local: number) => {
      const layer = res.createCanvas(w, h);
      renderScene(layer.ctx, project, index, local, res, options);
      return layer.canvas;
    };
    const from = sheet(at.leaving.index, at.leaving.local), to = sheet(at.index, at.local);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (type === 'fade') {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = Math.abs(k - 0.5) * 2;
      ctx.drawImage(k < 0.5 ? from : to, 0, 0);
    } else if (type === 'slide') {
      const e = 1 - (1 - k) ** 3;
      ctx.drawImage(from, -w * e, 0); ctx.drawImage(to, w * (1 - e), 0);
    } else if (type === 'push') {
      const e = ease('inOut', k);
      ctx.drawImage(from, 0, -h * e); ctx.drawImage(to, 0, h * (1 - e));
    } else if (type === 'zoom') {
      // Into the old picture, and out of it into the new one.
      const e = ease('inOut', k), put = (image: CanvasImageSource, z: number, alpha: number) => { ctx.globalAlpha = clamp(alpha, 0, 1); ctx.drawImage(image, (w * (1 - z)) / 2, (h * (1 - z)) / 2, w * z, h * z); };
      put(from, 1 + e * 1.2, 1);
      if (!options.transparent) { ctx.globalAlpha = clamp(k * 2 - 0.5, 0, 1); ctx.fillStyle = mixer(project, project.scenes[at.index])(project.scenes[at.index].background); ctx.fillRect(0, 0, w, h); }
      put(to, 0.72 + 0.28 * e, k * 2 - 0.5);
    } else {
      ctx.drawImage(from, 0, 0);
      if (type === 'crossfade' || type === 'morph') ctx.globalAlpha = k;
      else {
        ctx.beginPath();
        if (type === 'wipe') ctx.rect(0, 0, w * k, h); else ctx.arc(w / 2, h / 2, (Math.hypot(w, h) / 2) * k, 0, TAU);
        ctx.clip();
      }
      ctx.drawImage(to, 0, 0);
    }
    ctx.restore();
  }
  if (options.captions ?? project.captions) caption(ctx, project, frame, scale);
}

export function renderScene(ctx: Ctx, project: Project, index: number, frame: number, res: Resources, options: RenderOptions = {}) {
  if (project.framing) { renderFramed(ctx, project, index, frame, res, options); return; }
  const scene = project.scenes[index], { w, h, base } = sizeOf(project, options), color = options.transparent ? null : mixer(project, scene)(scene.background);
  ctx.save();
  // Around the picture of the drawing board there is no paper.
  if (options.port) { paper(ctx, w, h, null); if (color !== null) { ctx.setTransform(...base); ctx.fillStyle = color; ctx.fillRect(0, 0, project.width, project.height); } } else paper(ctx, w, h, color);
  for (const layer of scene.layers) if (options.only ? options.only.layer === layer.id : !layer.parent || !groupOf(scene, layer)) paintLayer(ctx, project, index, options.only?.bare ? { ...layer, visible: true, blend: 'normal' } : layer, frame, res, options);
  ctx.restore();
}
function paper(ctx: Ctx, w: number, h: number, color: string | null) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (color === null) ctx.clearRect(0, 0, w, h); else { ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); }
}
/** The old scene turns into the new one: layers with the same name and kind travel, the others fade. */
function renderMorph(ctx: Ctx, project: Project, from: { index: number; local: number }, to: { index: number; local: number }, k: number, res: Resources, options: RenderOptions) {
  const a = project.scenes[from.index], b = project.scenes[to.index], scale = options.scale ?? 1, w = Math.round(project.width * scale), h = Math.round(project.height * scale), e = ease('inOut', k);
  const twin = (l: Layer, others: Layer[], frame: number) => others.find((x) => x.name === l.name && x.content.type === l.content.type && isShown(x, frame));
  ctx.save();
  const ma = mixer(project, a), mb = mixer(project, b); paper(ctx, w, h, options.transparent ? null : ma(a.background));
  if (!options.transparent) { ctx.globalAlpha = e; ctx.fillStyle = mb(b.background); ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
  const alone = (s: Scene, l: Layer) => !l.parent || !groupOf(s, l);
  for (const l of a.layers) if (alone(a, l) && !(isShown(l, from.local) && twin(l, b.layers, to.local))) paintLayer(ctx, project, from.index, l, from.local, res, options, { alpha: 1 - clamp(k * 2.2, 0, 1) });
  for (const l of b.layers) {
    if (!alone(b, l)) continue; const old = isShown(l, to.local) && l.content.type !== 'group' ? twin(l, a.layers, from.local) : undefined;
    if (!old) { paintLayer(ctx, project, to.index, l, to.local, res, options, { alpha: clamp(k * 2.2 - 1.2, 0, 1) }); continue; }
    const m0 = layerMatrix(project, a, old, from.local, options.ignoreCamera), m1 = layerMatrix(project, b, l, to.local, options.ignoreCamera), x = contentBox(project, old, from.local), y = contentBox(project, l, to.local);
    // Each is stretched over the box the other has, so that both fill the same place on the way.
    const fit = (m: Matrix, over: Box, own: Box): Matrix => { const sx = over.width / (own.width || 1), sy = over.height / (own.height || 1); return multiply(m, [sx, 0, 0, sy, over.x - own.x * sx, over.y - own.y * sy]); };
    const between = (p: Matrix, q: Matrix) => p.map((v, i) => lerp(v, q[i], e)) as Matrix, same = JSON.stringify(old.content) === JSON.stringify(l.content);
    // A shape grows into the other shape; words keep their proportions and only travel.
    const p = old.content, q = l.content;
    if (p.type === 'shape' && q.type === 'shape' && p.kind === q.kind) {
      const n = (u: number, v: number) => lerp(u, v, e), color = (u: string, v: string) => (u && v ? mix(ma(u), mb(v), e) : v || u);
      paintLayer(ctx, project, to.index, { ...l, content: { ...q, width: n(p.width, q.width), height: n(p.height, q.height), radius: n(Math.min(p.radius, p.width / 2, p.height / 2), Math.min(q.radius, q.width / 2, q.height / 2)), strokeWidth: n(p.strokeWidth, q.strokeWidth), fill: color(p.fill, q.fill), stroke: color(p.stroke, q.stroke), ...((p.fill2 || q.fill2) && { fill2: color(p.fill2 || p.fill, q.fill2 || q.fill), angle: q.angle ?? p.angle }) } }, to.local, res, options, { matrix: between(m0, m1), still: true });
      continue;
    }
    if (!same && x && y && q.type === 'text') {
      const a0 = apply(m0, x.x + x.width / 2, x.y + x.height / 2), a1 = apply(m1, y.x + y.width / 2, y.y + y.height / 2), go = (m: Matrix, c: [number, number]): Matrix => { const out = [...m] as Matrix; out[4] += lerp(a0[0], a1[0], e) - c[0]; out[5] += lerp(a0[1], a1[1], e) - c[1]; return out; };
      paintLayer(ctx, project, from.index, old, from.local, res, options, { alpha: 1 - clamp(k * 2.4, 0, 1), matrix: go(m0, a0), still: true }); paintLayer(ctx, project, to.index, l, to.local, res, options, { alpha: clamp(k * 2.4 - 1.4, 0, 1), matrix: go(m1, a1), still: true }); continue;
    }
    if (!x || !y) { paintLayer(ctx, project, to.index, l, to.local, res, options, { alpha: e }); continue; }
    if (!same) paintLayer(ctx, project, from.index, old, from.local, res, options, { alpha: 1 - clamp(e * 1.6 - 0.3, 0, 1), matrix: between(m0, fit(m1, y, x)), still: true });
    paintLayer(ctx, project, to.index, l, to.local, res, options, { alpha: same ? 1 : clamp(e * 1.6 - 0.3, 0, 1), matrix: between(fit(m0, x, y), m1), still: true });
  }
  ctx.restore();
}

interface Over { alpha?: number; matrix?: Matrix; still?: boolean; /** It is drawn with the figure that holds it. */ inHand?: boolean; /** What the group it belongs to does to all of its layers. */ through?: Matrix; /** It is only wanted for its shape, to cut another layer. */ shape?: boolean }
function paintLayer(ctx: Ctx, project: Project, index: number, layer: Layer, frame: number, res: Resources, options: RenderOptions, over: Over = {}) {
  if (!isShown(layer, frame)) return;
  const scene = project.scenes[index]; if (layer.held && !over.inHand && holderOf(scene, layer, frame)) return;
  const { w, h, k: scale, base } = sizeOf(project, options), root = over.through ? multiply(over.through, base) : base, busy = layer.content.type === 'puppet' && isBusy(scene, layer, frame), c = layer.content, mixed = mixer(project, scene);
  const p = over.still ? pose(project, scene, { ...layer, motion: undefined }, frame) : pose(project, scene, layer, frame), alpha = (options.only?.bare ? 1 : clamp(sample(layer.transform.opacity, frame), 0, 1)) * p.alpha * (over.alpha ?? 1);
  if (alpha <= 0 || p.wipe <= 0) return;
  if (c.type === 'prop' && TREATMENTS.includes(c.kind)) {
    const colors = PROPS[c.kind].colors.map((x, i) => mixed(c.colors[i] || x)), seconds = (frame - layer.start) / project.fps; if (!options.port) { treat(ctx, c.kind, w, h, colors, c.seed, seconds, (a, b) => res.createCanvas(a, b)); return; }
    const f = Math.min(1, scale), glass = res.createCanvas(Math.round(project.width * f), Math.round(project.height * f)); treat(glass.ctx, c.kind, Math.round(project.width * f), Math.round(project.height * f), colors, c.seed, seconds, (a, b) => res.createCanvas(a, b)); ctx.save(); ctx.setTransform(...base); ctx.drawImage(glass.canvas, 0, 0, project.width, project.height); ctx.restore(); return;
  }
  const plain = over.matrix ?? layerMatrix(project, scene, layer, frame, options.ignoreCamera);
  let m = multiply(multiply(root, [1, 0, 0, 1, p.dx, p.dy]), plain);
  if (p.scale !== 1 || p.turn) {
    // Around the middle of what is drawn, wherever its anchor is.
    const b = contentBox(project, layer, frame), x = b ? b.x + b.width / 2 : 0, y = b ? b.y + b.height / 2 : 0, r = (p.turn * Math.PI) / 180, cos = Math.cos(r) * p.scale, sin = Math.sin(r) * p.scale;
    m = multiply(m, [cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y]);
  }
  const strokes = c.type === 'drawing' ? strokesOf(c.cels, celAt(c.cels, frame - layer.start)) : null, live = options.live?.layerId === layer.id, shadow = over.shape ? 0 : layer.shadow ?? 0, group = c.type === 'group';
  const draw = (to: Ctx) => {
    if (p.wipe < 1) { const b = contentBox(project, layer, frame); if (b) { const pad = Math.max(b.width, b.height) * 0.06; to.beginPath(); to.rect(b.x - pad, b.y - pad, (b.width + pad * 2) * p.wipe, b.height + pad * 2); to.clip(); } }
    if (group) {
      // What the group goes through as a whole, all that belongs to it goes through.
      const through = p.scale !== 1 || p.turn || p.dx || p.dy || over.through ? multiply(multiply(m, invert(plain)), invert(base)) : undefined;
      for (const l of scene.layers) if (l.parent && groupOf(scene, l)?.id === layer.id) paintLayer(to, project, index, l, frame, res, { ...options, only: undefined }, { ...(through && { through }) });
    } else drawContent(to, project, index, layer, frame, res, p, options);
  };
  if (options.onion?.layerId === layer.id) onion(ctx, layer, m, frame, options.onion);
  const swept = layer.shutter && !over.matrix && !group ? sweep(project, index, layer, frame, res, options, p, root, scale, w, h) : null, effects = over.shape ? undefined : layer.effects?.some((e) => !e.off) ? layer.effects : undefined, mask = layer.mask && scene.layers.find((l) => l.id === layer.mask!.by);
  // Anything made of overlapping parts fades, erases or blends as one picture on its own sheet. A single stroke of paint does not need one.
  const single = layer.blend === 'normal' && ((c.type === 'text' && !c.outline) || c.type === 'number' || c.type === 'image' || (c.type === 'puppet' && !busy) || (c.type === 'shape' && c.kind !== 'heart' && !(c.fill && c.strokeWidth > 0)));
  const sheet = swept || (alpha < 1 && !single) || (layer.blend !== 'normal' && !over.shape) || p.blur > 0.01 || shadow > 0 || strokes?.some((s) => s.tool === 'eraser') || live || effects || mask;
  ctx.save();
  if (sheet) {
    let own: Sheet = swept ?? res.createCanvas(w, h);
    if (!swept) { own.ctx.save(); own.ctx.setTransform(...m); draw(own.ctx); if (live) { own.ctx.setTransform(...m); options.live!.draw(own.ctx); } own.ctx.restore(); }
    if (mask) {
      const shape = res.createCanvas(w, h); if (isShown({ ...mask, visible: true }, frame)) paintLayer(shape.ctx, project, index, { ...mask, visible: true, blend: 'normal', mask: undefined, transform: { ...mask.transform, opacity: SOLID } }, frame, res, { ...options, onion: undefined, live: undefined, only: undefined }, { shape: true, ...(over.through && { through: over.through }) });
      own.ctx.save(); own.ctx.setTransform(1, 0, 0, 1, 0, 0); own.ctx.globalAlpha = 1; own.ctx.globalCompositeOperation = layer.mask!.way === 'in' ? 'destination-in' : 'destination-out'; own.ctx.drawImage(shape.canvas, 0, 0); own.ctx.restore();
    }
    if (effects) own = applyEffects(own, effects, { w, h, k: scale, frame, fps: project.fps, make: (a, b) => res.createCanvas(a, b), mix: mixed });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = layer.blend === 'normal' || over.shape ? 'source-over' : layer.blend;
    if (shadow > 0) { const u = Math.min(project.width, project.height) * scale; ctx.shadowColor = `rgba(8,12,24,${0.55 * shadow})`; ctx.shadowBlur = u * 0.05 * (0.4 + shadow); ctx.shadowOffsetY = u * 0.018 * (0.4 + shadow); }
    if (p.blur > 0.01) {
      // Shrinking a picture and stretching it again softens it the same way in every browser and in Node.
      const f = 1 / (1 + p.blur * 15), sw = Math.max(2, Math.round(w * f)), sh = Math.max(2, Math.round(h * f)), half = res.createCanvas(Math.max(2, Math.round(w * Math.sqrt(f))), Math.max(2, Math.round(h * Math.sqrt(f)))), small = res.createCanvas(sw, sh), hw = Math.max(2, Math.round(w * Math.sqrt(f))), hh = Math.max(2, Math.round(h * Math.sqrt(f)));
      half.ctx.drawImage(own.canvas, 0, 0, hw, hh); small.ctx.drawImage(half.canvas, 0, 0, sw, sh); half.ctx.clearRect(0, 0, hw, hh); half.ctx.drawImage(small.canvas, 0, 0, hw, hh); ctx.drawImage(half.canvas, 0, 0, w, h);
    } else ctx.drawImage(own.canvas, 0, 0);
  } else { ctx.setTransform(...m); ctx.globalAlpha = alpha; draw(ctx); }
  ctx.restore();
}
const SOLID = { value: 1, keys: [] };

/** Whether the camera jumps to another view after one moment and up to another. */
const cutBetween = (c: Scene['camera'], from: number, to: number) => [c.x, c.y, c.zoom].some((a) => a.keys.some((k, i) => i > 0 && k.frame > from && k.frame <= to && a.keys[i - 1].ease === 'hold'));

/** Draws what moves as a shutter sees it: many times along its way since the last moment, each time a little. Null when nothing moves. */
function sweep(project: Project, index: number, layer: Layer, frame: number, res: Resources, options: RenderOptions, p: Pose, root: Matrix, scale: number, w: number, h: number): Sheet | null {
  const scene = project.scenes[index], b = contentBox(project, layer, frame), from = Math.max(layer.start, 0, frame - layer.shutter!); if (!b || from >= frame) return null;
  const at = (f: number) => multiply(multiply(root, [1, 0, 0, 1, p.dx, p.dy]), layerMatrix(project, scene, layer, f, options.ignoreCamera)), corners = (m: Matrix) => [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(([x, y]) => apply(m, x, y)), now = corners(at(frame)), then = corners(at(from)), far = Math.max(...now.map(([x, y], i) => Math.hypot(x - then[i][0], y - then[i][1])));
  if (far < 3 * scale || (!options.ignoreCamera && cutBetween(scene.camera, from, frame))) return null;
  const n = Math.round(clamp(far / (7 * scale), 4, 22)), one = res.createCanvas(w, h), all = res.createCanvas(w, h); all.ctx.globalCompositeOperation = 'lighter'; all.ctx.globalAlpha = 1 / n;
  for (let i = 0; i < n; i++) { one.ctx.setTransform(1, 0, 0, 1, 0, 0); one.ctx.clearRect(0, 0, w, h); one.ctx.setTransform(...at(lerp(from, frame, (i + 1) / n))); drawContent(one.ctx, project, index, layer, frame, res, p, options); all.ctx.drawImage(one.canvas, 0, 0); }
  all.ctx.globalCompositeOperation = 'source-over'; all.ctx.globalAlpha = 1; return all;
}
/** The drawing of a sequence that is up at a frame of its layer. */
export function poseAt(c: Extract<Content, { type: 'image' }>, own: number) { let out = null as null | NonNullable<typeof c.poses>[number]; for (const q of c.poses ?? []) { if (q.frame > own) break; out = q; } return out ?? { frame: 0, assetId: c.assetId, width: c.width, height: c.height, x: 0, y: 0 }; }

function onion(ctx: Ctx, layer: Layer, m: Matrix, frame: number, { before, after, table }: NonNullable<RenderOptions['onion']>) {
  if (layer.content.type !== 'drawing') return;
  const cels = layer.content.cels, now = celAt(cels, frame - layer.start), i = now ? cels.indexOf(now) : -1;
  ctx.setTransform(...m);
  const ghost = (index: number, color: string, k: number) => {
    const cel = cels[index];
    if (!cel || index === i) return;
    ctx.globalAlpha = 0.32 / k;
    for (const s of strokesOf(cels, cel)) if (s.tool !== 'eraser' && s.tool !== 'fill') drawStroke(ctx, s, color);
  };
  for (const id of table ?? []) { const q = cels.findIndex((x) => x.id === id); if (q >= 0) ghost(q, '#4a6fd8', 0.8); }
  for (let k = before; k >= 1; k--) ghost(i - k, '#e0457b', k);
  for (let k = after; k >= 1; k--) ghost(i + k, '#2a9d8f', k);
  ctx.globalAlpha = 1;
}

/** Draws what a figure holds, between the parts of the figure. Whatever the figure goes through as a whole, what it holds goes through with it. */
function inHand(ctx: Ctx, project: Project, index: number, layer: Layer, frame: number, res: Resources, options: RenderOptions) {
  const scene = project.scenes[index], base = sizeOf(project, options).base, now = ctx.getTransform?.(); return (item: Layer) => { const whole = multiply(multiply([now.a, now.b, now.c, now.d, now.e, now.f], invert(layerMatrix(project, scene, layer, frame, options.ignoreCamera))), layerMatrix(project, scene, item, frame, options.ignoreCamera)); paintLayer(ctx, project, index, item, frame, res, options, { matrix: multiply(invert(base), whole), inHand: true }); };
}
function drawContent(ctx: Ctx, project: Project, sceneIndex: number, layer: Layer, frame: number, res: Resources, p: Pose, options: RenderOptions) {
  const mixed = mixer(project, project.scenes[sceneIndex]), c = themed(layer.content, mixed), own = frame - layer.start, seconds = own / project.fps;
  switch (c.type) {
    case 'drawing': {
      const strokes = drawnAt(layer, frame), make = (w: number, h: number) => res.createCanvas(w, h);
      if (p.draw >= 1) strokes.forEach((s) => drawStroke(ctx, s, undefined, mixed, make));
      else { let left = strokes.reduce((n, s) => n + s.points.length, 0) * p.draw; for (const s of strokes) { if (left <= 3) break; const n = Math.min(s.points.length, Math.floor(left / 3) * 3); drawStroke(ctx, n < s.points.length ? { ...s, points: s.points.slice(0, n), cuts: undefined } : s, undefined, mixed, make); left -= s.points.length; } }
      break;
    }
    case 'group': break;
    case 'physics': { const q = tinted(wholeOf(project, project.scenes[sceneIndex], layer), mixed); ctx.save(); ctx.beginPath(); ctx.rect(-c.width / 2, -c.height / 2, c.width, c.height); ctx.clip(); putPhysics(ctx, runOf(q, Math.max(0, seconds)), Math.max(0, seconds), (id, across) => res.image(id, across), (w, h) => res.createCanvas(w, h)); ctx.restore(); break; }
    case 'space': { if (c.painting) openPaintings(c.painting, (id) => res.image(id), (w, h) => res.createCanvas(w, h)); const s = inked(c, mixed), at24 = (own / project.fps) * 24, said = saidIn(project, sceneIndex, c, layer.start + own), ahead = said ? null : glanced(s, at24); if (ahead) { ctx.drawImage(ahead, -c.width / 2, -c.height / 2, c.width, c.height); break; } ctx.save(); ctx.beginPath(); ctx.rect(-c.width / 2, -c.height / 2, c.width, c.height); ctx.clip(); putSpace(ctx, spaceAt(s, at24, said ? { said } : {}), (w, h) => res.createCanvas(w, h)); ctx.restore(); break; }
    case 'shape': drawShape(ctx, c, p.draw); break;
    case 'icon': drawIcon(ctx, c.name, 0, 0, c.width, c.height, c.color || lookFor(project, project.scenes[sceneIndex]).accent, c.strokeWidth, p.draw); break;
    case 'text': drawText(ctx, c, seconds); break;
    case 'prop': { const thing = drawnThing(project, c), tint = mixed; if (thing && drawThing(ctx, thing, c, (id, across) => res.image(id, across), { t: (frame / project.fps) * c.speed, on: lightAt(c.light, frame, project.fps), seed: c.seed, tint })) break; drawProp(ctx, c.kind, c.width, c.height, c.colors, c.seed, (PROPS[c.kind]?.own ? own : frame) / project.fps * c.speed, tint, lightAt(c.light, frame, project.fps)); break; }
    case 'image': {
      const turn = bendAt(c, own); if (turn && drawBend(ctx, turn, (id) => res.image(id) as never, (image, w, h) => { const s = res.createCanvas(w, h); s.ctx.drawImage(image, 0, 0, w, h); return s.ctx.getImageData(0, 0, w, h); }, (w, h) => res.createCanvas(w, h))) break;
      const q = poseAt(c, own), t = ctx.getTransform?.(), image = res.image(q.assetId, t && q.width * Math.hypot(t.a, t.b));
      image ? ctx.drawImage(image, q.x - q.width / 2, q.y - q.height / 2, q.width, q.height) : missing(ctx, c, 'Picture is not on this device');
      break;
    }
    case 'puppet': {
      const scene = project.scenes[sceneIndex], figure = isBusy(scene, layer, frame) ? figureAt(project, scene, layer, frame) : null, put = inHand(ctx, project, sceneIndex, layer, frame, res, options), holds: Hold[] = (figure?.holds ?? []).map(({ item, limb, front, side }) => ({ limb, front, ...(side && { side }), draw: () => put(item) }));
      const set = c.set ? project.sets?.find((q) => q.id === c.set) : undefined; if (set) {
        const at = heldFrame(c, own), mouth = c.characterId ? mouthAt(project, sceneIndex, c.characterId, layer.start + at) : null, d = figure?.d ?? dress(c, set, at, project.fps, project.motions ?? [], hash(layer.id) % 10);
        const dots = (id: string, [w, h]: Point) => { const image = res.image(id); if (!image) return null; const s = res.createCanvas(w, h); s.ctx.drawImage(image, 0, 0, w, h); return s.ctx.getImageData(0, 0, w, h); }, parts = (id: string, rig: Rig) => { const image = res.image(id); return image && partsOf(image as object, rig, () => dots(id, rig.size)!); };
        if (!drawSet(ctx, d, set, { open: mouth?.open ?? 0, round: mouth?.round ?? 0, ...(mouth?.mouth && { say: (l) => voiced(l, mouth) }) }, parts, dots, (a, b) => res.createCanvas(a, b), holds, !!figure?.stoop)) missing(ctx, c, 'Picture is not on this device'); break;
      }
      const image = res.image(c.assetId); if (!image) { missing(ctx, c, 'Picture is not on this device'); break; }
      const at = heldFrame(c, own), [w, h] = c.rig.size, parts = partsOf(image as object, c.rig, () => { const s = res.createCanvas(w, h); s.ctx.drawImage(image, 0, 0, w, h); return s.ctx.getImageData(0, 0, w, h); });
      const mouth = c.characterId ? mouthAt(project, sceneIndex, c.characterId, layer.start + at) : null;
      drawPuppet(ctx, c, parts, figure?.bones ?? bonesFor(c, at, project.fps, project.motions ?? []), { look: voiced(faceFor(c, at, project.fps, hash(layer.id) % 10), mouth), open: 0, round: 0 }, (a, b) => res.createCanvas(a, b), holds, !!figure?.stoop);
      break;
    }
    case 'video': {
      const image = res.video(c.assetId, videoTime(project, c, own));
      image ? ctx.drawImage(image, -c.width / 2, -c.height / 2, c.width, c.height) : missing(ctx, c, 'Video is not ready');
      break;
    }
    case 'character': {
      const character = project.characters.find((x) => x.id === c.characterId);
      if (!character) break;
      drawCharacter(ctx, {
        look: character.look, art: character.drawn ? { drawn: character.drawn, image: (id) => res.image(id) } : null, facing: c.facing, frame, fps: project.fps, actions: c.actions, expressions: c.expressions,
        ...(() => { const said = mouthAt(project, sceneIndex, character.id, frame); return { mouth: said, said }; })(), looks: c.looks, seed: hash(character.id) % 10, busy: busyWith(project, project.scenes[sceneIndex], layer, frame, inHand(ctx, project, sceneIndex, layer, frame, res, options)),
      });
      break;
    }
    default: drawBlock(c, { ctx, t: seconds, fps: project.fps, look: lookFor(project, project.scenes[sceneIndex]), image: (id) => res.image(id) });
  }
}
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

function videoTime(project: Project, c: Extract<Content, { type: 'video' }>, own: number) {
  const length = project.assets.find((a) => a.id === c.assetId)?.seconds ?? 0, frame = own - (own % (c.hold ?? 1)), t = c.time ? Math.max(0, sample(c.time, frame)) : frame / project.fps + c.offset;
  return !length ? t : c.loop && !c.time ? t % length : Math.min(t, Math.max(0, length - 0.04));
}
/** Every video shown at a film frame with the moment it needs, so an exporter can seek before drawing. */
export function videosAt(project: Project, frame: number): { assetId: string; seconds: number; retimed: boolean }[] {
  const at = locate(project, frame);
  if (!at) return [];
  const out: { assetId: string; seconds: number; retimed: boolean }[] = [];
  for (const { index, local } of [at, ...(at.leaving ? [at.leaving] : [])])
    for (const layer of project.scenes[index].layers)
      if (layer.content.type === 'video' && isShown(layer, local))
        out.push({ assetId: layer.content.assetId, seconds: videoTime(project, layer.content, local - layer.start), retimed: !!layer.content.time || (layer.content.hold ?? 1) > 1 });
  return out;
}

export function mouthAt(project: Project, sceneIndex: number, characterId: string, local: number): Speech | null {
  const scene = project.scenes[sceneIndex];
  let all: ReturnType<typeof spans> | null = null;
  for (const clip of project.audio) {
    if (clip.characterId !== characterId || clip.track === 'music' || !clip.mouth.length) continue;
    let from = clip.start;
    if (clip.sceneId !== scene.id) {
      if (clip.sceneId) continue;
      from -= (all ??= spans(project))[sceneIndex].start;
    }
    if (local >= from && local < from + clip.duration) { const t = (local - from) / project.fps + clip.offset; return speechAt(clip.mouth, t, project.fps, sampleMouth(clip.mouth, t), clip.manner); }
  }
  return null;
}

/** What the figures of a scene with a camera say at a frame, for those that have a drawn head and a voice. */
function saidIn(project: Project, sceneIndex: number, c: Extract<Content, { type: 'space' }>, local: number): Record<string, Speech> | null {
  let out: Record<string, Speech> | null = null; for (const f of c.fighters) { if (!f.head || !f.characterId) continue; const said = mouthAt(project, sceneIndex, f.characterId, local); if (said) (out ??= {})[f.id] = said; } return out;
}
function missing(ctx: Ctx, c: { width: number; height: number }, text: string) {
  ctx.fillStyle = '#d8d4e2'; ctx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height);
  ctx.fillStyle = '#4b4560'; ctx.font = `600 ${Math.max(12, Math.min(c.width / 14, 28))}px ${FONTS.sans}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 0);
}

function drawShape(ctx: Ctx, c: Extract<Content, { type: 'shape' }>, drawn = 1) {
  const w = c.width, h = c.height;
  ctx.beginPath();
  if (c.kind === 'rect') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(c.radius, w / 2, h / 2));
  else if (c.kind === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU);
  else if (c.kind === 'line' || c.kind === 'arrow') {
    const x = -w / 2 + w * drawn, y = -h / 2 + h * drawn, l = Math.hypot(w, h) || 1, r = Math.min(l * 0.4 * drawn, (c.strokeWidth || 6) * 3.4), ux = w / l, uy = h / l;
    ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(x, y);
    if (c.kind === 'arrow') { ctx.moveTo(x - (ux * 0.85 - uy * 0.6) * r, y - (uy * 0.85 + ux * 0.6) * r); ctx.lineTo(x, y); ctx.lineTo(x - (ux * 0.85 + uy * 0.6) * r, y - (uy * 0.85 - ux * 0.6) * r); }
  }
  else if (c.kind === 'bubble') {
    ctx.roundRect(-w / 2, -h / 2, w, h * 0.82, Math.min(w, h) * 0.25);
    ctx.moveTo(-w * 0.2, h * 0.31); ctx.lineTo(-w * 0.28, h / 2); ctx.lineTo(-w * 0.04, h * 0.31);
  } else if (c.kind !== 'heart') {
    const star = c.kind === 'star', n = Math.max(3, Math.round(c.sides)) * (star ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * TAU) / n, r = star && i % 2 ? 0.45 : 1;
      ctx.lineTo((Math.cos(a) * w * r) / 2, (Math.sin(a) * h * r) / 2);
    }
    ctx.closePath();
  }
  ctx.lineJoin = ctx.lineCap = 'round';
  if (c.kind === 'heart') { ctx.save(); ctx.scale(w / 100, h / 100); ctx.fillStyle = c.fill; heart(ctx, 0, 0, 42); ctx.restore(); }
  else if (c.fill && c.kind !== 'line' && c.kind !== 'arrow') {
    ctx.save();
    // A pen draws the outline first; the paint follows it.
    if (drawn < 1) ctx.globalAlpha *= clamp((drawn - 0.55) / 0.45, 0, 1);
    if (c.fill2) { const a = ((c.angle ?? 45) * Math.PI) / 180, r = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2, g = ctx.createLinearGradient(-Math.cos(a) * r, -Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) * r); g.addColorStop(0, c.fill); g.addColorStop(1, c.fill2); ctx.fillStyle = g; } else ctx.fillStyle = c.fill;
    ctx.fill(); ctx.restore();
  }
  const open = c.kind === 'line' || c.kind === 'arrow';
  if (c.strokeWidth > 0 || open || drawn < 1) {
    ctx.strokeStyle = c.stroke || c.fill; ctx.lineWidth = c.strokeWidth || (open ? 6 : 4);
    if (drawn < 1 && !open) { const l = 2.2 * (w + h); ctx.setLineDash([l * drawn, l]); }
    ctx.stroke(); ctx.setLineDash([]);
  }
}

export function wrapText(ctx: Ctx, text: string, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let row = '';
    // Languages written without spaces wrap between characters.
    const words = width > 0 ? paragraph.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]|[^\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]+\s*|\s+/g) ?? [] : [paragraph];
    for (const word of words) {
      if (row && width > 0 && ctx.measureText((row + word).trimEnd()).width > width) { out.push(row.trimEnd()); row = ''; }
      row += word;
    }
    out.push(row.trimEnd());
  }
  return out;
}

/** Words between *stars* take the accent colour. */
function marked(text: string): { plain: string; lit: boolean[] } {
  const lit: boolean[] = []; let plain = '', on = false;
  for (const c of text) { if (c === '*') { on = !on; continue; } plain += c; for (let i = 0; i < c.length; i++) lit.push(on); }
  return { plain, lit };
}
const NOISE = '#%&/=+<>?ABCDEFGHKLMNRSTXYZ0123456789';
/** The letters a text is set in, as a canvas wants them named. */
export const textFont = (c: Extract<Content, { type: 'text' }>) => `${c.weight} ${c.size}px ${family(c.font)}`;
function drawText(ctx: Ctx, c: Extract<Content, { type: 'text' }>, seconds: number) {
  ctx.font = textFont(c);
  ctx.textAlign = c.align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const { plain, lit } = c.accent ? marked(c.text) : { plain: c.text, lit: [] }, rows = wrapText(ctx, plain, c.width), step = c.size * 1.2, split = c.effect === 'words' || c.effect === 'letters' || c.effect === 'wave' || c.effect === 'scramble';
  let left = c.effect === 'typewriter' ? Math.floor(seconds * 18) : Infinity;
  if (c.effect === 'pop') { const k = clamp(seconds / 0.35, 0, 1), s = Math.max(0.001, 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2); ctx.scale(s, s); }
  const x = c.align === 'left' ? -c.width / 2 : c.align === 'right' ? c.width / 2 : 0, put = (text: string, px: number, y: number, color: string) => {
    if (c.outline) { ctx.strokeStyle = c.outline; ctx.lineWidth = Math.max(2, c.size * 0.14); ctx.strokeText(text, px, y); }
    ctx.fillStyle = color; ctx.fillText(text, px, y);
  };
  let from = 0, order = 0;
  rows.forEach((row, i) => {
    let y = (i - (rows.length - 1) / 2) * step;
    const shown = [...row].slice(0, left).join(''); left -= [...row].length;
    ctx.save();
    if (c.effect === 'rise') { const k = clamp((seconds - i * 0.12) / 0.5, 0, 1), e = 1 - (1 - k) ** 3; ctx.globalAlpha *= e; y += (1 - e) * c.size * 0.6; }
    if (!c.accent && !split) { put(shown, x, y, c.color); ctx.restore(); return; }
    // Piece by piece: runs of one colour, words, or letters.
    const at = Math.max(from, plain.indexOf(row, from)); from = at + row.length;
    const start = x - (c.align === 'center' ? ctx.measureText(row).width / 2 : c.align === 'right' ? ctx.measureText(row).width : 0); ctx.textAlign = 'left';
    const text = c.effect === 'typewriter' ? shown : row, pieces: [number, string][] = [];
    if (split && c.effect !== 'words') { let n = 0; for (const ch of text) { if (ch.trim()) pieces.push([n, ch]); n += ch.length; } }
    else for (const m of text.matchAll(c.effect === 'words' ? /\S+/g : /[\s\S]+/g)) { let a = m.index; for (let n = a + 1; n <= m.index + m[0].length; n++) if (n === m.index + m[0].length || !!lit[at + n] !== !!lit[at + a]) { pieces.push([a, text.slice(a, n)]); a = n; } }
    let word = -1;
    for (const [n, piece] of pieces) {
      const turn = c.effect === 'words' ? (n === 0 || /\s/.test(text[n - 1]) ? ++order : Math.max(order, word)) : ++order; word = turn;
      const color = c.accent && lit[at + n] ? c.accent : c.color, px = start + ctx.measureText(row.slice(0, n)).width; ctx.save(); let py = y, say = piece;
      if (c.effect === 'words') { const k = ease('expo', clamp((seconds - (turn - 1) * 0.085) / 0.7, 0, 1)); ctx.globalAlpha *= clamp(k * 1.6, 0, 1); py += (1 - k) * c.size * 0.55; }
      else if (c.effect === 'letters') { const k = ease('back', clamp((seconds - (turn - 1) * 0.03) / 0.45, 0, 1)); ctx.globalAlpha *= clamp(k * 1.5, 0, 1); py += (1 - k) * c.size * 0.7; }
      else if (c.effect === 'wave') { ctx.globalAlpha *= clamp((seconds - (turn - 1) * 0.03) / 0.3, 0, 1); py += Math.sin(seconds * 3.6 - turn * 0.45) * c.size * 0.07; }
      else if (c.effect === 'scramble') { const settled = 0.25 + (turn - 1) * 0.035; if (seconds < (turn - 1) * 0.02) { ctx.restore(); continue; } if (seconds < settled) say = NOISE[Math.floor(random(turn * 97 + Math.floor(seconds * 18))() * NOISE.length)]; }
      put(say, px, py, color); ctx.restore();
    }
    ctx.restore();
  });
}

/** The spoken line at a film frame, for captions. */
export function lineAt(project: Project, frame: number): string {
  const all = spans(project);
  for (const clip of project.audio) {
    if (clip.track !== 'dialogue' || !clip.text) continue;
    const from = clipStart(project, clip, all);
    if (from !== null && frame >= from && frame < from + clip.duration) return clip.text;
  }
  return '';
}
export function caption(ctx: Ctx, project: Project, frame: number, scale: number | Matrix) {
  const text = lineAt(project, frame);
  if (!text) return;
  const upright = project.height > project.width * 1.05, size = Math.min(project.height * 0.045, project.width * 0.052);
  ctx.save();
  if (typeof scale === 'number') ctx.setTransform(scale, 0, 0, scale, 0, 0); else ctx.setTransform(...scale);
  ctx.font = `600 ${size}px ${FONTS.sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const rows = wrapText(ctx, text, project.width * 0.8), foot = project.height * (upright ? 0.84 : 0.94), pad = size * 0.5;
  // A dark plate, so the words can be read on any picture.
  const w = Math.max(...rows.map((r) => ctx.measureText(r).width)) + pad * 2.4;
  ctx.beginPath(); ctx.roundRect((project.width - w) / 2, foot - (rows.length - 1) * size * 1.25 - size * 0.86 - pad * 0.7, w, (rows.length - 1) * size * 1.25 + size * 1.16 + pad * 1.4, size * 0.4); ctx.fillStyle = 'rgba(10,12,20,.74)'; ctx.fill();
  rows.forEach((row, i) => {
    const y = foot - (rows.length - 1 - i) * size * 1.25;
    ctx.fillStyle = '#fff'; ctx.fillText(row, project.width / 2, y);
  });
  ctx.restore();
}

/** The layer's own box around its anchor, for selecting and framing. */
export function contentBox(project: Project, layer: Layer, frame: number): Box | null {
  const c = layer.content;
  switch (c.type) {
    case 'drawing': return strokesBounds(drawnAt(layer, frame, true));
    case 'text': {
      const rows = (c.accent ? c.text.replaceAll('*', '') : c.text).split('\n'), w = c.width || Math.max(...rows.map((r) => r.length)) * c.size * /* fonts that people bring for titles are narrower than ours */ (c.font.startsWith('font-') ? 0.48 : 0.56);
      const h = rows.reduce((n, r) => n + (c.width ? Math.max(1, Math.ceil((r.length * c.size * 0.53) / c.width)) : 1), 0) * c.size * 1.2;
      return { x: c.width || c.align === 'center' ? -w / 2 : c.align === 'left' ? 0 : -w, y: -h / 2, width: w, height: h };
    }
    case 'character': { const who = project.characters.find((x) => x.id === c.characterId); return who ? characterBounds(who.look) : null; }
    case 'image': { const q = poseAt(c, frame - layer.start); return { x: q.x - q.width / 2, y: q.y - q.height / 2, width: q.width, height: q.height }; }
    case 'puppet': { const set = c.set && project.sets?.find((s) => s.id === c.set); return set ? boxAt(c, set, Math.max(0, frame - layer.start)) : { x: -c.width / 2, y: -c.height / 2, width: c.width, height: c.height }; }
    case 'number': { const w = Math.max(numberText(c, c.from).length, numberText(c, c.to).length) * c.size * 0.58; return { x: c.align === 'center' ? -w / 2 : c.align === 'left' ? 0 : -w, y: -c.size * 0.6, width: w, height: c.size * 1.2 }; }
    default: return { x: -c.width / 2, y: -c.height / 2, width: c.width, height: c.height };
  }
}
/** The layer's outline on the film frame: four corners, clockwise from the top left. */
export function layerCorners(project: Project, scene: Scene, layer: Layer, frame: number, ignoreCamera = false): [number, number][] | null {
  const b = contentBox(project, layer, frame);
  if (!b) return null;
  const m = layerMatrix(project, scene, layer, frame, ignoreCamera);
  return [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(([x, y]) => apply(m, x, y));
}
/** The topmost unlocked layer under a point of the film frame. */
export function pick(project: Project, scene: Scene, frame: number, x: number, y: number, ignoreCamera = false): Layer | null {
  // What a hand holds lies on top of its figure.
  for (const layer of [...scene.layers].reverse().sort((a, b) => Number(!!holderOf(scene, b, frame)) - Number(!!holderOf(scene, a, frame)))) {
    if (layer.locked || !isShown(layer, frame)) continue;
    const b = contentBox(project, layer, frame);
    if (!b) continue;
    const [lx, ly] = apply(invert(layerMatrix(project, scene, layer, frame, ignoreCamera)), x, y);
    if (lx >= b.x && lx <= b.x + b.width && ly >= b.y && ly <= b.y + b.height) return layer;
  }
  return null;
}

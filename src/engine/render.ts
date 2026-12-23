import { clamp, sample, TAU } from './anim.ts';
import { characterBounds, drawCharacter, heart } from './character.ts';
import { clipStart, locate, spans } from './film.ts';
import { sampleMouth } from './lipsync.ts';
import { drawProp } from './props.ts';
import { celAt, drawStroke, strokesBounds } from './strokes.ts';
import type { Camera, Content, Ctx, Layer, Project, Scene } from './types.ts';

/** What the renderer needs from its host (a browser tab, or Node for headless renders and tests). */
export interface Resources {
  createCanvas(width: number, height: number): { canvas: CanvasImageSource; ctx: Ctx };
  image(assetId: string): CanvasImageSource | null;
  /** The decoded video frame nearest to `seconds`. Seek with `videosAt` first when exactness matters. */
  video(assetId: string, seconds: number): CanvasImageSource | null;
}
export interface RenderOptions {
  /** Output pixels per project pixel. */
  scale?: number;
  /** Ghosts of the drawings before and after, for one drawing layer. */
  onion?: { layerId: string; before: number; after: number };
  /** Skip the paper colour (transparent PNG frames). */
  transparent?: boolean;
  captions?: boolean;
  /** Look at the scene without its camera. */
  ignoreCamera?: boolean;
  /** Strokes being drawn right now, not yet in the document. */
  live?: { layerId: string; draw: (ctx: Ctx) => void };
}
export type Matrix = [number, number, number, number, number, number];
export interface Box { x: number; y: number; width: number; height: number }

export const FONTS: Record<string, string> = {
  rounded: '"Nunito", "Quicksand", "Arial Rounded MT Bold", "Hiragino Maru Gothic ProN", "Trebuchet MS", sans-serif',
  sans: '"Inter", "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  comic: '"Comic Neue", "Comic Sans MS", "Chalkboard SE", cursive',
  mono: '"JetBrains Mono", Menlo, Consolas, monospace',
};

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}

/** Camera view of a plane. Farther planes move less, which is what gives a pan its depth. */
export function cameraMatrix(project: Pick<Project, 'width' | 'height'>, camera: Camera, frame: number, depth = 0): Matrix {
  const cx = project.width / 2, cy = project.height / 2, near = 1 - clamp(depth, -2, 1);
  const x = cx + (sample(camera.x, frame) - cx) * near, y = cy + (sample(camera.y, frame) - cy) * near;
  const zoom = Math.max(0.01, sample(camera.zoom, frame)) ** near, a = (-sample(camera.rotation, frame) * Math.PI) / 180;
  const cos = Math.cos(a) * zoom, sin = Math.sin(a) * zoom;
  return [cos, sin, -sin, cos, cx - (cos * x - sin * y), cy - (sin * x + cos * y)];
}
export function localMatrix(layer: Layer, frame: number): Matrix {
  const t = layer.transform, a = (sample(t.rotation, frame) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const sx = sample(t.scaleX, frame), sy = sample(t.scaleY, frame);
  return [cos * sx, sin * sx, -sin * sy, cos * sy, sample(t.x, frame), sample(t.y, frame)];
}
/** Layer space to project pixels. */
export function layerMatrix(project: Project, scene: Scene, layer: Layer, frame: number, ignoreCamera = false): Matrix {
  const local = localMatrix(layer, frame);
  return layer.pinned || ignoreCamera ? local : multiply(cameraMatrix(project, scene.camera, frame, layer.depth), local);
}
export const isShown = (layer: Layer, frame: number) =>
  layer.visible && frame >= layer.start && (layer.end === null || frame < layer.end);

/** Draw one film frame. The context must be a clean canvas of project size × scale. */
export function renderFilm(ctx: Ctx, project: Project, frame: number, res: Resources, options: RenderOptions = {}) {
  const at = locate(project, frame), scale = options.scale ?? 1;
  const w = Math.round(project.width * scale), h = Math.round(project.height * scale);
  if (!at) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.restore(); return; }
  if (!at.leaving) renderScene(ctx, project, at.index, at.local, res, options);
  else {
    const { type } = project.scenes[at.index].transition, k = at.leaving.progress;
    const paint = (index: number, local: number) => {
      const layer = res.createCanvas(w, h);
      renderScene(layer.ctx, project, index, local, res, options);
      return layer.canvas;
    };
    const from = paint(at.leaving.index, at.leaving.local), to = paint(at.index, at.local);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (type === 'fade') {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = Math.abs(k - 0.5) * 2;
      ctx.drawImage(k < 0.5 ? from : to, 0, 0);
    } else if (type === 'slide') {
      const e = 1 - (1 - k) ** 3;
      ctx.drawImage(from, -w * e, 0); ctx.drawImage(to, w * (1 - e), 0);
    } else {
      ctx.drawImage(from, 0, 0);
      if (type === 'crossfade') ctx.globalAlpha = k;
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
  const scene = project.scenes[index], scale = options.scale ?? 1;
  const w = Math.round(project.width * scale), h = Math.round(project.height * scale), base: Matrix = [scale, 0, 0, scale, 0, 0];
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (options.transparent) ctx.clearRect(0, 0, w, h); else { ctx.fillStyle = scene.background; ctx.fillRect(0, 0, w, h); }
  for (const layer of scene.layers) {
    if (!isShown(layer, frame)) continue;
    const alpha = clamp(sample(layer.transform.opacity, frame), 0, 1);
    if (alpha <= 0) continue;
    const m = multiply(base, layerMatrix(project, scene, layer, frame, options.ignoreCamera));
    const cel = layer.content.type === 'drawing' ? celAt(layer.content.cels, frame - layer.start) : null;
    // Anything that is made of overlapping parts fades, erases or blends as one picture on its own sheet.
    const sheet = alpha < 1 || layer.blend !== 'normal' || cel?.strokes.some((s) => s.tool === 'eraser') || options.live?.layerId === layer.id;
    if (options.onion?.layerId === layer.id) onion(ctx, layer, m, frame, options.onion);
    if (sheet) {
      const own = res.createCanvas(w, h);
      own.ctx.setTransform(...m);
      drawContent(own.ctx, project, index, layer, frame, res);
      options.live?.layerId === layer.id && options.live.draw(own.ctx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = layer.blend === 'normal' ? 'source-over' : layer.blend;
      ctx.drawImage(own.canvas, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.setTransform(...m);
      drawContent(ctx, project, index, layer, frame, res);
    }
  }
  ctx.restore();
}

function onion(ctx: Ctx, layer: Layer, m: Matrix, frame: number, { before, after }: NonNullable<RenderOptions['onion']>) {
  if (layer.content.type !== 'drawing') return;
  const cels = layer.content.cels, now = celAt(cels, frame - layer.start), i = now ? cels.indexOf(now) : -1;
  ctx.setTransform(...m);
  const ghost = (index: number, color: string, k: number) => {
    const cel = cels[index];
    if (!cel || index === i) return;
    ctx.globalAlpha = 0.32 / k;
    for (const s of cel.strokes) if (s.tool !== 'eraser') drawStroke(ctx, s, color);
  };
  for (let k = before; k >= 1; k--) ghost(i - k, '#e0457b', k);
  for (let k = after; k >= 1; k--) ghost(i + k, '#2a9d8f', k);
  ctx.globalAlpha = 1;
}

function drawContent(ctx: Ctx, project: Project, sceneIndex: number, layer: Layer, frame: number, res: Resources) {
  const c = layer.content, own = frame - layer.start, seconds = own / project.fps;
  switch (c.type) {
    case 'drawing': celAt(c.cels, own)?.strokes.forEach((s) => drawStroke(ctx, s)); break;
    case 'shape': drawShape(ctx, c); break;
    case 'text': drawText(ctx, c, seconds); break;
    case 'prop': drawProp(ctx, c.kind, c.width, c.height, c.colors, c.seed, frame / project.fps * c.speed); break;
    case 'image': {
      const image = res.image(c.assetId);
      image ? ctx.drawImage(image, -c.width / 2, -c.height / 2, c.width, c.height) : missing(ctx, c, 'Picture is not on this device');
      break;
    }
    case 'video': {
      const image = res.video(c.assetId, videoTime(project, c, seconds));
      image ? ctx.drawImage(image, -c.width / 2, -c.height / 2, c.width, c.height) : missing(ctx, c, 'Video is not ready');
      break;
    }
    case 'character': {
      const character = project.characters.find((x) => x.id === c.characterId);
      if (!character) break;
      drawCharacter(ctx, {
        look: character.look, facing: c.facing, frame, fps: project.fps, actions: c.actions, expressions: c.expressions,
        mouth: mouthAt(project, sceneIndex, character.id, frame), seed: hash(character.id) % 10,
      });
    }
  }
}
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

function videoTime(project: Project, c: Extract<Content, { type: 'video' }>, seconds: number) {
  const length = project.assets.find((a) => a.id === c.assetId)?.seconds ?? 0, t = seconds + c.offset;
  return !length ? t : c.loop ? t % length : Math.min(t, Math.max(0, length - 0.04));
}
/** Every video shown at a film frame with the moment it needs, so an exporter can seek before drawing. */
export function videosAt(project: Project, frame: number): { assetId: string; seconds: number }[] {
  const at = locate(project, frame);
  if (!at) return [];
  const out: { assetId: string; seconds: number }[] = [];
  for (const { index, local } of [at, ...(at.leaving ? [at.leaving] : [])])
    for (const layer of project.scenes[index].layers)
      if (layer.content.type === 'video' && isShown(layer, local))
        out.push({ assetId: layer.content.assetId, seconds: videoTime(project, layer.content, (local - layer.start) / project.fps) });
  return out;
}

export function mouthAt(project: Project, sceneIndex: number, characterId: string, local: number) {
  const scene = project.scenes[sceneIndex];
  let all: ReturnType<typeof spans> | null = null;
  for (const clip of project.audio) {
    if (clip.characterId !== characterId || clip.track !== 'dialogue' || !clip.mouth.length) continue;
    let from = clip.start;
    if (clip.sceneId !== scene.id) {
      if (clip.sceneId) continue;
      from -= (all ??= spans(project))[sceneIndex].start;
    }
    if (local >= from && local < from + clip.duration) return sampleMouth(clip.mouth, (local - from) / project.fps + clip.offset);
  }
  return null;
}

function missing(ctx: Ctx, c: { width: number; height: number }, text: string) {
  ctx.fillStyle = '#d8d4e2'; ctx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height);
  ctx.fillStyle = '#4b4560'; ctx.font = `600 ${Math.max(12, Math.min(c.width / 14, 28))}px ${FONTS.sans}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 0);
}

function drawShape(ctx: Ctx, c: Extract<Content, { type: 'shape' }>) {
  const w = c.width, h = c.height;
  ctx.beginPath();
  if (c.kind === 'rect') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(c.radius, w / 2, h / 2));
  else if (c.kind === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU);
  else if (c.kind === 'line') { ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); }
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
  else if (c.fill && c.kind !== 'line') { ctx.fillStyle = c.fill; ctx.fill(); }
  if (c.strokeWidth > 0 || c.kind === 'line') { ctx.strokeStyle = c.stroke || c.fill; ctx.lineWidth = c.strokeWidth || 6; ctx.stroke(); }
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

function drawText(ctx: Ctx, c: Extract<Content, { type: 'text' }>, seconds: number) {
  ctx.font = `${c.weight} ${c.size}px ${FONTS[c.font] ?? FONTS.sans}`;
  ctx.textAlign = c.align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const rows = wrapText(ctx, c.text, c.width), step = c.size * 1.2;
  let left = c.effect === 'typewriter' ? Math.floor(seconds * 18) : Infinity;
  if (c.effect === 'pop') { const k = clamp(seconds / 0.35, 0, 1), s = Math.max(0.001, 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2); ctx.scale(s, s); }
  const x = c.align === 'left' ? -c.width / 2 : c.align === 'right' ? c.width / 2 : 0;
  rows.forEach((row, i) => {
    let y = (i - (rows.length - 1) / 2) * step;
    const shown = [...row].slice(0, left).join(''); left -= [...row].length;
    ctx.save();
    if (c.effect === 'rise') { const k = clamp((seconds - i * 0.12) / 0.5, 0, 1), e = 1 - (1 - k) ** 3; ctx.globalAlpha *= e; y += (1 - e) * c.size * 0.6; }
    if (c.outline) { ctx.strokeStyle = c.outline; ctx.lineWidth = Math.max(2, c.size * 0.14); ctx.strokeText(shown, x, y); }
    ctx.fillStyle = c.color; ctx.fillText(shown, x, y);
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
export function caption(ctx: Ctx, project: Project, frame: number, scale: number) {
  const text = lineAt(project, frame);
  if (!text) return;
  const size = project.height * 0.045;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.font = `600 ${size}px ${FONTS.sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  const rows = wrapText(ctx, text, project.width * 0.8);
  rows.forEach((row, i) => {
    const y = project.height * 0.94 - (rows.length - 1 - i) * size * 1.25;
    ctx.strokeStyle = 'rgba(0,0,0,.82)'; ctx.lineWidth = size * 0.22; ctx.strokeText(row, project.width / 2, y);
    ctx.fillStyle = '#fff'; ctx.fillText(row, project.width / 2, y);
  });
  ctx.restore();
}

/** The layer's own box around its anchor, for selecting and framing. */
export function contentBox(project: Project, layer: Layer, frame: number): Box | null {
  const c = layer.content;
  switch (c.type) {
    case 'drawing': { const cel = celAt(c.cels, frame - layer.start); return cel && strokesBounds(cel.strokes); }
    case 'text': {
      const rows = c.text.split('\n'), w = c.width || Math.max(...rows.map((r) => r.length)) * c.size * 0.56;
      const h = rows.length * c.size * 1.2;
      return { x: c.width || c.align === 'center' ? -w / 2 : c.align === 'left' ? 0 : -w, y: -h / 2, width: w, height: h };
    }
    case 'character': { const who = project.characters.find((x) => x.id === c.characterId); return who ? characterBounds(who.look) : null; }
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
  for (let i = scene.layers.length - 1; i >= 0; i--) {
    const layer = scene.layers[i];
    if (layer.locked || !isShown(layer, frame)) continue;
    const b = contentBox(project, layer, frame);
    if (!b) continue;
    const [lx, ly] = apply(invert(layerMatrix(project, scene, layer, frame, ignoreCamera)), x, y);
    if (lx >= b.x && lx <= b.x + b.width && ly >= b.y && ly <= b.y + b.height) return layer;
  }
  return null;
}

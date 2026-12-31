import type { FaceModel } from './face-net.ts';
import { backdrop, type Pixels } from '../engine/cutout.ts';
import { uid } from '../engine/defaults.ts';
import type { Rig } from '../engine/rig/bones.ts';
import { findFace, settle } from '../engine/rig/face.ts';
import { findRig } from '../engine/rig/find.ts';
import type { Motion } from '../engine/rig/move.ts';
import { pieces } from '../engine/rig/mask.ts';
import type { Joints } from '../engine/space/mocap.ts';
import { copyInDepth, DepthFollower, type DepthModel } from './depth.ts';
import type { PoseModel } from './model.ts';
import { copyMotion, poseMotion } from './record.ts';

/** What the studio lends for finding joints: its pictures as dots, the pose model, and the pictures of a video one after another. */
export interface Rigging { pixels(assetId: string): Promise<Pixels>; model(): Promise<PoseModel>; /** The model that also sees how far away every joint is. */ depth?(): Promise<DepthModel>; /** The model that reads a face. */ face?(): Promise<FaceModel>; pictures(assetId: string, from: number, to: number | undefined, fps: number): AsyncIterable<Pixels> }

/** Is most of the edge of a picture filled? Then its backdrop has to go before the figure can be cut into limbs. */
export function hasBackdrop({ data, width, height }: Pixels): boolean { let solid = 0, n = 0; for (let x = 0; x < width; x += 2) for (const y of [0, height - 1]) { n++; if (data[(y * width + x) * 4 + 3] > 200) solid++; } for (let y = 0; y < height; y += 2) for (const x of [0, width - 1]) { n++; if (data[(y * width + x) * 4 + 3] > 200) solid++; } return solid > n * 0.6; }
/** Is the backdrop one plain colour, so that it can be taken away? */
export function isPlain(p: Pixels): boolean { const [r, g, b] = backdrop(p); let near = 0, n = 0; const see = (x: number, y: number) => { const i = (y * p.width + x) * 4; n++; if (Math.hypot(p.data[i] - r, p.data[i + 1] - g, p.data[i + 2] - b) < 60) near++; }; for (let x = 0; x < p.width; x += 3) { see(x, 0); see(x, p.height - 1); } for (let y = 0; y < p.height; y += 3) { see(0, y); see(p.width - 1, y); } return near > n * 0.72; }

/** The figures that stand apart from each other in a cut-out picture, from left to right, as the numbers of their dots. Crumbs go with the nearest one. */
export function figures({ data, width: w, height: h }: Pixels, least = 0.2): number[][] {
  const inside = new Uint8Array(w * h); for (let i = 0; i < inside.length; i++) inside[i] = data[i * 4 + 3] > 40 ? 1 : 0;
  const all = pieces(inside, w, h).sort((a, b) => b.length - a.length), large = all.filter((q) => q.length > all[0].length * least).map((dots) => { let l = w, r = 0, t = h, b = 0; for (const i of dots) { const x = i % w, y = (i / w) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } return { dots: [...dots], l, r, t, b }; });
  for (const crumb of all.slice(large.length)) { const x = crumb[0] % w, y = (crumb[0] / w) | 0, away = (f: (typeof large)[number]) => Math.hypot(Math.max(f.l - x, 0, x - f.r), Math.max(f.t - y, 0, y - f.b)); const near = large.reduce((a, b) => (away(b) < away(a) ? b : a)); if (away(near) < h * 0.08) for (const i of crumb) near.dots.push(i); }
  return large.sort((a, b) => a.l + a.r - b.l - b.r).map((f) => f.dots);
}
/** The figure that most likely stands whole, and is no close-up of a face: large, and much taller than wide. */
export function wholeOne(all: number[][], width: number): number {
  const worth = all.map((dots) => { let l = 1e9, r = 0, t = 1e9, b = 0; for (const i of dots) { const x = i % width, y = (i / width) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } return Math.sqrt(dots.length) * Math.min(3, (b + 1 - t) / (r + 1 - l)) ** 1.5; }); return worth.indexOf(Math.max(...worth));
}
/** Clears everything but one figure, and says where it is, with a little room around it. */
export function onlyFigure(p: Pixels, dots: number[]): { x: number; y: number; width: number; height: number } {
  const { data, width: w, height: h } = p, keep = new Uint8Array(w * h); let l = w, r = 0, t = h, b = 0; for (const i of dots) { keep[i] = 1; const x = i % w, y = (i / w) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  for (let i = 0; i < keep.length; i++) if (!keep[i]) { const x = i % w, rim = (x > 0 && keep[i - 1]) || (x < w - 1 && keep[i + 1]) || (i >= w && keep[i - w]) || (i < w * (h - 1) && keep[i + w]); if (!rim) data[i * 4 + 3] = 0; }
  const x = Math.max(0, l - 4), y = Math.max(0, t - 4); return { x, y, width: Math.min(w, r + 5) - x, height: Math.min(h, b + 5) - y };
}

/** Looks for the face in a drawing whose joints are known. Where none is found, that is remembered as null. */
export function withFace(rig: Rig, p: Pixels): Rig { const seen = findFace(p); if (!seen) return { ...rig, face: null }; const all: Rig = { ...rig, still: [...rig.still], face: seen.face, eyes: seen.eyes, mouth: seen.mouth }; settle(all); return all; }
/** Finds the skeleton of the figure in a cut-out drawing. The face is looked for by itself, since the pose model knows only people. */
export async function rigOf(r: Rigging, assetId: string, thing = false): Promise<Rig> { const p = await r.pixels(assetId); return withFace({ ...findRig(p, thing ? null : await (await r.model()).figure(p)), eyes: [] }, p); }

/** Copies a movement from a video, or a pose from a picture. */
export async function motionFrom(r: Rigging, asset: { id: string; name: string; kind: string; seconds?: number }, o: { name?: string; from?: number; to?: number; loop?: boolean; signal?: AbortSignal; progress?: (share: number) => void }): Promise<Motion> {
  const about = { id: uid('mot'), name: o.name || asset.name, loop: o.loop, signal: o.signal }, model = await r.model(); if (asset.kind === 'image') return poseMotion(await model.figure(await r.pixels(asset.id)), about);
  const fps = 12, from = o.from ?? 0, to = Math.min(o.to ?? asset.seconds ?? from + 30, from + 30), all = Math.max(1, (to - from) * fps); return copyMotion(model, r.pictures(asset.id, from, to, fps), fps, { ...about, progress: (n) => o.progress?.(Math.min(1, n / all)) });
}

/** Copies what a person in a video does, with how near and far every joint is, for the fighters who stand in a room. */
export async function motionInDepth(r: Rigging, asset: { id: string; seconds?: number }, o: { from?: number; to?: number; signal?: AbortSignal } = {}): Promise<{ joints: Joints[]; fps: number }> {
  if (!r.depth) throw new Error('Depth cannot be read from videos here.'); const fps = 24, from = o.from ?? 0, to = Math.min(o.to ?? asset.seconds ?? from + 30, from + 30), eye = new DepthFollower(await r.depth(), await r.model()); return { joints: await copyInDepth(eye, r.pictures(asset.id, from, to, fps), fps, { signal: o.signal }), fps };
}

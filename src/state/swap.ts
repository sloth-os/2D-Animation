import type { Draft } from 'immer';
import type { Point, Rig } from '../engine/rig/bones.ts';
import type { Piece, View } from '../engine/rig/set.ts';
import { drawnParts, type Drawn, type DrawnPart } from '../engine/drawn.ts';
import type { Asset, Project } from '../engine/types.ts';

/** Does anything in the film show or play this material? */
export const isUsed = (p: Project, id: string) => JSON.stringify([p.scenes, p.audio, p.characters, p.sets, p.things]).includes(`"${id}"`);

/** The same skeleton in a drawing of another size. */
function scaleRig(r: Rig, w: number, h: number) {
  const kx = w / r.size[0], ky = h / r.size[1], to = (p: Point): Point => [p[0] * kx, p[1] * ky]; r.size = [w, h]; for (const j in r.joints) r.joints[j as keyof Rig['joints']] = to(r.joints[j as keyof Rig['joints']]);
  r.tails = r.tails.map((t) => ({ ...t, base: to(t.base), tip: to(t.tip) })); r.eyes = r.eyes.map((e) => ({ at: to(e.at), size: e.size * ky })); if (r.mouth) r.mouth = { at: to(r.mouth.at), size: r.mouth.size * kx };
  if (r.face) r.face = { at: to(r.face.at), size: to(r.face.size), nose: to(r.face.nose) }; if (r.dabs) r.dabs = r.dabs.map((d) => ({ ...d, points: d.points.map(to), size: d.size * ky }));
}
/** Put a new version of some material wherever the old one was, in one step. What it is placed as keeps its width; a new shape changes the height. */
export function swapAsset(d: Draft<Project>, old: Asset, fresh: Asset) {
  if (old.details && !fresh.details) fresh = { ...fresh, details: old.details }; const at = d.assets.findIndex((a) => a.id === old.id); if (at < 0) d.assets.push(fresh); else d.assets[at] = fresh;
  const shape = old.width && old.height && fresh.width && fresh.height ? (fresh.height / fresh.width) / (old.height / old.width) : 1;
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(walk); return; }
    const o = v as Record<string, unknown>;
    if (o.from === old.id) o.from = fresh.id; if (o.model === old.id) o.model = fresh.id;
    if (o.assetId === old.id) { if (o.type === 'puppet' && fresh.width && fresh.height) scaleRig(o.rig as Rig, fresh.width, fresh.height); o.assetId = fresh.id; if (Math.abs(shape - 1) > 0.01 && typeof o.height === 'number' && typeof o.width === 'number') o.height = Math.round(o.height * shape); }
    for (const k in o) walk(o[k]);
  };
  walk(d.scenes); walk(d.things);
  for (const q of (d.sets ?? []).flatMap((s): (View | Piece)[] => [...(s.views as View[]), ...(s.pieces as Piece[])])) if (q.assetId === old.id) {
    q.assetId = fresh.id; if (!fresh.width || !fresh.height) continue; const k = fresh.width / q.rig.size[0], to = (p: Point): Point => [p[0] * k, p[1] * k]; if (Math.abs(k - 1) < 1e-6) continue; scaleRig(q.rig, fresh.width, fresh.height); q.scale /= k;
    if ('ground' in q) { q.ground = to(q.ground); if (q.neck) q.neck.at = to(q.neck.at); for (const w of Object.values(q.wrists ?? {})) { w.at = to(w.at); w.wide *= k; } for (const l of Object.values(q.limbs ?? {})) l.to = to(l.to); } else { q.at = to(q.at); q.size = [fresh.width, fresh.height]; }
  }
  for (const c of d.characters ?? []) if (c.drawn) for (const q of drawnParts(c.drawn as Drawn) as Draft<DrawnPart>[]) if (q.assetId === old.id) { q.assetId = fresh.id; if (fresh.width && fresh.height) { const k = [fresh.width / q.size[0], fresh.height / q.size[1]]; q.size = [fresh.width, fresh.height]; q.at = [q.at[0] * k[0], q.at[1] * k[1]]; q.scale = [q.scale[0] / k[0], q.scale[1] / k[1]]; } }
  for (const c of d.audio) if (c.source.type === 'asset' && c.source.assetId === old.id) {
    c.source.assetId = fresh.id;
    // A sound that was heard to its end still is.
    if (!c.loop && old.seconds && fresh.seconds && Math.abs(c.duration / d.fps + c.offset - old.seconds) < 2 / d.fps) c.duration = Math.max(1, Math.round((fresh.seconds - c.offset) * d.fps));
  }
}

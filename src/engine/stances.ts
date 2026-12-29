import type { Draft } from 'immer';
import { lerp, sample, setKey } from './anim.ts';
import { spineAt } from './bend.ts';
import { named } from './cels.ts';
import { uid } from './defaults.ts';
import { followers } from './render.ts';
import { celAt, sourceOf } from './strokes.ts';
import type { Cel, Ease, Layer, Scene, RigPose, RigPart } from './types.ts';

/**
 * Poses of a rig, kept for the whole film. A pose knows its parts by the names of their layers, so it fits every figure that is built
 * and named alike. It can be taken on whole or in part, and in a mirror. Where the figure stands is not part of it.
 */
const PROPS = ['x', 'y', 'rotation', 'scaleX', 'scaleY'] as const, tidy = (v: number, by = 1000) => Math.round(v * by) / by, key = (s: string) => s.trim().toLowerCase();
export function stanceOf(scene: Scene, root: Layer, frame: number, name: string): RigPose {
  const all = [root, ...followers(scene, root.id)]; return { id: uid('stc'), name: name.trim().slice(0, 60) || 'Pose', parts: all.map((l): RigPart => { const at = Object.fromEntries(PROPS.map((k) => [k, tidy(sample(l.transform[k], frame))])) as Pick<RigPart, (typeof PROPS)[number]>, c = l.content, cel = c.type === 'drawing' ? celAt(c.cels, frame - l.start) : null; return { layer: l.name, ...(l === root && { root: true as const }), ...at, ...(c.type === 'drawing' && c.bend && { bend: spineAt(c.bend, frame).map((v) => tidy(v, 10)) }), ...(c.type === 'drawing' && cel && { drawing: named(c.cels).get(sourceOf(c.cels, cel).id) }) }; }) };
}
const SIDES: [RegExp, string, RegExp, string][] = [[/\bleft\b/gi, 'left', /\bright\b/gi, 'right'], [/\bfront\b/gi, 'front', /\bback\b/gi, 'back'], [/(^|[ _.-])l($|[ _.-])/gi, 'l', /(^|[ _.-])r($|[ _.-])/gi, 'r']];
/** The name of the same part on the other side. */
export function otherSide(name: string): string { for (const [a, an, b, bn] of SIDES) { if (a.test(name)) { a.lastIndex = 0; return name.replace(a, (m) => m.toLowerCase().replace(an, bn)); } if (b.test(name)) { b.lastIndex = 0; return name.replace(b, (m) => m.toLowerCase().replace(bn, an)); } a.lastIndex = 0; b.lastIndex = 0; } return name; }
/** Takes on a pose at a frame, by a part of the way from the pose the figure has. Every part gets its key, so that poses follow each other cleanly. */
export function strike(scene: Scene, draft: Draft<Scene>, root: Layer, stance: RigPose, frame: number, o: { amount?: number; mirror?: boolean; ease?: Ease } = {}): { set: number; missing: string[] } {
  const all = [root, ...followers(scene, root.id)], amount = o.amount ?? 1, missing: string[] = []; let set = 0;
  for (const part of stance.parts) {
    const want = key(o.mirror ? otherSide(part.layer) : part.layer), l = part.root ? root : all.find((q) => q !== root && key(q.name) === want); if (!l) { missing.push(part.layer); continue; } const d = draft.layers.find((q) => q.id === l.id)!; set++;
    for (const k of PROPS) { if (part.root && (k === 'x' || k === 'y')) continue; const now = sample(l.transform[k], frame); let to = o.mirror && (k === 'x' || k === 'rotation') ? -part[k] : part[k]; if (part.root && k === 'scaleX') to = Math.abs(to) * Math.sign(now || 1); if (k === 'rotation') to = now + ((((to - now) % 360) + 540) % 360) - 180; setKey(d.transform[k], frame, tidy(lerp(now, to, amount)), o.ease ?? 'inOut'); }
    if (l.content.type !== 'drawing' || d.content.type !== 'drawing') continue; const c = l.content, b = c.bend;
    if (b && part.bend?.length === b.rest.length) { const now = spineAt(b, frame), to = now.map((v, i) => tidy(lerp(v, o.mirror && i % 2 === 0 ? -part.bend![i] : part.bend![i], amount), 10)), keys = d.content.bend!.keys.filter((q) => q.frame !== frame); keys.push({ frame, ease: o.ease ?? 'inOut', to }); d.content.bend!.keys = keys.sort((x, y) => x.frame - y.frame); }
    // Another drawing of the part, such as another hand, is shown from here on once the pose is more than half taken.
    if (part.drawing && amount >= 0.5) { const names = named(c.cels), own = c.cels.find((q) => !q.like && names.get(q.id) === part.drawing), at = Math.max(0, frame - l.start), now = celAt(c.cels, at); if (own && now && sourceOf(c.cels, now).id !== own.id && !c.cels.some((q) => q.frame === at && !q.like)) d.content.cels = [...c.cels.filter((q) => q.frame !== at), { id: uid('cel'), frame: at, strokes: [], like: own.id }].sort((x, y) => x.frame - y.frame) as Draft<Cel[]>; }
  }
  return { set, missing };
}

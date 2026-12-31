import type { Draft } from 'immer';
import { newProject, newScene, uid } from './defaults.ts';
import { followers } from './render.ts';
import type { Anim, Layer, Project, Scene } from './types.ts';

/**
 * Pieces: a layer with all that hangs on it, or a whole scene, taken out of one film to be used in another. A piece is a small film of its
 * own, with the material, the cast, the colours and the poses it needs, so it is kept, packed and opened like any film.
 */
const LISTS = ['assets', 'characters', 'sets', 'motions', 'things', 'pots', 'stances'] as const;
type Named = { id: string; name?: string };

/** Moves all that a layer does by a number of frames. */
export function delay(l: Draft<Layer>, by: number) {
  const keys = (a?: { keys: { frame: number }[] }) => { for (const k of a?.keys ?? []) k.frame += by; }; l.start += by; if (l.end !== null) l.end += by; Object.values(l.transform).forEach(keys); keys(l.held); for (const e of l.effects ?? []) { keys(e.amount); keys(e.size); } const c = l.content;
  if (c.type === 'drawing') keys(c.bend); else if (c.type === 'character') for (const q of [...c.actions, ...c.expressions, ...(c.looks ?? [])]) q.frame += by; else if (c.type === 'puppet') for (const q of [...c.acts, ...c.poses, ...(c.looks ?? []), ...(c.turns ?? []), ...(c.wears ?? [])]) q.frame += by; else if (c.type === 'prop') for (const q of c.light ?? []) q.frame += by;
}
/** What of a film is spoken of in these layers, and in what they speak of. */
function needed(p: Project, scenes: Scene[], extra = ''): Partial<Project> {
  const found = new Map<string, Named>(); let text = JSON.stringify(scenes) + extra; const names = new Set(scenes.flatMap((s) => s.layers.map((l) => l.name.trim().toLowerCase())));
  for (let more = true; more;) { more = false; for (const list of LISTS) for (const x of (p[list] ?? []) as Named[]) { if (found.has(x.id)) continue; const poses = list === 'stances' && (x as unknown as { parts: { layer: string }[] }).parts.filter((q) => names.has(q.layer.trim().toLowerCase())).length > 1, thing = list === 'things'; if (!(thing ? scenes.some((s) => s.layers.some((l) => l.content.type === 'prop' && l.content.kind === (x as unknown as { kind: string }).kind)) : poses || text.includes(x.id))) continue; found.set(x.id, x); text += JSON.stringify(x); more = true; } }
  return Object.fromEntries(LISTS.map((k) => [k, ((p[k] ?? []) as Named[]).filter((x) => found.has(x.id))]).filter(([k, v]) => (v as unknown[]).length || k === 'assets' || k === 'characters'));
}
/** A layer and everything that hangs on it or cuts it, as a film of one scene. */
export function pieceOf(p: Project, scene: Scene, ids: string[], name: string): Project {
  const take = new Set<string>(); const add = (id: string) => { const l = scene.layers.find((x) => x.id === id); if (!l || take.has(id)) return; take.add(id); for (const k of followers(scene, id)) add(k.id); if (l.mask) add(l.mask.by); }; ids.forEach(add);
  const layers = scene.layers.filter((l) => take.has(l.id)).map((l) => { const c = structuredClone(l) as Layer; if (c.parent && !take.has(c.parent)) delete c.parent; if (c.held) { c.held.keys = c.held.keys.map((k) => (k.by && !take.has(k.by) ? { ...k, by: null } : k)); if (!c.held.keys.some((k) => k.by)) delete c.held; } return c; });
  // Something that hung on a layer that stays behind stands where it was seen, as far as its own place tells.
  const first = Math.min(...layers.map((l) => l.start)), s = newScene(p, { name, duration: Math.max(1, Math.max(...layers.map((l) => l.end ?? scene.duration)) - first), background: scene.background, layers }); for (const l of layers) delay(l, -first); if (scene.light) s.light = scene.light;
  return newProject({ name, width: p.width, height: p.height, fps: p.fps, ...(p.theme && { theme: p.theme }), scenes: [s], ...needed(p, [s]) });
}
/** Whole scenes with their sounds, as a film. */
export function scenesOf(p: Project, ids: string[]): Project { const scenes = p.scenes.filter((s) => ids.includes(s.id)), audio = p.audio.filter((c) => c.sceneId && ids.includes(c.sceneId)); return newProject({ name: p.name, width: p.width, height: p.height, fps: p.fps, ...(p.theme && { theme: p.theme }), scenes, audio, ...needed(p, scenes, JSON.stringify(audio)) }); }

/** Puts what a piece needs into the film, unless it is there. Pots with the same name and colour are one. Gives the new names of what has another id here. */
function settle(d: Draft<Project>, piece: Project): Map<string, string> {
  const other = new Map<string, string>(); for (const pot of piece.pots ?? []) { const same = d.pots?.find((q) => q.id === pot.id || (q.name.trim().toLowerCase() === pot.name.trim().toLowerCase() && q.color.toLowerCase() === pot.color.toLowerCase())); if (same && same.id !== pot.id) other.set(pot.id, same.id); }
  for (const list of LISTS) for (const x of (piece[list] ?? []) as Named[]) { if (other.has(x.id)) continue; const here = ((d as Project)[list] ?? []) as Named[], same = here.find((q) => q.id === x.id || (list === 'things' && (q as unknown as { kind?: string }).kind === (x as unknown as { kind?: string }).kind) || (list === 'stances' && q.name === x.name)); if (same) continue; ((d as unknown as Record<string, unknown[]>)[list] ??= []).push(structuredClone(x)); } return other;
}
const renamed = <T>(v: T, other: Map<string, string>): T => { if (!other.size) return structuredClone(v); let text = JSON.stringify(v); for (const [a, b] of other) text = text.replaceAll(a, b); return JSON.parse(text) as T; };
const fresh = (layers: Layer[], other: Map<string, string>) => { for (const l of layers) other.set(l.id, uid('lay')); };
const each = (a: Anim, fn: (v: number) => number, k = 1) => { a.value = fn(a.value); for (const q of a.keys) { q.value = fn(q.value); if (q.in !== undefined) q.in *= k; if (q.out !== undefined) q.out *= k; } };
/** A film of another size shows a piece at the same place and in the same part of its picture. What hangs on something is as large as that makes it. */
function fit(top: Layer[], from: { width: number; height: number }, to: { width: number; height: number }) { const k = to.height / from.height; if (k === 1 && to.width === from.width) return; for (const { transform: t } of top) { each(t.x, (v) => (v - from.width / 2) * k + to.width / 2, k); each(t.y, (v) => v * k, k); each(t.scaleX, (v) => v * k); each(t.scaleY, (v) => v * k); } }
/** Lays a piece into a scene, from a frame on. It has to have the film's frame rate already. Gives the layers that hang on nothing in it. */
export function putPiece(d: Draft<Project>, piece: Project, sceneId: string, frame: number): string[] {
  const s = d.scenes.find((x) => x.id === sceneId)!, from = piece.scenes[0], other = settle(d, piece); fresh(from.layers, other); const layers = renamed(from.layers, other) as Layer[], top = layers.filter((l) => !l.parent);
  for (const l of layers) { delay(l, frame); if (l.end !== null && l.end >= frame + from.duration && frame + from.duration >= s.duration) l.end = null; }
  fit(top, piece, d);
  s.layers.push(...(layers as Draft<Layer>[])); return top.map((l) => l.id);
}
/** Adds the scenes of a piece after a scene. */
export function putScenes(d: Draft<Project>, piece: Project, after: number): string[] {
  const other = settle(d, piece); for (const s of piece.scenes) { other.set(s.id, uid('scn')); fresh(s.layers, other); } for (const c of piece.audio) other.set(c.id, uid('aud')); const scenes = renamed(piece.scenes, other) as Scene[], k = d.height / piece.height; for (const s of scenes) { fit(s.layers.filter((l) => !l.parent), piece, d); if (k !== 1 || d.width !== piece.width) { each(s.camera.x, (v) => (v - piece.width / 2) * k + d.width / 2, k); each(s.camera.y, (v) => v * k, k); } } d.scenes.splice(after + 1, 0, ...(scenes as Draft<Scene>[])); d.audio.push(...(renamed(piece.audio, other) as Draft<Project['audio']>)); return scenes.map((s) => s.id);
}

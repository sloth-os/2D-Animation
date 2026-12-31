import type { Draft } from 'immer';
import type { CastSet } from '../rig/set.ts';
import type { Layer, Project, Scene } from '../types.ts';
import type { HeadLook } from './head.ts';
import { fit, PLAIN, type FaceKey, type Look } from './look.ts';

/** Figures in a scene with cameras count their time in twenty-fourths of a second, whatever the film does. */
export const FACE_FPS = 24;
/** One face in a scene, whatever kind of figure it is on. */
export interface FaceSpot { kind: 'character' | 'puppet' | 'figure'; layer: Layer; /** The figure in an action layer. */ who?: string; name: string; /** The character whose lines it speaks. */ speaks?: string; looks?: readonly FaceKey[]; head?: HeadLook; set?: CastSet; /** The frame of the scene at which its keys count from: people of the cast keep the time of the scene, all others that of their layer. */ zero: number; /** It has only the simple round face. */ plain: boolean }
/** Every face in a scene. */
export function facesIn(p: Project, s: Scene): FaceSpot[] {
  return s.layers.flatMap((layer): FaceSpot[] => {
    const c = layer.content; if (c.type === 'character') { const who = p.characters.find((x) => x.id === c.characterId); return who ? [{ kind: 'character', layer, zero: 0, name: who.name, speaks: who.id, looks: c.looks, head: who.look.face, plain: !who.look.face || !!who.drawn }] : []; }
    if (c.type === 'puppet') { const set = c.set ? p.sets?.find((q) => q.id === c.set) : undefined; return [{ kind: 'puppet', layer, zero: layer.start, name: layer.name, speaks: c.characterId, looks: c.looks, set, plain: false }]; }
    if (c.type === 'space') return c.fighters.map((f): FaceSpot => ({ kind: 'figure', layer, zero: layer.start, who: f.id, name: f.name, speaks: f.characterId, looks: f.looks, head: f.head, plain: !f.head })); return [];
  });
}
/** Changes the keys of a face in a film that is being changed. */
export function faceOn(d: Draft<Project>, scene: string, f: Pick<FaceSpot, 'layer' | 'who'>, change: (had: FaceKey[]) => FaceKey[]) {
  const l = d.scenes.find((x) => x.id === scene)?.layers.find((x) => x.id === f.layer.id); if (!l) return; const c = l.content, own = c.type === 'space' ? c.fighters.find((x) => x.id === f.who) : c.type === 'puppet' || c.type === 'character' ? c : null; if (!own) return; const list = change([...((own.looks ?? []) as FaceKey[])]); if (list.length) own.looks = list as Draft<FaceKey[]>; else delete own.looks;
}
/** Sets part of a look so that it has arrived at a frame. The way there takes about a third of a second, and never begins before the last one has ended. */
export function arrive(keys: FaceKey[], own: number, fps: number, change: Partial<Look>, more: Partial<FaceKey> = {}) {
  const i = keys.findIndex((k) => k.frame + k.over === own); if (i >= 0) { keys[i] = { ...keys[i], ...more, look: fit({ ...keys[i].look, ...change }) }; return; }
  const before = keys.filter((k) => k.frame < own).at(-1), start = Math.max(0, before ? before.frame + Math.min(before.over, own - before.frame - 1) : 0), over = Math.max(0, Math.min(Math.round(fps * 0.3), own - start)), key: FaceKey = { frame: own - over, over, ease: 'inOut', flow: 0.5, ...(before?.hands && { hands: before.hands }), ...more, look: fit({ ...(before?.look ?? PLAIN), ...change }) }, at = keys.findIndex((k) => k.frame > key.frame); if (at < 0) keys.push(key); else keys.splice(at, 0, key);
}
/** Lays keys over others: what stood in their time makes room. */
export function laidOver(had: readonly FaceKey[], keys: readonly FaceKey[]): FaceKey[] { if (!keys.length) return [...had]; const from = keys[0].frame, to = keys[keys.length - 1].frame; return [...had.filter((k) => k.frame < from), ...keys, ...had.filter((k) => k.frame > to)]; }
/** How far one figure of an action layer turns head and eyes to look at another: the body does its share, the eyes go a little further. */
export function bearing(f: FaceSpot, g: FaceSpot, frame: number): { x: number; turn: number; y: number } | null {
  const c = f.layer.content; if (c.type !== 'space') return null; const a = c.fighters.find((q) => q.id === f.who), b = c.fighters.find((q) => q.id === g.who); if (!a || !b) return null; const facing = [...c.beats].reverse().find((q) => q.who === a.id && q.faces !== undefined && q.frame <= frame)?.faces ?? a.facing, to = (Math.atan2(b.at[0] - a.at[0], b.at[1] - a.at[1]) * 180) / Math.PI, off = ((((to - facing) % 360) + 540) % 360) - 180, high = b.build.height * (1 - 0.55 / b.build.heads) - a.build.height * (1 - 0.55 / a.build.heads), far = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) || 1;
  const turn = Math.max(-62, Math.min(62, off * 0.72)), rest = off - turn; return { turn: Math.round(turn), x: Math.max(-0.8, Math.min(0.8, rest / 45)), y: Math.max(-0.6, Math.min(0.6, -high / far)) };
}

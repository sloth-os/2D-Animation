import type { Draft } from 'immer';
import type { CastSet } from '../rig/set.ts';
import type { Layer, Project, Scene } from '../types.ts';
import type { HeadLook } from './head.ts';
import type { FaceKey } from './look.ts';

/** Figures in a scene with cameras count their time in twenty-fourths of a second, whatever the film does. */
export const FACE_FPS = 24;
/** One face in a scene, whatever kind of figure it is on. */
export interface FaceSpot { kind: 'character' | 'puppet' | 'figure'; layer: Layer; /** The figure in an action layer. */ who?: string; name: string; /** The character whose lines it speaks. */ speaks?: string; looks?: readonly FaceKey[]; head?: HeadLook; set?: CastSet; /** It has only the simple round face. */ plain: boolean }
/** Every face in a scene. */
export function facesIn(p: Project, s: Scene): FaceSpot[] {
  return s.layers.flatMap((layer): FaceSpot[] => {
    const c = layer.content; if (c.type === 'character') { const who = p.characters.find((x) => x.id === c.characterId); return who ? [{ kind: 'character', layer, name: who.name, speaks: who.id, looks: c.looks, head: who.look.face, plain: !who.look.face || !!who.drawn }] : []; }
    if (c.type === 'puppet') { const set = c.set ? p.sets?.find((q) => q.id === c.set) : undefined; return [{ kind: 'puppet', layer, name: layer.name, speaks: c.characterId, looks: c.looks, set, plain: false }]; }
    if (c.type === 'space') return c.fighters.map((f): FaceSpot => ({ kind: 'figure', layer, who: f.id, name: f.name, speaks: f.characterId, looks: f.looks, head: f.head, plain: !f.head })); return [];
  });
}
/** Changes the keys of a face in a film that is being changed. */
export function faceOn(d: Draft<Project>, scene: string, f: Pick<FaceSpot, 'layer' | 'who'>, change: (had: FaceKey[]) => FaceKey[]) {
  const l = d.scenes.find((x) => x.id === scene)?.layers.find((x) => x.id === f.layer.id); if (!l) return; const c = l.content, own = c.type === 'space' ? c.fighters.find((x) => x.id === f.who) : c.type === 'puppet' || c.type === 'character' ? c : null; if (!own) return; const list = change([...((own.looks ?? []) as FaceKey[])]); if (list.length) own.looks = list as Draft<FaceKey[]>; else delete own.looks;
}

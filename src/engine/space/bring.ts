import type { Rail } from './camera.ts';
import { camerasIn } from './rails.ts';
import { uid } from '../defaults.ts';
import { figureFrom, isFigure, openFigure, packFigure, type Dots, type Figure } from './figure.ts';
import { movesOf, openGltf, vrmOf } from './gltf.ts';
import { jointsOf, takeOf, type Take } from './mocap.ts';
import { placeFrom } from './place.ts';

/** What a file with a character in it brings: the character, ready to be kept, and the movements that came with it. */
export interface Brought { figure: Uint8Array | null; /** It is a place and not somebody. */ place?: boolean; terms: string[]; takes: Take[]; /** Cameras that came with it. */ cameras: Rail[]; /** Movements that no body could be found in. */ left: number }
export type Look = (bytes: Uint8Array, mime: string) => Promise<Dots>;
export async function bringFigure(bytes: Uint8Array, name: string, look: Look): Promise<Brought> {
  const g = openGltf(bytes), takes: Take[] = []; let left = 0; for (const m of movesOf(g).slice(0, 40)) { if (m.seconds < 0.25 || m.bones.frames > 14400) continue; try { takes.push(takeOf({ id: uid('m'), name: m.name.split('|').pop()!.slice(0, 80), from: 'model', joints: jointsOf(m.bones), fps: m.bones.fps })); } catch { left++; } }
  const eyes = (shift?: Parameters<typeof camerasIn>[2]) => camerasIn(bytes, () => uid('cam'), shift); if (!g.json.meshes?.length) { const cameras = eyes(); if (!takes.length && !cameras.length) throw new Error('There is neither a character nor a movement nor a camera in this file.'); return { figure: null, terms: [], takes, cameras, left: cameras.length ? 0 : left }; }
  // What has no joints and no body is a place to be in.
  if (!g.json.skins?.length && !vrmOf(g)) { const p = await placeFrom(bytes, name, look); return { figure: packFigure(p), place: true, terms: p.terms, takes: [], cameras: eyes(p.shift), left: 0 }; }
  const f = await figureFrom(bytes, name, look); return { figure: packFigure(f), terms: f.terms, takes, cameras: eyes(), left };
}
/** A character from its own small form, or straight from a .glb or .vrm. */
export const readFigure = async (bytes: Uint8Array, name: string, look: Look): Promise<Figure> => { if (isFigure(bytes)) return openFigure(bytes); const g = openGltf(bytes); return g.json.skins?.length || vrmOf(g) ? figureFrom(bytes, name, look) : placeFrom(bytes, name, look); };
/** How a place and a character are told apart in the material of a film. */
export const SET = 'model/x-set', MODEL = 'model/x-figure';

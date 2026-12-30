import { uid } from '../defaults.ts';
import { figureFrom, isFigure, openFigure, packFigure, type Dots, type Figure } from './figure.ts';
import { movesOf, openGltf } from './gltf.ts';
import { jointsOf, takeOf, type Take } from './mocap.ts';

/** What a file with a character in it brings: the character, ready to be kept, and the movements that came with it. */
export interface Brought { figure: Uint8Array | null; terms: string[]; takes: Take[]; /** Movements that no body could be found in. */ left: number }
export type Look = (bytes: Uint8Array, mime: string) => Promise<Dots>;
export async function bringFigure(bytes: Uint8Array, name: string, look: Look): Promise<Brought> {
  const g = openGltf(bytes), takes: Take[] = []; let left = 0; for (const m of movesOf(g).slice(0, 40)) { if (m.seconds < 0.25 || m.bones.frames > 14400) continue; try { takes.push(takeOf({ id: uid('m'), name: m.name.split('|').pop()!.slice(0, 80), from: 'model', joints: jointsOf(m.bones), fps: m.bones.fps })); } catch { left++; } }
  if (!g.json.meshes?.length) { if (!takes.length) throw new Error('There is neither a character nor a movement in this file.'); return { figure: null, terms: [], takes, left }; }
  const f = await figureFrom(bytes, name, look); return { figure: packFigure(f), terms: f.terms, takes, left };
}
/** A character from its own small form, or straight from a .glb or .vrm. */
export const readFigure = async (bytes: Uint8Array, name: string, look: Look): Promise<Figure> => (isFigure(bytes) ? openFigure(bytes) : figureFrom(bytes, name, look));

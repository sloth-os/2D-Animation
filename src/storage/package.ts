import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { sanitize } from '../engine/sanitize.ts';
import type { Project } from '../engine/types.ts';

export const EXTENSION = '.2dfilm';
const MAX_UNPACKED = 2 * 1024 ** 3;

/** One file that holds the whole film: film.json and its material. It is an ordinary zip. */
export function packFilm(project: Project, material: Map<string, Uint8Array>): Uint8Array {
  const files: Parameters<typeof zipSync>[0] = { 'film.json': [strToU8(JSON.stringify(project)), { level: 6 }] };
  // Pictures, sound and video are already compressed.
  for (const asset of project.assets) { const bytes = material.get(asset.id); if (bytes) files[`material/${asset.id}`] = [bytes, { level: 0 }]; }
  return zipSync(files);
}

export function unpackFilm(bytes: Uint8Array): { project: Project; material: Map<string, Uint8Array>; missing: string[] } {
  let total = 0, files: Record<string, Uint8Array>;
  const plain = bytes[0] === 0x7b;
  try {
    files = plain ? { 'film.json': bytes } : unzipSync(bytes, {
      filter: (f) => {
        if (f.name !== 'film.json' && !/^material\/[\w-]+$/.test(f.name)) return false;
        if ((total += f.originalSize) > MAX_UNPACKED) throw new Error('too big');
        return true;
      },
    });
  } catch { throw new Error('This file could not be opened. It is damaged, or it is not a film from this studio.'); }
  if (!files['film.json']) throw new Error('This file holds no film.');
  let json: unknown;
  try { json = JSON.parse(strFromU8(files['film.json'])); } catch { throw new Error('The film in this file is damaged.'); }
  const project = sanitize(json), material = new Map<string, Uint8Array>();
  for (const asset of project.assets) { const data = files[`material/${asset.id}`]; if (data) material.set(asset.id, data); }
  return { project, material, missing: project.assets.filter((a) => !material.has(a.id)).map((a) => a.name) };
}

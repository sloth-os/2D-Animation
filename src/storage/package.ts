import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { sanitize } from '../engine/sanitize.ts';
import type { Project } from '../engine/types.ts';
import type { Version } from '../notes/versions.ts';

export const EXTENSION = '.2dfilm';
const MAX_UNPACKED = 2 * 1024 ** 3;

/** One file that holds the whole film: film.json and its material. It is an ordinary zip. */
export function packFilm(project: Project, material: Map<string, Uint8Array>, versions: Version[] = []): Uint8Array {
  const files: Parameters<typeof zipSync>[0] = { 'film.json': [strToU8(JSON.stringify(project)), { level: 6 }] };
  // Pictures, sound and video are already compressed.
  if (versions.length) files['versions.json'] = [strToU8(JSON.stringify(versions)), { level: 6 }];
  for (const asset of [project, ...versions.map((v) => v.project)].flatMap((p) => p.assets)) { const bytes = material.get(asset.id); if (bytes && !files[`material/${asset.id}`]) files[`material/${asset.id}`] = [bytes, { level: 0 }]; }
  return zipSync(files);
}

export function unpackFilm(bytes: Uint8Array): { project: Project; material: Map<string, Uint8Array>; missing: string[]; versions: Version[] } {
  let total = 0, files: Record<string, Uint8Array>;
  const plain = bytes[0] === 0x7b;
  try {
    files = plain ? { 'film.json': bytes } : unzipSync(bytes, {
      filter: (f) => {
        if (f.name !== 'film.json' && f.name !== 'versions.json' && !/^material\/[\w-]+$/.test(f.name)) return false;
        if ((total += f.originalSize) > MAX_UNPACKED) throw new Error('too big');
        return true;
      },
    });
  } catch { throw new Error('This file could not be opened. It is damaged, or it is not a film from this studio.'); }
  if (!files['film.json']) throw new Error('This file holds no film.');
  let json: unknown;
  try { json = JSON.parse(strFromU8(files['film.json'])); } catch { throw new Error('The film in this file is damaged.'); }
  const project = sanitize(json), material = new Map<string, Uint8Array>();
  let versions: Version[] = []; if (files['versions.json']) try { versions = (JSON.parse(strFromU8(files['versions.json'])) as unknown[]).flatMap((v) => { const w = v as Partial<Version>; try { return [{ id: String(w.id ?? '').slice(0, 64), filmId: project.id, name: String(w.name ?? '').slice(0, 120), note: String(w.note ?? '').slice(0, 4000), at: String(w.at ?? '').slice(0, 40), by: String(w.by ?? '').slice(0, 80), print: String(w.print ?? '').slice(0, 80), project: sanitize(w.project) }]; } catch { return []; } }); } catch { /* the film itself is whole */ }
  for (const asset of [project, ...versions.map((v) => v.project)].flatMap((p) => p.assets)) { const data = files[`material/${asset.id}`]; if (data) material.set(asset.id, data); }
  return { project, material, versions, missing: project.assets.filter((a) => !material.has(a.id)).map((a) => a.name) };
}

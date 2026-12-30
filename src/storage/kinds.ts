import type { Asset } from '../engine/types.ts';

/** File endings the studio knows, with their types. The first ending of a type is the one it writes. */
export const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', opus: 'audio/opus', aac: 'audio/aac',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/x-m4v',
  ttf: 'font/ttf', otf: 'font/otf', woff2: 'font/woff2', woff: 'font/woff',
  figure: 'model/x-figure', set: 'model/x-set', glb: 'model/gltf-binary', vrm: 'model/vrm',
};
export const ending = (name: string) => (/\.([^.]+)$/.exec(name)?.[1] ?? '').toLowerCase();
export const kindOfName = (name: string): Asset['kind'] | null => { const t = Object.hasOwn(TYPES, ending(name)) ? TYPES[ending(name)].split('/')[0] : ''; return t === 'image' || t === 'audio' || t === 'video' || t === 'font' || t === 'model' ? t : null; };
/** A name for a file that every computer accepts. */
export const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120) || 'Untitled';
export const assetFile = (a: Pick<Asset, 'name' | 'mime'>) => { const mime = a.mime.split(';')[0], ext = Object.keys(TYPES).find((k) => TYPES[k] === mime) ?? ({ 'audio/x-wav': 'wav', 'audio/webm': 'webm', 'audio/mp3': 'mp3' }[mime] ?? 'bin'), name = safeName(a.name); return ending(name) === ext ? name : `${name}.${ext}`; };

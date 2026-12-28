import { sample } from './anim.ts';
import { canHold } from './hold.ts';
import { PROPS } from './props.ts';
import { isShown, layerCorners } from './render.ts';
import type { Asset, Layer, Project, Scene } from './types.ts';

/**
 * The things in a scene that a line can speak of. An object of its own goes by its layer's name. What is painted into a picture, like the
 * window of a house, has no layer, so a picture can name its details: once for the picture, for every scene that shows it.
 */
export interface Detail { /** What lines call it. Several names are parted by commas. */ name: string; /** Its box in parts of the picture, from 0 to 1. */ x: number; y: number; width: number; height: number }
interface Box { l: number; t: number; r: number; b: number }
export interface Thing { name: string; names: string[]; /** The layers it is made of, or the picture it is painted on. */ layers: Layer[]; box(frame: number): Box | null }

const called = (name: string) => name.split(/[,;/]/).map((n) => n.trim().replace(/\s*\d+$/, '')).filter((n) => n.length > 1), one = (n: string) => n.trim().replace(/\s*\d+$/, '');
const clear = (l: Layer, f: number) => isShown(l, f) && sample(l.transform.opacity, f) > 0.2;
export const pictureOf = (project: Project, l: Layer): Asset | undefined => (l.content.type === 'image' || l.content.type === 'video' ? project.assets.find((a) => a.id === (l.content as { assetId: string }).assetId) : undefined);

/** A part of a layer's box, on the film before the camera. It turns and grows with the layer. */
export function partOf(project: Project, scene: Scene, l: Layer, f: number, d: Omit<Detail, 'name'>): Box | null {
  const c = layerCorners(project, scene, l, f, true); if (!c) return null; const [a, b, , e] = c, at = (u: number, v: number) => [a[0] + (b[0] - a[0]) * u + (e[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (e[1] - a[1]) * v];
  const all = [at(d.x, d.y), at(d.x + d.width, d.y), at(d.x, d.y + d.height), at(d.x + d.width, d.y + d.height)], xs = all.map((q) => q[0]), ys = all.map((q) => q[1]); return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
}
export function thingsIn(project: Project, scene: Scene): Thing[] {
  const out = new Map<string, Thing>(), whole = { x: 0, y: 0, width: 1, height: 1 }, join = (all: Box[]): Box | null => (all.length ? all.reduce((a, b) => ({ l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), t: Math.min(a.t, b.t), b: Math.max(a.b, b.b) })) : null);
  for (const l of scene.layers) {
    const figure: boolean = canHold(l); if (!l.visible || l.pinned || figure || ['text', 'number'].includes(l.content.type)) continue;
    // Layers of the same name are one thing: a heap of coins, a pair of eyes.
    const name = one(l.name), key = name.toLowerCase(), old = out.get(key); if (old) { old.layers.push(l); continue; }
    const layers = [l], label = l.content.type === 'prop' ? PROPS[l.content.kind]?.label : undefined;
    out.set(key, { name, names: [...new Set([name, ...(label ? [label] : [])])], layers, box: (f) => join(layers.flatMap((q) => (clear(q, f) ? partOf(project, scene, q, f, whole) ?? [] : []))) });
  }
  // A thing that has a layer goes before one that is only painted.
  for (const l of scene.layers) if (l.visible && !l.pinned) for (const d of pictureOf(project, l)?.details ?? []) { const names = called(d.name), key = names[0]?.toLowerCase(); if (key && !out.has(key)) out.set(key, { name: names[0], names, layers: [l], box: (f) => (clear(l, f) ? partOf(project, scene, l, f, d) : null) }); }
  return [...out.values()];
}
/** Where a text speaks of a thing: one of it, or several. */
export function spoken(text: string, names: string[]): number[] {
  return [...new Set(names.filter((n) => n.length > 1).flatMap((n) => [...text.matchAll(new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:e?s)?(?!\\p{L})`, 'giu'))].map((m) => m.index)))].sort((a, b) => a - b);
}

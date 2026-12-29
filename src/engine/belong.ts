import type { Draft } from 'immer';
import { sample } from './anim.ts';
import { newGroup, newLayer } from './defaults.ts';
import { apply, cameraMatrix, contentBox, followers, groupOf, invert, layerMatrix, localMatrix, multiply, placeOf, type Matrix } from './render.ts';
import type { Anim, Layer, Project, Scene } from './types.ts';

/** Which layer goes along with which, and moving a chain of them. */
const deg = 180 / Math.PI, tidy = (v: number, by = 100) => Math.round(v * by) / by;
/** Changes a layer's own movement so that it stays where it is although what it hangs on changes: `by` leads from the old frame of reference to the new one. */
function carry(l: Draft<Layer>, by: Matrix) {
  const t = l.transform, [px, py] = l.pivot ?? [0, 0], turn = Math.atan2(by[1], by[0]) * deg, grow = Math.hypot(by[0], by[1]), flip = by[0] * by[3] - by[1] * by[2] < 0 ? -1 : 1, put = (x: number, y: number) => { const [a, b] = apply(by, x + px, y + py); return [tidy(a - px), tidy(b - py)] as const; };
  const frames = [...new Set([...t.x.keys, ...t.y.keys].map((k) => k.frame))].sort((a, b) => a - b), x = structuredClone({ ...t.x, keys: t.x.keys.map((k) => ({ ...k })) }) as Anim, y = structuredClone({ ...t.y, keys: t.y.keys.map((k) => ({ ...k })) }) as Anim; [t.x.value, t.y.value] = put(x.value, y.value);
  if (frames.length) { const key = (a: Anim, f: number) => a.keys.find((k) => k.frame === f) ?? [...a.keys].reverse().find((k) => k.frame < f); const nx: Anim['keys'] = [], ny: Anim['keys'] = []; for (const f of frames) { const [a, b] = put(sample(x, f), sample(y, f)), kx = key(x, f) ?? key(y, f), ky = key(y, f) ?? key(x, f), arm = (which: 'out' | 'in') => { const u = x.keys.find((k) => k.frame === f)?.[which], v = y.keys.find((k) => k.frame === f)?.[which]; if (u === undefined && v === undefined) return {}; const c = by[0] * (u ?? 0) + by[2] * (v ?? 0), d = by[1] * (u ?? 0) + by[3] * (v ?? 0); return { x: { [which]: tidy(c) }, y: { [which]: tidy(d) } }; }, o = arm('out'), i = arm('in'); const base = (k?: typeof kx) => ({ ease: k?.ease ?? ('inOut' as const), ...(k?.curve && { curve: [...k.curve] as [number, number, number, number] }) }); nx.push({ frame: f, value: a, ...base(kx), ...o.x, ...i.x }); ny.push({ frame: f, value: b, ...base(ky), ...o.y, ...i.y }); } t.x.keys = nx; t.y.keys = ny; }
  const each = (a: Anim, fn: (v: number) => number) => { a.value = tidy(fn(a.value), 1000); for (const k of a.keys) k.value = tidy(fn(k.value), 1000); }; each(t.rotation, (v) => (flip < 0 ? turn - v : v + turn)); each(t.scaleX, (v) => v * grow); each(t.scaleY, (v) => v * grow * flip);
}
/** Hangs a layer on another, or on nothing. It stays where it is at this frame. */
export function hang(project: Project, scene: Scene, draft: Draft<Scene>, id: string, to: string | null, frame: number): string | null {
  const layer = scene.layers.find((l) => l.id === id), up = to ? scene.layers.find((l) => l.id === to) : null; if (!layer || (to && !up)) return 'That layer is not there.'; if (to === id || (to && followers(scene, id).some((l) => l.id === to))) return `"${up!.name}" goes along with "${layer.name}" already, so it cannot be the other way round too.`;
  const plane = placeOf(project, scene, layer, frame).plane, before = layer.parent ? placeOf(project, scene, scene.layers.find((l) => l.id === layer.parent)!, frame) : null, after = up ? placeOf(project, scene, up, frame) : null; let by = multiply(after ? invert(after.matrix) : [1, 0, 0, 1, 0, 0], before?.matrix ?? [1, 0, 0, 1, 0, 0]);
  // On another plane the camera sees it differently. It is put where it looks the same now.
  const now = after?.plane ?? layer, seen = (l: Layer): Matrix => (l.pinned ? [1, 0, 0, 1, 0, 0] : cameraMatrix(project, scene.camera, frame, l.depth)); if (now !== plane && (now.depth !== plane.depth || now.pinned !== plane.pinned)) by = multiply(multiply(after ? invert(after.matrix) : [1, 0, 0, 1, 0, 0], multiply(invert(seen(now)), seen(plane))), before?.matrix ?? [1, 0, 0, 1, 0, 0]);
  const l = draft.layers.find((x) => x.id === id)!; if (to) l.parent = to; else delete l.parent; if (by.some((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) > 1e-6)) carry(l, by); return null;
}
/** Puts layers into a new group, in the place of the uppermost of them. */
export function grouped(project: Project, scene: Scene, draft: Draft<Scene>, ids: string[], name: string, frame: number): string | null {
  const list = scene.layers.filter((l) => ids.includes(l.id)); if (!list.length) return null; const boxes = list.flatMap((l) => { const b = contentBox(project, l, frame), m = placeOf(project, scene, l, frame).matrix; return b ? [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => apply(m, x, y)) : [apply(m, 0, 0)]; }), xs = boxes.map((p) => p[0]), ys = boxes.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const first = list[0], one = first.parent && list.every((l) => l.parent === first.parent) ? first.parent : undefined, g = newLayer(name, newGroup(Math.max(10, Math.round(x1 - x0)), Math.max(10, Math.round(y1 - y0))), Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2), { depth: first.depth, pinned: first.pinned, start: Math.min(...list.map((l) => l.start)) }), at = Math.max(...list.map((l) => scene.layers.indexOf(l)));
  draft.layers.splice(at + 1, 0, g as Draft<Layer>); let now: Scene = { ...scene, layers: [...scene.layers.slice(0, at + 1), g, ...scene.layers.slice(at + 1)] }; if (one) { hang(project, now, draft, g.id, one, frame); now = { ...now, layers: now.layers.map((l) => (l.id === g.id ? (structuredClone({ ...draft.layers.find((x) => x.id === g.id)! }) as Layer) : l)) }; }
  for (const l of list) hang(project, now, draft, l.id, g.id, frame); return g.id;
}
/** Takes a layer away. What went along with it goes along with what it hung on, and stays where it is; a group takes all that is in it along. */
export function leave(project: Project, scene: Scene, draft: Draft<Scene>, id: string, frame: number) {
  const layer = scene.layers.find((l) => l.id === id); if (!layer) return; const all = layer.content.type === 'group' ? scene.layers.filter((l) => l.parent && (l.parent === id || groupOf(scene, l)?.id === id || followers(scene, id).includes(l))).map((l) => l.id) : [];
  if (!all.length) for (const l of scene.layers) if (l.parent === id) hang(project, scene, draft, l.id, layer.parent ?? null, frame);
  const gone = new Set([id, ...all]); draft.layers = draft.layers.filter((l) => !gone.has(l.id)); for (const l of draft.layers) { if (l.mask && gone.has(l.mask.by)) delete l.mask; }
}

/**
 * Pulls the end of a chain of layers to a point, as a hand is pulled: the layers above it in the chain turn, each around its own point,
 * and keep their lengths. Gives the turn of every layer that has to change, for keys. `tip` is the place in the layer's own space that is
 * pulled; `links` says how many layers may turn.
 */
export function reached(project: Project, scene: Scene, layer: Layer, tip: [number, number], target: [number, number], frame: number, links = 2, ignoreCamera = false): Map<string, number> {
  const chain: Layer[] = []; for (let l: Layer | undefined = layer; l && chain.length < links; l = l.parent ? scene.layers.find((q) => q.id === l!.parent) : undefined) { if (l.content.type === 'group' && chain.length) break; chain.push(l); }
  const turns = new Map(chain.map((l) => [l.id, sample(l.transform.rotation, frame)])), at = (): Matrix[] => { let up: Matrix = (() => { const root = chain[chain.length - 1], full = layerMatrix(project, scene, root, frame, ignoreCamera); return multiply(full, invert(localMatrix(root, frame))); })(); const out: Matrix[] = []; for (const l of [...chain].reverse()) { up = multiply(up, localMatrix({ ...l, transform: { ...l.transform, rotation: { value: turns.get(l.id)!, keys: [] } } }, frame)); out.unshift(up); } return out; };
  // One joint after another is turned so that the tip looks at the target, again and again (cyclic coordinate descent). It keeps to the bend it has.
  for (let round = 0; round < 24; round++) { let far = 0; chain.forEach((l, i) => { const m = at(), [tx, ty] = apply(m[0], ...tip), [jx, jy] = apply(m[i], ...(l.pivot ?? [0, 0])); far = Math.hypot(tx - target[0], ty - target[1]); if (far < 0.4) return; let d = Math.atan2(target[1] - jy, target[0] - jx) - Math.atan2(ty - jy, tx - jx); d = Math.atan2(Math.sin(d), Math.cos(d)); const flip = m[i][0] * m[i][3] - m[i][1] * m[i][2] < 0 ? -1 : 1; if (Math.hypot(tx - jx, ty - jy) > 1) turns.set(l.id, turns.get(l.id)! + d * deg * flip * (chain.length > 1 && !i ? 0.7 : 1)); }); if (far < 0.4) break; }
  for (const [k, v] of turns) turns.set(k, tidy(v)); return turns;
}

import { cross, dot, unit, type Turn, type V3 } from './vec.ts';
import type { Bones } from './mocap.ts';

/**
 * Reads characters in the glTF form (.glb and .vrm), which Blender, Maya, Unity, VRoid and Mixamo's converters write.
 * Only what a drawing needs is taken: skin, bones, colours, faces and movements.
 */
type Any = Record<string, any>;
export interface Gltf { json: Any; bin: Uint8Array }
/** A matrix of 4 by 4, column after column. */
type M4 = Float64Array;

export function openGltf(bytes: Uint8Array): Gltf {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); if (bytes.length < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('This is not a GLB or VRM file.'); if (v.getUint32(4, true) !== 2) throw new Error('Only version 2 of glTF can be read.');
  let json: Any | null = null, bin: Uint8Array = new Uint8Array(0); for (let at = 12; at + 8 <= bytes.length;) { const n = v.getUint32(at, true), kind = v.getUint32(at + 4, true), part = bytes.subarray(at + 8, at + 8 + n); if (part.length < n) throw new Error('This file is damaged: it ends too early.'); if (kind === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(part)); else if (kind === 0x004e4942 && !bin.length) bin = part; at += 8 + n; }
  if (!json) throw new Error('This file is damaged: its description is missing.');
  for (const e of (json.extensionsRequired as string[]) ?? []) if (/draco|meshopt|basisu|quantization/i.test(e) && e !== 'KHR_mesh_quantization') throw new Error(`This file is packed with ${e}. Save it without compression.`); return { json, bin };
}
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** The numbers of one table, spread out as floats. */
export function numbers(g: Gltf, i: number): Float32Array {
  const a = g.json.accessors?.[i]; if (!a) throw new Error('This file is damaged: a table is missing.'); const w = WIDTH[a.type], n = a.count as number, out = new Float32Array(n * w), kinds: Record<number, [number, (d: DataView, o: number) => number, number]> = { 5120: [1, (d, o) => d.getInt8(o), 127], 5121: [1, (d, o) => d.getUint8(o), 255], 5122: [2, (d, o) => d.getInt16(o, true), 32767], 5123: [2, (d, o) => d.getUint16(o, true), 65535], 5125: [4, (d, o) => d.getUint32(o, true), 1], 5126: [4, (d, o) => d.getFloat32(o, true), 1] };
  if (n * w > 3e7) throw new Error('This character is too heavy.');
  const fill = (view: number, off: number, kind: number, count: number, wide: number, put: (k: number, c: number, v: number) => void, norm = false) => { const b = g.json.bufferViews[view]; if (b.buffer) throw new Error('This file keeps its data in other files. Save it as one GLB file.'); const [size, get, most] = kinds[kind], step = b.byteStride || size * wide, base = (b.byteOffset ?? 0) + off, d = new DataView(g.bin.buffer, g.bin.byteOffset, g.bin.byteLength); if (count && base + (count - 1) * step + size * wide > g.bin.length) throw new Error('This file is damaged: a table is cut short.'); for (let k = 0; k < count; k++) for (let c = 0; c < wide; c++) { const v = get(d, base + k * step + c * size); put(k, c, norm ? Math.max(-1, v / most) : v); } };
  if (a.bufferView !== undefined) fill(a.bufferView, a.byteOffset ?? 0, a.componentType, n, w, (k, c, v) => { out[k * w + c] = v; }, !!a.normalized);
  if (a.sparse) { const at: number[] = []; fill(a.sparse.indices.bufferView, a.sparse.indices.byteOffset ?? 0, a.sparse.indices.componentType, a.sparse.count, 1, (k, _c, v) => { at[k] = v; }); fill(a.sparse.values.bufferView, a.sparse.values.byteOffset ?? 0, a.componentType, a.sparse.count, w, (k, c, v) => { if (at[k] < n) out[at[k] * w + c] = v; }, !!a.normalized); }
  return out;
}
/** A picture inside the file, as it was saved. */
export function pictureOf(g: Gltf, image: number): { bytes: Uint8Array; mime: string } | null {
  const i = g.json.images?.[image]; if (!i) return null; if (i.bufferView !== undefined) { const b = g.json.bufferViews[i.bufferView]; return { bytes: g.bin.slice(b.byteOffset ?? 0, (b.byteOffset ?? 0) + b.byteLength), mime: i.mimeType ?? 'image/png' }; }
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(i.uri ?? ''); if (!m) return null; const s = atob(m[2]), bytes = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) bytes[k] = s.charCodeAt(k); return { bytes, mime: m[1] };
}

export const times = (a: M4, b: M4): M4 => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const built = (t: ArrayLike<number>, q: ArrayLike<number>, s: ArrayLike<number>): M4 => { const [x, y, z, w] = [q[0], q[1], q[2], q[3]], o = new Float64Array(16); o[0] = (1 - 2 * (y * y + z * z)) * s[0]; o[1] = 2 * (x * y + z * w) * s[0]; o[2] = 2 * (x * z - y * w) * s[0]; o[4] = 2 * (x * y - z * w) * s[1]; o[5] = (1 - 2 * (x * x + z * z)) * s[1]; o[6] = 2 * (y * z + x * w) * s[1]; o[8] = 2 * (x * z + y * w) * s[2]; o[9] = 2 * (y * z - x * w) * s[2]; o[10] = (1 - 2 * (x * x + y * y)) * s[2]; o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o; };
/** Where a joint is and which way it looks, without its size. */
const placeOf = (m: M4): { p: V3; t: Turn } => { const y = unit([m[4], m[5], m[6]]), z0: V3 = [m[8], m[9], m[10]], z = unit([z0[0] - y[0] * dot(z0, y), z0[1] - y[1] * dot(z0, y), z0[2] - y[2] * dot(z0, y)], [0, 0, 1]); return { p: [m[12], m[13], m[14]], t: [cross(y, z), y, z] }; };

export interface Tree { names: string[]; parents: number[]; /** From the parents to the children. */ order: number[]; /** Every node as the file was saved. */ still: M4[] }
export function treeOf(g: Gltf): Tree {
  const nodes = (g.json.nodes ?? []) as Any[], parents = nodes.map(() => -1); nodes.forEach((n, i) => { for (const c of n.children ?? []) parents[c] = i; }); const order: number[] = [], walk = (i: number) => { if (order.push(i) > nodes.length) throw new Error('This file is damaged: its parts go round in a circle.'); for (const c of nodes[i].children ?? []) walk(c); }; nodes.forEach((_, i) => { if (parents[i] < 0) walk(i); });
  if (order.length < nodes.length) throw new Error('This file is damaged: its parts go round in a circle.'); return { names: nodes.map((n, i) => String(n.name ?? `node ${i}`)), parents, order, still: posed(nodes, parents, order) };
}
const ownOf = (n: Any): M4 => (n.matrix ? Float64Array.from(n.matrix as number[]) : built(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1]));
function posed(nodes: Any[], parents: number[], order: number[], move?: Map<number, { t?: number[]; r?: number[]; s?: number[] }>): M4[] {
  const out: M4[] = []; for (const i of order) { const n = nodes[i], m = move?.get(i), own = m && !n.matrix ? built(m.t ?? n.translation ?? [0, 0, 0], m.r ?? n.rotation ?? [0, 0, 0, 1], m.s ?? n.scale ?? [1, 1, 1]) : ownOf(n); out[i] = parents[i] < 0 ? own : times(out[parents[i]], own); } return out;
}

/** What the maker of a VRM figure called its joints, and what they allow. */
export function vrmOf(g: Gltf): { bones: Record<string, number>; old: boolean; meta: Any; faces: { name: string; binds: { mesh: number; target: number; weight: number }[] }[]; springs: { joints: number[]; stiff: number; heavy: number }[] } | null {
  const one = g.json.extensions?.VRMC_vrm, zero = g.json.extensions?.VRM, kids = (i: number) => ((g.json.nodes[i].children ?? []) as number[]); if (one) {
    const bones: Record<string, number> = {}; for (const [k, v] of Object.entries((one.humanoid?.humanBones ?? {}) as Any)) bones[k] = v.node; const faces = Object.entries((one.expressions?.preset ?? {}) as Any).map(([name, e]) => ({ name, binds: ((e.morphTargetBinds ?? []) as Any[]).map((b) => ({ mesh: g.json.nodes[b.node]?.mesh as number, target: b.index as number, weight: (b.weight as number) ?? 1 })) })); const sp = g.json.extensions?.VRMC_springBone;
    return { bones, old: false, meta: one.meta ?? {}, faces, springs: ((sp?.springs ?? []) as Any[]).map((s) => ({ joints: (s.joints as Any[]).map((j) => j.node as number), stiff: Number(s.joints[0]?.stiffness ?? 1), heavy: Number(s.joints[0]?.gravityPower ?? 0) })).filter((s) => s.joints.length > 1) };
  }
  if (zero) {
    const bones: Record<string, number> = {}; for (const b of (zero.humanoid?.humanBones ?? []) as Any[]) bones[b.bone] = b.node; const SAME: Record<string, string> = { joy: 'happy', angry: 'angry', sorrow: 'sad', fun: 'relaxed', surprised: 'surprised', a: 'aa', i: 'ih', u: 'ou', e: 'ee', o: 'oh', blink: 'blink' };
    const faces = ((zero.blendShapeMaster?.blendShapeGroups ?? []) as Any[]).map((b) => ({ name: SAME[String(b.presetName ?? b.name ?? '').toLowerCase()] ?? String(b.name ?? '').toLowerCase(), binds: ((b.binds ?? []) as Any[]).map((x) => ({ mesh: x.mesh as number, target: x.index as number, weight: Number(x.weight ?? 100) / 100 })) }));
    const springs = ((zero.secondaryAnimation?.boneGroups ?? []) as Any[]).flatMap((s) => (s.bones as number[]).flatMap((root) => { const all: number[][] = [], walk = (i: number, l: number[]) => { const next = [...l, i], c = kids(i); if (!c.length) all.push(next); else c.forEach((k, n) => walk(k, n ? [i] : next)); }; walk(root, []); return all.map((joints) => ({ joints, stiff: Number(s.stiffiness ?? 1), heavy: Number(s.gravityPower ?? 0) })); })).filter((s) => s.joints.length > 1);
    return { bones, old: true, meta: zero.meta ?? {}, faces, springs };
  }
  return null;
}

/** The movements that came with a character, one after the other. */
export function movesOf(g: Gltf): { name: string; seconds: number; bones: Bones }[] {
  const T = treeOf(g), nodes = g.json.nodes as Any[], rest = T.still.map(placeOf), S = { p: rest.map((r) => r.p), t: rest.map((r) => r.t) };
  return ((g.json.animations ?? []) as Any[]).map((a, i) => {
    let end = 0; const lines = (a.channels as Any[]).filter((c) => c.target?.node !== undefined && ['translation', 'rotation', 'scale'].includes(c.target.path)).map((c) => { const s = a.samplers[c.sampler], at = numbers(g, s.input), v = numbers(g, s.output); end = Math.max(end, at[at.length - 1] ?? 0); return { node: c.target.node as number, path: c.target.path as string, at, v, way: (s.interpolation ?? 'LINEAR') as string }; });
    const read = (l: (typeof lines)[number], t: number): number[] => { const w = l.path === 'rotation' ? 4 : 3, n = l.at.length, cubic = l.way === 'CUBICSPLINE', put = (k: number, part = 1) => Array.from({ length: w }, (_, c) => l.v[(cubic ? (k * 3 + part) * w : k * w) + c]); let k = 0, b = n - 1; if (t <= l.at[0]) return put(0); if (t >= l.at[b]) return put(b); while (b - k > 1) { const m = (k + b) >> 1; if (l.at[m] <= t) k = m; else b = m; } const d = l.at[b] - l.at[k] || 1, u = (t - l.at[k]) / d; if (l.way === 'STEP') return put(k); let A = put(k), B = put(b); if (cubic) { const m0 = put(k, 2), m1 = put(b, 0), u2 = u * u, u3 = u2 * u, r = A.map((p, c) => (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * d * m0[c] + (-2 * u3 + 3 * u2) * B[c] + (u3 - u2) * d * m1[c]); return w === 4 ? norm4(r) : r; } if (w === 3) return A.map((p, c) => p + (B[c] - p) * u); if (A.reduce((s, p, c) => s + p * B[c], 0) < 0) B = B.map((x) => -x); return norm4(A.map((p, c) => p + (B[c] - p) * u)); };
    const fps = 24, frames = Math.max(1, Math.round(end * fps) + 1); return { name: String(a.name ?? `Movement ${i + 1}`), seconds: end, bones: { names: T.names, parents: T.parents, frames, fps, rest: S, at: (f: number) => { const move = new Map<number, { t?: number[]; r?: number[]; s?: number[] }>(); for (const l of lines) { let m = move.get(l.node); if (!m) move.set(l.node, (m = {})); m[l.path === 'translation' ? 't' : l.path === 'rotation' ? 'r' : 's'] = read(l, f / fps); } const all = posed(nodes, T.parents, T.order, move).map(placeOf); return { p: all.map((x) => x.p), t: all.map((x) => x.t) }; } } };
  });
}
const norm4 = (q: number[]) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };

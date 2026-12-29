import type { Dots, PsdNode, Psd } from './read.ts';
import { trimmed } from './write.ts';

/** A piece of artwork that becomes a layer of the film. */
export interface Piece { /** Where it is in the file, such as Mina/Arm left. It stays the same when the artist saves the file again. */ path: string; name: string; visible: boolean; opacity: number; blend: string; x: number; y: number; dots: Dots }
const mix = (kind: string, b: number, s: number) => (kind === 'multiply' ? b * s : kind === 'screen' ? b + s - b * s : kind === 'overlay' ? (b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)) : kind === 'lighter' ? Math.min(1, b + s) : s);
/** Lay one picture on another, as the layers of a picture program do. */
export function lay(to: Dots, tx: number, ty: number, from: Dots, fx: number, fy: number, o: { opacity?: number; blend?: string; /** Only where there is something already. */ inside?: boolean } = {}) {
  const d = to.data, s = from.data, k = o.opacity ?? 1, kind = o.blend ?? 'normal', x0 = Math.max(tx, fx), x1 = Math.min(tx + to.width, fx + from.width), y0 = Math.max(ty, fy), y1 = Math.min(ty + to.height, fy + from.height);
  for (let y = y0; y < y1; y++) for (let x = x0, i = ((y - fy) * from.width + x0 - fx) * 4, j = ((y - ty) * to.width + x0 - tx) * 4; x < x1; x++, i += 4, j += 4) {
    const ab = d[j + 3] / 255, as = (s[i + 3] / 255) * k; if (!as || (o.inside && !ab)) continue; const ar = o.inside ? ab : as + ab * (1 - as);
    // Clipped to what is below, it only changes that one’s colour; else it adds to its shape.
    for (let c = 0; c < 3; c++) { const cb = d[j + c] / 255, cs = s[i + c] / 255; d[j + c] = o.inside ? (cb * (1 - as) + mix(kind, cb, cs) * as) * 255 : ((as * (1 - ab) * cs + as * ab * mix(kind, cb, cs) + (1 - as) * ab * cb) / ar) * 255; } d[j + 3] = ar * 255;
  }
}
const empty = (width: number, height: number): Dots => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
/** Everything in a list of nodes as one picture, as large as what is in it. */
function flat(nodes: PsdNode[]): { x: number; y: number; dots: Dots } | null {
  const seen = groups(nodes).filter((g) => g.node.visible).map((g) => ({ ...g, at: one(g.node, g.on) })).filter((g) => g.at); if (!seen.length) return null; const x0 = Math.min(...seen.map((g) => g.at!.x)), y0 = Math.min(...seen.map((g) => g.at!.y)), x1 = Math.max(...seen.map((g) => g.at!.x + g.at!.dots.width)), y1 = Math.max(...seen.map((g) => g.at!.y + g.at!.dots.height)), out = empty(x1 - x0, y1 - y0);
  for (const g of seen) lay(out, x0, y0, g.at!.dots, g.at!.x, g.at!.y, { opacity: g.node.opacity, blend: g.node.blend }); return { x: x0, y: y0, dots: out };
}
/** Layers together with those that are clipped to them. */
const groups = (nodes: PsdNode[]) => { const out: { node: PsdNode; on: PsdNode[] }[] = []; for (const n of nodes) if (n.clip && out.length) out.at(-1)!.on.push(n); else out.push({ node: n, on: [] }); return out; };
/** One layer or group by itself, with what is clipped to it painted on. Its own opacity is left to whoever shows it. */
function one(n: PsdNode, on: PsdNode[]): { x: number; y: number; dots: Dots } | null {
  const own = n.children ? flat(n.children) : n.dots ? { x: n.x, y: n.y, dots: n.dots } : null; if (!own) return null; if (!on.some((x) => x.visible)) return own; const dots = { ...own.dots, data: own.dots.data.slice() }; for (const c of on) if (c.visible) { const s = c.children ? flat(c.children) : c.dots && { x: c.x, y: c.y, dots: c.dots }; if (s) lay(dots, own.x, own.y, s.dots, s.x, s.y, { opacity: c.opacity, blend: c.blend, inside: true }); } return { ...own, dots };
}
/** The pieces of a file, from bottom to top: every layer by itself, or every group of the first level as one. */
export function pieces(doc: Psd, how: 'layers' | 'groups'): { pieces: Piece[]; odd: string[] } {
  const out: Piece[] = [], odd = [...doc.odd], taken = new Set<string>();
  const walk = (nodes: PsdNode[], path: string, up: { visible: boolean; opacity: number }) => { for (const { node: n, on } of groups(nodes)) {
    let at = path + (n.name.trim() || 'Layer'), i = 2; while (taken.has(at)) at = `${path}${n.name.trim() || 'Layer'} ${i++}`; const own = { visible: up.visible && n.visible, opacity: up.opacity * n.opacity }; for (const x of [n, ...on]) for (const w of x.odd) odd.push(`“${x.name}” ${w}`);
    if (n.children && how === 'layers' && !on.length) { taken.add(at); walk(n.children, `${at}/`, own); continue; } if (n.children) inside(n.children, odd); const got = one(n, on), t = got && trimmed(got.dots); if (!t) { if (n.visible && !n.odd.length && !n.children) odd.push(`“${n.name}” is empty`); continue; } taken.add(at); out.push({ path: at, name: n.name.trim() || 'Layer', ...own, blend: n.blend, x: got.x + t.x, y: got.y + t.y, dots: t.dots });
  } }; walk(doc.nodes, '', { visible: true, opacity: 1 }); return { pieces: out, odd: [...new Set(odd)] };
}
const inside = (nodes: PsdNode[], odd: string[]) => { for (const n of nodes) { for (const w of n.odd) odd.push(`“${n.name}” ${w}`); if (n.children) inside(n.children, odd); } };
/** A mark that tells whether an artist changed a piece. */
export function markOfDots(d: Dots): string { let a = 0x811c9dc5 ^ d.width, b = 0x1000193 ^ d.height; const u = new Uint32Array(d.data.buffer.slice(d.data.byteOffset, d.data.byteOffset + d.data.byteLength)); for (let i = 0; i < u.length; i++) { a = Math.imul(a ^ u[i], 16777619); b = Math.imul((b << 5) | (b >>> 27), 2654435761) ^ u[i]; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

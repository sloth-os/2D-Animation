import { cutOut, type Pixels } from '../engine/cutout.ts';
import { uid } from '../engine/defaults.ts';
import { angle, dist, isArm, LIMB_JOINTS, LIMBS, type Joint, type Point, type Rig } from '../engine/rig/bones.ts';
import { findFace } from '../engine/rig/face.ts';
import { carryOver, headFits, limbOn, pieceRig, rowsOf, wrap, wristOn, type CastSet, type Piece, type View } from '../engine/rig/set.ts';
import { figures, hasBackdrop, isPlain, onlyFigure, rigOf, withFace, type Rigging } from './rigging.ts';

/** The sides a figure can be seen from, and how far it is turned there. */
export const SIDES = { front: 0, quarter: 45, side: 90, quarter_back: 135, back: 180 } as const;
export type Side = keyof typeof SIDES;
type Facing = 'left' | 'right';
export interface Sheets {
  name: string;
  /** Figures. The first one is whole, stands, and is seen from the front: the others take their skeleton from it. */
  views: { asset: string; figure: number; seen: Side; facing: Facing; pose?: string; /** Drawn without these, which hang on it as limbs of the set. */ without?: 'limbs' | 'arms'; joints?: Partial<Record<Joint, Point>>; still?: Rig['still'] }[];
  heads: { asset: string; first: number; seen: Side; facing: Facing; names: string[]; /** Eyes of the plain head, where they were not found right. */ eyes?: { at: Point; size: number }[] }[];
  /** Left arms and legs by themselves, hanging straight down, one for each side it is seen from. */
  limbs: { asset: string; first: number; limb: 'arm' | 'leg'; seen: Side[]; facing: Facing; size?: number }[];
  hands: { asset: string; first: number; /** Larger or smaller than the sleeves ask for. */ size?: number; names: string[]; hand: Facing; /** Where the fingers point in each drawing. */ points: ('up' | 'down' | 'left' | 'right')[] }[];
}
type Cut = { id: string; pixels: Pixels };
/** What the studio lends: its pictures as dots, and a way to keep a changed copy of one. */
export interface Bench { rigging: Rigging; repaint(id: string, name: string, change: (p: Pixels) => { x: number; y: number; width: number; height: number }): Promise<{ id: string }>; progress?: (share: number, what: string) => void }

/** Figures in the order they are read: row by row, from left to right. */
export function inRows(all: number[][], width: number): number[][] {
  const box = all.map((dots) => { let l = 1e9, r = 0, t = 1e9, b = 0; for (const i of dots) { const x = i % width, y = (i / width) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } return { dots, l, r, t, b }; }).sort((a, b) => a.t + a.b - b.t - b.b), rows: (typeof box)[] = [];
  for (const q of box) { const row = rows.at(-1), last = row?.[0]; if (row && last && (q.t + q.b) / 2 < last.b) row.push(q); else rows.push([q]); } return rows.flatMap((r) => r.sort((a, b) => a.l - b.l).map((q) => q.dots));
}
const TURNS = { up: 0, right: 90, down: 180, left: -90 } as const, clean = (v: number) => Math.round(v * 1e4) / 1e4, spot = (p: Point): Point => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10], middle = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1];
export const sideOf = (yaw: number) => { const a = Math.abs(wrap(yaw)); return a < 22 ? 'front' : a < 68 ? 'quarter' : a < 112 ? 'side' : a < 158 ? 'quarter back' : 'back'; };
/** How wide a drawing is at its bottom, at the run that lies nearest to `x`. */
function footing(p: Pixels, low: number, high: number, x: number): number { let best = 0; for (let y = Math.round(low - high * 0.1); y <= low - high * 0.02; y++) { let from = -1, near = 1e9, wide = 0; for (let u = 0; u <= p.width; u++) { const on = u < p.width && p.data[(y * p.width + u) * 4 + 3] > 110; if (on && from < 0) from = u; if (!on && from >= 0) { const off = x >= from && x <= u ? 0 : Math.min(Math.abs(x - from), Math.abs(x - u)); if (off < near) { near = off; wide = u - from; } from = -1; } } best = Math.max(best, wide); } return best; }

/** Cuts the sheets of a character apart and fits the pieces to each other. What does not fit is said in `notes`. */
export async function makeSet(b: Bench, sheets: Sheets): Promise<{ set: CastSet; notes: string[] }> {
  const { rigging, repaint } = b, notes: string[] = [], read = new Map<string, { pixels: Pixels; all: number[][] }>(), total = sheets.views.length + [...sheets.heads, ...sheets.hands].reduce((n, q) => n + q.names.length, 0) + sheets.limbs.reduce((n, q) => n + q.seen.length, 0); let done = 0;
  const sheet = async (id: string) => { let s = read.get(id); if (!s) { const pixels = await rigging.pixels(id); if (hasBackdrop(pixels)) { if (!isPlain(pixels)) throw new Error('A sheet needs one plain bright backdrop.'); cutOut(pixels); } read.set(id, (s = { pixels, all: inRows(figures(pixels), pixels.width) })); } return s; };
  const cut = async (id: string, n: number, name: string): Promise<Cut> => { const s = await sheet(id), dots = s.all[n - 1]; if (!dots) throw new Error(`"${name}" asks for drawing ${n}, but the sheet holds ${s.all.length}.`); const made = await repaint(id, `${sheets.name}, ${name}`, (p) => { p.data.set(s.pixels.data); return onlyFigure(p, dots); }); b.progress?.(++done / total, name); return { id: made.id, pixels: await rigging.pixels(made.id) }; };
  const yawOf = (q: { seen: Side; facing: Facing }) => wrap(q.facing === 'left' ? -SIDES[q.seen] : SIDES[q.seen]), words = (s: string) => s.replace('_', ' ');

  // Everything is cut out first.
  const heads: (Piece & { pixels: Pixels })[] = [], bodies: { q: Sheets['views'][number]; yaw: number; id: string; pixels: Pixels; rows: ReturnType<typeof rowsOf> }[] = [];
  for (const q of sheets.views) { const { id, pixels } = await cut(q.asset, q.figure, `${q.pose ?? words(q.seen)}${q.without ? ' body' : ''}`); bodies.push({ q, yaw: yawOf(q), id, pixels, rows: rowsOf(pixels) }); }
  for (const q of sheets.heads) for (const [i, name] of q.names.entries()) { const { id, pixels } = await cut(q.asset, q.first + i, `head ${name}, ${words(q.seen)}`), yaw = yawOf(q), r = pieceRig(pixels.width, pixels.height), face = Math.abs(yaw) < 70 && name === 'plain' ? findFace(pixels) : null; heads.push({ id: uid('pc'), name, for: 'head', assetId: id, size: [pixels.width, pixels.height], yaw, scale: 1, at: [pixels.width / 2, pixels.height], rig: face ? { ...r, face: face.face, eyes: q.eyes ?? face.eyes, mouth: face.mouth } : r, pixels }); }

  // The plain head from the same side tells how large all drawings of a sheet are, and where the neck is.
  const LOW = 0.86, first = bodies[0], high = first.rows.low - first.rows.top, like = (yaw: number) => heads.filter((h) => h.name === 'plain').map((h) => ({ h, off: Math.abs(wrap(h.yaw - yaw)) })).filter((q) => q.off < 30).sort((a, z) => a.off - z.off)[0]?.h;
  const fits = bodies.map((v) => { const h = like(v.yaw); return h ? { h, f: headFits(h.pixels, v.pixels) } : null; }), fitOf = (asset: string) => fits.flatMap((x, i) => (x && bodies[i].q.asset === asset ? [x.f.scale] : [])), headSize = middle(fitOf(first.q.asset)); if (heads.length && !headSize) throw new Error('A set with heads needs a plain head from the side that its first view is seen from.');
  const scales = new Map<string, number>([[first.q.asset, 1]]); for (const v of bodies) if (!scales.has(v.q.asset)) { const own = middle(fitOf(v.q.asset)), whole = bodies.find((x) => x.q.asset === v.q.asset && !x.q.pose && x.q.without !== 'limbs'); const tall = (x: (typeof bodies)[number]) => x.rows.low - x.rows.top, peer = !own && !whole && v.q.without === 'limbs' ? bodies.find((x) => x.q.without === 'limbs' && !x.q.pose && scales.has(x.q.asset)) : undefined;
    // Backs by themselves have no face to go by. They are as tall as the other bodies without legs.
    if (!own && !whole && !peer) throw new Error('Bodies without legs need a plain head in the set, to tell how large they are.'); scales.set(v.q.asset, clean(own ? headSize / own : peer ? (scales.get(peer.q.asset)! * tall(peer)) / tall(v) : high / tall(whole!))); }

  // Heads from one side can be drawn a little larger or smaller than those from another. The head that is drawn on the body has to go under them.
  const sized = new Map<number, number>(), sizeOf = (h: { yaw: number }) => headSize * (sized.get(h.yaw) ?? 1);
  for (const [i, x] of fits.entries()) { if (!x || bodies[i].q.pose || sized.has(x.h.yaw) || Math.abs(wrap(x.h.yaw - bodies[i].yaw)) > 12 || (!bodies[i].q.without && bodies.some((v) => v.q.without && v.yaw === bodies[i].yaw))) continue; const s = headSize / scales.get(bodies[i].q.asset)!, plain = headFits(x.h.pixels, bodies[i].pixels, s).well; let best = { k: 1, well: plain + 0.015 }; for (let k = 0.88; k < 1.145; k += 0.02) { const { well } = headFits(x.h.pixels, bodies[i].pixels, s * k); if (well > best.well) best = { k, well }; } sized.set(x.h.yaw, best.k); }

  const views: (View & { pixels: Pixels; without?: 'limbs' | 'arms' })[] = []; let front: Rig | null = null;
  for (const [i, { q, yaw, id, pixels, rows }] of bodies.entries()) {
    const scale = scales.get(q.asset)!, flat = Math.abs(Math.sin((yaw * Math.PI) / 180)) < 0.3;
    // Standing views take their skeleton from the first one, so that a movement goes on where the figure turns.
    let rig: Rig = front && !q.pose ? carryOver(front, first.rows, pixels, rows, yaw, q.without === 'limbs' ? 1 / scale : undefined) : await rigOf(rigging, id); if (!front && rig.kind !== 'figure') throw new Error('No figure with arms and legs was found in the first view.');
    if (q.pose) rig = { ...rig, kind: 'figure', facing: flat ? 'front' : yaw < 0 ? 'left' : 'right' }; for (const [j, at] of Object.entries(q.joints ?? {})) if (at) rig.joints[j as Joint] = at; if (q.joints) rig.still = rig.still.filter((l) => !LIMB_JOINTS[l].every((j) => q.joints![j])); if (q.without) rig.still = q.without === 'arms' ? ['leftLeg', 'rightLeg'] : []; if (q.still) rig.still = [...q.still]; rig.tails = []; front ??= structuredClone(rig);
    if (!q.joints && q.pose && (rig.sure ?? 1) < 0.3) notes.push(`The joints of "${q.pose}" were hard to find. Look at them and give them.`);
    // A view that a head of the set covers needs no face of its own.
    rig = Math.abs(yaw) < 70 && !fits[i] ? withFace(rig, pixels) : { ...rig, face: null, eyes: [], mouth: null };
    const J = rig.joints, low = q.without === 'limbs' ? rows.top + high / scale : rows.low, under = Math.max(rows.top, rows.low - 20), ground: Point = [q.pose && q.pose !== 'walk' ? (rows.l[under] + rows.r[under]) / 2 : (J.leftFoot[0] + J.rightFoot[0]) / 2, low];
    const f = fits[i] && headFits(fits[i]!.h.pixels, pixels, sizeOf(fits[i]!.h) / scale), h = fits[i]?.h; if (f && f.well < 0.86) notes.push(`The head from the ${sideOf(yaw)} lies on ${q.pose ? `"${q.pose}"` : 'its view'} only roughly (${Math.round(f.well * 100)}%).`);
    views.push({ assetId: id, yaw, rig, scale, ground: spot(ground), ...(q.pose && { pose: q.pose }), ...(f && h && { neck: { at: spot([f.x + (h.size[0] / 2) * f.scale, f.y + h.size[1] * LOW * f.scale]), like: h.id } }), pixels, ...(q.without && { without: q.without }) });
  }

  // Every other head is laid on the same view, so that it sits where the plain one does. The heads of one side are one head with other
  // faces, so they turn as the plain one does, whose face was looked for.
  for (const h of heads) { h.scale = clean(sizeOf(h)); const home = views.filter((v) => v.neck && !v.pose).sort((a, z) => Math.abs(wrap(a.yaw - h.yaw)) - Math.abs(wrap(z.yaw - h.yaw)))[0]; h.at = [h.size[0] / 2, h.size[1] * LOW]; if (!home?.neck || Math.abs(wrap(home.yaw - h.yaw)) > 25 || home.neck.like === h.id) continue; const f = headFits(h.pixels, home.pixels, sizeOf(h) / home.scale); h.at = spot([(home.neck.at[0] - f.x) / f.scale, (home.neck.at[1] - f.y) / f.scale]); }
  for (const h of heads) { const as = heads.find((q) => q.name === 'plain' && q.yaw === h.yaw), g = as?.rig.face; if (as === h || !g) continue; const d: Point = [h.at[0] - as!.at[0], h.at[1] - as!.at[1]]; h.rig = { ...h.rig, face: { at: spot([g.at[0] + d[0], g.at[1] + d[1]]), size: [...g.size], nose: spot([g.nose[0] + d[0], g.nose[1] + d[1]]) } }; }

  // Limbs by themselves: arms as long as those of the first view, legs as wide as its feet.
  type Loose = Piece & { pixels: Pixels; wrist?: ReturnType<typeof wristOn> }; const limbs: Loose[] = [], F = front!.joints, reach = dist(F.leftShoulder, F.leftHand);
  for (const q of sheets.limbs) {
    const same: Loose[] = [], arm = q.limb === 'arm'; for (const [i, seen] of q.seen.entries()) {
      const { id, pixels } = await cut(q.asset, q.first + i, `${q.limb}, ${words(seen)}`), w = pixels.width, h = pixels.height, r = rowsOf(pixels), top = Math.round(h * 0.2), wide = r.r[top] - r.l[top], at: Point = [(r.l[top] + r.r[top]) / 2, Math.min(h * 0.3, wide * (arm ? 0.48 : 0.4))];
      same.push({ id: uid('pc'), name: q.limb, for: q.limb, assetId: id, size: [w, h], yaw: yawOf({ seen, facing: q.facing }), scale: arm ? (reach * 1.15) / (h - at[1]) : footing(first.pixels, first.rows.low, high, F.leftFoot[0]) / Math.max(1, footing(pixels, r.low, h, at[0])), at: spot(at), rig: pieceRig(w, h), pixels, ...(arm && { wrist: wristOn(pixels, at, [at[0], h - 1], 0.45, 0.95) }) });
    }
    // One sheet, one size. The drawing from the front is the one to go by.
    const by = (same.find((p) => p.yaw === 0) ?? same[0]).scale; for (const p of same) p.scale = clean(by * (q.size ?? 1)); limbs.push(...same);
  }
  for (const v of views) if (v.without) {
    v.limbs = {}; for (const l of LIMBS) {
      const arm = isArm(l); if (v.without === 'arms' && !arm) continue; const turned = Math.abs(v.yaw), want = turned < 30 ? 0 : turned > 150 ? 180 : 90, off = (p: Piece) => Math.abs(Math.abs(p.yaw) - want), piece = limbs.filter((p) => p.for === (arm ? 'arm' : 'leg')).sort((x, y) => off(x) - off(y))[0]; if (!piece) { v.rig.still.push(l); continue; }
      const J = v.rig.joints, [a, e, z] = LIMB_JOINTS[l], k = piece.scale / v.scale, flip = Math.abs(piece.yaw) === 90 ? Math.sign(piece.yaw) !== (Math.sign(v.yaw) || -1) : l.startsWith('right'), rows = rowsOf(v.pixels), half = (y: number) => { const q = Math.max(rows.top, Math.min(rows.low, Math.round(y))); return [(rows.l[q] + rows.r[q]) / 2, (rows.r[q] - rows.l[q]) / 2]; }, belly = Math.max(...rows.r.map((r, y) => (r - rows.l[y]) / 2)), [mid, side] = half(arm ? J[a][1] : rows.top + (rows.low - rows.top) * 0.75),
        // Shoulders lie on the edge of this body, and legs come out from under it.
        most = arm ? side * 1.2 : Math.max(0, belly * 0.95 - (piece.size[0] * k) / 2), dx = (arm ? J[a][0] : J[z][0]) - mid, x = v.pose ? J[a][0] : mid + Math.sign(dx) * Math.min(Math.abs(dx), most), lean = arm ? angle(J[a], J[z]) : 0, to: Point = arm ? [x, J[a][1]] : [x, v.ground[1] - (piece.size[1] - piece.at[1]) * k]; v.limbs[l] = { like: piece.id, flip, to: spot(to), turn: clean(lean) };
      const m = limbOn(v, l, piece), on = (p: Point): Point => spot([m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]), end = piece.size[1] * (arm ? 0.9 : 0.88), wrist = piece.wrist ? Math.min(piece.wrist.at[1], end) : end; J[a] = spot(to); J[z] = on([piece.at[0], end]); J[e] = on([piece.at[0], piece.at[1] + (wrist - piece.at[1]) * 0.5]);
      if (arm && piece.wrist) (v.wrists ??= {})[l as 'leftArm' | 'rightArm'] = { at: on(piece.wrist.at), wide: clean(piece.wrist.wide * piece.scale) };
      // Legs come out from under the body. Of the arms, the far one is behind it.
      v.rig.behind = v.rig.behind.filter((x) => x !== l); if (!arm || (Math.abs(Math.sin((v.yaw * Math.PI) / 180)) > 0.3 && l === (v.yaw < 0 ? 'rightArm' : 'leftArm'))) v.rig.behind.push(l);
    }
  }

  const hands: Piece[] = []; if (sheets.hands.length) {
    for (const v of views) for (const l of v.rig.still) if (!v.pose && l.endsWith('Arm')) notes.push(`On "${sideOf(v.yaw)}" the ${l === 'leftArm' ? 'left' : 'right'} arm does not move, because it could not be told apart from the body. Give its three joints, or draw the body without limbs.`);
    let across = 0; for (const [n, v] of views.entries()) for (const l of ['leftArm', 'rightArm'] as const) { if (v.wrists?.[l] || v.rig.still.includes(l)) continue; const [, e, h] = LIMB_JOINTS[l].map((j) => v.rig.joints[j]), w = wristOn(v.pixels, e, h); if (w.sure < 24) notes.push(`On "${v.pose ?? sideOf(v.yaw)}" it is not plain where the ${l === 'leftArm' ? 'left' : 'right'} hand begins.`); (v.wrists ??= {})[l] = { at: spot(w.at), wide: clean(w.wide * v.scale) }; if (!n) across = Math.max(across, w.wide); }
    const loose = views.flatMap((v) => (v.limbs ? Object.values(v.wrists ?? {}).map((w) => w.wide) : [])); if (loose.length) across = middle(loose); across ||= high * 0.1;
    for (const q of sheets.hands) for (const [i, name] of q.names.entries()) {
      const { id, pixels } = await cut(q.asset, q.first + i, `hand ${name}`), w = pixels.width, h = pixels.height, way = q.points[i] ?? 'up', from: Point = way === 'up' ? [w / 2, h - 1] : way === 'down' ? [w / 2, 0] : way === 'left' ? [w - 1, h / 2] : [0, h / 2], to: Point = [w - from[0], h - from[1]], at = wristOn(pixels, from, to, 0.05, 0.6);
      hands.push({ id: uid('pc'), name, for: 'hand', assetId: id, size: [w, h], yaw: 0, scale: clean(across / Math.max(8, at.wide)), at: spot(at.at), hand: q.hand, ...(TURNS[way] && { way: TURNS[way] }), rig: pieceRig(w, h) });
    }
    // One sheet, one size: a cuff that is drawn a little narrower does not make a larger hand.
    const one = middle(hands.map((p) => p.scale)); for (const p of hands) p.scale = clean(one * (sheets.hands.find((q) => q.names.includes(p.name))?.size ?? 1));
  }
  // Where there is a body without limbs, the whole drawing from that side has done its work.
  const kept = views.filter((v) => v.without || !views.some((x) => x.without && x.yaw === v.yaw && x.pose === v.pose)), plain = ({ pixels: _p, without: _w, ...v }: (typeof views)[number]): View => v;
  return { set: { id: uid('set'), name: sheets.name, views: kept.map(plain), pieces: [...heads.map(({ pixels: _p, ...h }) => h), ...limbs.map(({ pixels: _p, wrist: _w, ...h }) => h), ...hands] }, notes };
}

import type { Draft } from 'immer';
import { boxOf, drawings, matchPair, verdict, type Bend, type Matching, type Pair } from '../engine/between/bend.ts';
import type { Pin } from '../engine/between/match.ts';
import { cutOut, type Pixels } from '../engine/cutout.ts';
import { EASES, type Content, type Ease, type Layer, type Pose, type Project } from '../engine/types.ts';
import { hasBackdrop } from '../pose/rigging.ts';
import { AT, fail, findLayer, findScene, inLayer, json, SCENE, sec, tool, type Tool, type ToolHost } from './film-tools.ts';
import { S } from './schema.ts';

type Picture = Extract<Content, { type: 'image' }>;
const material = (p: Project, ref: string) => p.assets.find((x) => x.id === ref) ?? p.assets.find((x) => x.name.toLowerCase() === ref.toLowerCase()) ?? fail(`There is no material "${ref}".`);
const pictureOf = (l: Layer): Picture => (l.content.type === 'image' ? l.content : fail(`"${l.name}" is not a picture.`));
const pose = (p: Project, c: Picture, q: Pose) => { const a = p.assets.find((x) => x.id === q.assetId), w = a?.width ?? c.width, h = a?.height ?? c.height; return { box: boxOf(q), name: a?.name ?? q.assetId, on: ([x, y]: [number, number]): [number, number] => [Math.round(q.x - q.width / 2 + (x / w) * q.width), Math.round(q.y - q.height / 2 + (y / h) * q.height)], off: ([x, y]: [number, number]): [number, number] => [Math.round(((x - q.x + q.width / 2) / q.width) * w), Math.round(((y - q.y + q.height / 2) / q.height) * h)] }; };
/** Usually a change takes ten frames, or as much of the time between two drawings as leaves the first one standing for a moment. */
export const usual = (gap: number, fps: number) => Math.max(2, Math.min(Math.round(fps * 0.42), gap <= fps * 0.5 ? gap : Math.round(gap * 0.7)));

/** What there is to say about a change. */
const report = (p: Project, layer: Layer, c: Picture, from: Pose, to: Pose, b: Bend) => { const v = verdict(b), at = pose(p, c, to).off(b.spot); return { at: sec(to.frame + layer.start, p.fps), from: pose(p, c, from).name, to: pose(p, c, to).name, seconds: sec(Math.min(b.over, to.frame - from.frame), p.fps), jump: b.jump, result: v, ...(v !== 'clean' && { most_at: at, next: v === 'jumps' ? 'The two drawings are too unlike. Ask for one drawing halfway and bend in two steps, or let them just change.' : 'Look at it halfway. If a hand, a foot or a face jumps there, give a pin for it.' }) }; };

/** Bends the drawing before into a drawing, for each of the changes that are named. Several are matched at the same time. */
export async function bend(h: ToolHost, scene: string, layerId: string, changes: { frame: number; over?: number; ease?: Ease; hold?: number; pins?: Pin[] }[], label = 'Bend drawings') {
  const read = h.rigging ?? fail('Pictures cannot be read here.'), layer = findLayer(findScene(h.store.project, scene), layerId), c = pictureOf(layer), all = drawings(c), dots = new Map<string, Promise<Pixels>>(), known = new Map<string, Promise<Matching>>();
  const pixels = (id: string) => { if (!dots.has(id)) dots.set(id, read.pixels(id).then(({ data, width, height }) => ({ data, width, height }))); return dots.get(id)!; };
  // A cycle shows the same two drawings again and again: they are matched once.
  const match = (from: Pose, to: Pose, boxes: Pair['boxes'], pins: Pin[]) => { const key = JSON.stringify([from.assetId, to.assetId, boxes, pins]); let one = known.get(key); if (!one) known.set(key, (one = (async () => { const pair = { a: await pixels(from.assetId), b: await pixels(to.assetId), boxes, pins }; return h.match ? h.match(pair) : matchPair(pair); })())); return one; };
  const todo = changes.map((q) => { const i = all.findIndex((x) => x.frame === q.frame); return i > 0 ? { ...q, from: all[i - 1], to: all[i] } : fail('There is no drawing before this one.'); }), made: { to: Pose; from: Pose; bend: Bend }[] = [], queue = [...todo];
  const work = async () => { for (let q = queue.shift(); q; q = queue.shift()) {
    if (h.signal?.aborted) return; const old = q.to.bend?.from === q.from.assetId ? q.to.bend : undefined, boxes: Pair['boxes'] = [boxOf(q.from), boxOf(q.to)], pins = q.pins ?? old?.pins ?? [], over = q.over ?? old?.over ?? usual(q.to.frame - q.from.frame, h.store.project.fps), ease = q.ease ?? old?.ease ?? 'inOut', hold = q.hold ?? old?.hold ?? 2, same = old && JSON.stringify([old.boxes, old.pins]) === JSON.stringify([boxes, pins]);
    const found: Matching = same ? old : await match(q.from, q.to, boxes, pins);
    made.push({ from: q.from, to: q.to, bend: { over, ease, hold, swap: found.swap, pins, from: q.from.assetId, jump: found.jump, worst: found.worst, spot: found.spot, boxes, there: found.there, back: found.back } });
  } };
  const hands = await Promise.allSettled(Array.from({ length: Math.min(3, todo.length) }, work)), broken = hands.find((x) => x.status === 'rejected'); if (h.signal?.aborted) throw new Error('Stopped.'); if (broken) throw broken.reason;
  // Whatever was changed in the film meanwhile stays, and a drawing that has gone gets nothing.
  h.store.update(label, (d) => { const l = inLayer(d, scene, layerId).content; if (l.type === 'image') for (const m of made) { const q = l.poses?.find((x) => x.frame === m.to.frame && x.assetId === m.to.assetId); if (q) q.bend = m.bend as Draft<Bend>; } });
  return made.sort((a, b) => a.to.frame - b.to.frame).map((m) => report(h.store.project, layer, c, m.from, m.to, m.bend));
}

const POINT = S.list(S.num('Pixels'), '[x, y]');
export const betweenTools: Tool[] = [
  tool({
    name: 'cut_sheet', title: 'Cut a sheet into drawings', description: 'Cut one picture that holds several drawings side by side, such as four key poses on a sheet of 2 by 2, into single drawings on clear film. All come out in the same size, so they lie on each other as they did on the sheet. Give them to set_poses.',
    parameters: S.obj({ asset: S.str('Asset id or name of the sheet'), across: S.int('Drawings side by side. Default 2', 1, 8), down: S.int('Rows. Default 2', 1, 8), name: S.str('The drawings are called this, with 1, 2, 3 after it'), keep_backdrop: S.bool('Leave the backdrop. Default false. A sheet on clear film has none to take away'), color: S.color('The backdrop’s colour. Found by itself when left out') }, ['asset']),
    run: async (a, h) => {
      const m = material(h.store.project, a.asset); if (m.kind !== 'image') fail(`"${m.name}" is not a picture.`); if (!h.repaint) return fail('Pictures cannot be changed here.');
      const across = a.across ?? 2, down = a.down ?? 2, hex = /^#([0-9a-f]{6})$/i.exec(a.color ?? '')?.[1], color = hex && ([0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]), made = []; if (a.color && !color) fail('Give the colour as #rrggbb.');
      for (let i = 0; i < across * down; i++) {
        const one = await h.repaint(m.id, `${a.name ?? m.name} ${i + 1}`, (q) => { const edge = Math.round(Math.min(q.width / across, q.height / down) * 0.004), w = Math.floor(q.width / across), t = Math.floor(q.height / down); if (!a.keep_backdrop && hasBackdrop(q)) cutOut(q, color || undefined); return { x: (i % across) * w + edge, y: Math.floor(i / across) * t + edge, width: w - 2 * edge, height: t - 2 * edge }; });
        made.push({ asset: one.id, name: one.name, size: [one.width, one.height] });
      }
      return json({ drawings: made });
    },
  }),
  tool({
    name: 'bend_poses', title: 'Bend one drawing into the next', description: 'Let the drawings of a picture layer (see set_poses) grow out of each other: the two drawings are matched, the first is bent towards the second, limbs in arcs, and they change places halfway, where it shows least. So key poses are enough, and no drawings in between have to be generated. Costs nothing and takes a few seconds for each change. Good for the same figure in the same view: leaning, reaching, breathing, a head that tilts, a step. A new limb, a turned body or a very different face jumps halfway: result says "clean", "look" or "jumps", and most_at says where.',
    parameters: S.obj({
      scene: SCENE, layer: S.str('Layer name or id of the picture'),
      changes: S.list(S.obj({
        at: { ...AT, description: 'When the later drawing is up, as set_poses has it' }, seconds: S.num('How long the bending takes. It ends when the drawing is up. Default about 0.4', 0.04, 20), ease: S.one(EASES, 'Default inOut. "in" for a blow, "out" for a landing, "back" to go a little too far'), hold: S.int('Film frames that each step stays. Default 2, as drawn films do', 1, 6),
        pins: S.list(S.obj({ from: { ...POINT, description: 'A place on the drawing before, [x, y] in its pixels' }, to: { ...POINT, description: 'Where the same place is on the later drawing, in its pixels' } }, ['from', 'to']), 'For what moves far, such as a hand or a foot. A few are enough. An empty list takes them away'),
        off: S.bool('Do not bend here: the drawings just change'),
      }, ['at']), 'Leave out to bend all of them'),
    }, ['scene', 'layer']),
    run: async (a, h) => {
      const p = h.store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer), c = pictureOf(layer), all = drawings(c); if (all.length < 2) fail(`"${layer.name}" has one drawing only. Give it more with set_poses.`);
      const near = (at: number) => { const f = Math.round(at * p.fps) - layer.start, q = all.slice(1).reduce((x, y) => (Math.abs(y.frame - f) < Math.abs(x.frame - f) ? y : x)); return Math.abs(q.frame - f) <= 2 ? q : fail(`No drawing of "${layer.name}" takes over at ${at}. They do at ${all.slice(1).map((x) => sec(x.frame + layer.start, p.fps)).join(', ')}.`); };
      const asked = ((a.changes ?? all.slice(1).map((q) => ({ at: (q.frame + layer.start) / p.fps }))) as { at: number; seconds?: number; ease?: Ease; hold?: number; pins?: { from: number[]; to: number[] }[]; off?: boolean }[]).map((q) => ({ ...q, to: near(q.at) })), off = asked.filter((q) => q.off).map((q) => q.to.frame);
      if (off.length) h.store.update(`Stop bending ${layer.name}`, (d) => { const l = inLayer(d, s.id, layer.id).content; if (l.type === 'image') for (const q of l.poses ?? []) if (off.includes(q.frame)) delete q.bend; });
      const pair = (q: number[]): [number, number] => (q.length === 2 ? [q[0], q[1]] : fail('A place is [x, y].'));
      const done = await bend(h, s.id, layer.id, asked.filter((q) => !q.off).map((q) => { const from = all[all.indexOf(q.to) - 1]; return { frame: q.to.frame, over: q.seconds && Math.max(1, Math.round(q.seconds * p.fps)), ease: q.ease, hold: q.hold, pins: q.pins?.map((v) => ({ from: pose(p, c, from).on(pair(v.from)), to: pose(p, c, q.to).on(pair(v.to)) })) }; }), `Bend ${layer.name}`);
      return json({ bent: done, ...(off.length && { not_bent: off.length }) });
    },
  }),
];

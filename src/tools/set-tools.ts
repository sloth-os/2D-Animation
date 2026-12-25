import type { Draft } from 'immer';
import { newLayer } from '../engine/defaults.ts';
import { JOINTS, LIMBS, type Joint, type Point } from '../engine/rig/bones.ts';
import { MOODS } from '../engine/rig/look.ts';
import { ACTS } from '../engine/rig/move.ts';
import type { CastSet } from '../engine/rig/set.ts';
import type { Project } from '../engine/types.ts';
import { makeSet, SIDES, sideOf, type Side } from '../pose/setting.ts';
import { fail, findScene, insert, json, PLACE, SCENE, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), camel = (s: string) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());
const picture = (p: Project, ref: string) => { const m = p.assets.find((x) => x.id === ref) ?? p.assets.find((x) => x.name.toLowerCase() === String(ref).toLowerCase()) ?? fail(`There is no material "${ref}".`); return m.kind === 'image' ? m : fail(`"${m.name}" is not a picture.`); };
export const findSet = (p: Project, ref: string): CastSet => p.sets?.find((s) => s.id === ref || s.name.toLowerCase() === String(ref).toLowerCase()) ?? fail(p.sets?.length ? `There is no set "${ref}". There are: ${p.sets.map((s) => `"${s.name}"`).join(', ')}.` : 'This film has no character set yet. Make one with make_set.');
/** What a set holds, for people and agents. */
export const describeSet = (s: CastSet) => ({ id: s.id, name: s.name, views: [...new Set(s.views.map((v) => v.pose ?? sideOf(v.yaw)))], heads: [...new Set(s.pieces.filter((q) => q.for === 'head').map((q) => q.name))], hands: s.pieces.filter((q) => q.for === 'hand').map((q) => q.name) });
const SEEN = S.one(Object.keys(SIDES), 'From which side it is drawn. quarter is three-quarters from the front, quarter_back three-quarters from behind'), FACING = S.one(['left', 'right'], 'To which side of the picture it is turned. Default left'), NAMES = 'In the order they are read: row by row, from left to right';

export const setTools: Tool[] = [
  tool({
    name: 'make_set', title: 'Make a character set', description: `Turn a few sheets of drawings of one character into a set that plays any number of scenes: whole views from several sides, heads with different faces, and hands. The sheets are cut apart, one skeleton is fitted to every view, and heads and hands are made to fit. It costs nothing. Then place_set puts the character into a scene, and direct_puppet turns it, and changes its head and hands. Views from the left serve the right in the mirror. Sheets that work: every drawing apart from the others on one flat bright backdrop. Views: the same standing pose, same height, arms a little away from the body, empty hands: front, quarter and side at least; for sitting one with pose "sit". Best of all are bodies drawn without arms and legs, and the limbs by themselves, as in a jointed paper puppet: then nothing has to be cut loose, and what an arm covered is there when it is raised. The first view is still a whole one: it tells how long the limbs are. Heads: with the collar, cut off there, all of one size; one named "plain" for each side. Name the others after moods where they fit (${Object.keys(MOODS).join(', ')}), so that act_face picks them. Hands: with the cuff. Names that acts pick by themselves: open for waving, point, fist.`,
    parameters: S.obj({
      name: S.str('Name of the character'),
      views: S.list(S.obj({ asset: S.str('Sheet: asset id or name'), figure: S.int(`Which drawing. ${NAMES}`, 1, 60), seen: SEEN, facing: FACING, pose: S.str('For a view that is no plain standing: walk, sit, or an act or word of your own'), without: S.one(['limbs', 'arms'], 'The body is drawn without arms and legs, or without arms. Then it plays with the limbs of the set'), joints: S.obj(Object.fromEntries(JOINTS.map((j) => [snake(j), S.list(S.num(), '[x, y] in pixels of the drawing once it is cut out')]))), not_moved: S.list(S.one(LIMBS.map(snake))) }, ['asset', 'figure', 'seen']), 'The first one stands and is seen from the front', 1),
      heads: S.list(S.obj({ asset: S.str(), seen: SEEN, facing: FACING, first: S.int('Number of the first of these drawings on the sheet. Default 1', 1, 60), names: S.list(S.str(), NAMES, 1), eyes: S.list(S.obj({ x: S.num(), y: S.num(), size: S.num('From the middle to the rim', 0.5) }, ['x', 'y', 'size']), 'Eyes of the plain head in pixels of its cut-out drawing, when it blinks in the wrong place. Empty: it never blinks') }, ['asset', 'seen', 'names'])),
      limbs: S.list(S.obj({ asset: S.str(), first: S.int('Default 1', 1, 60), limb: S.one(['arm', 'leg']), seen: S.list(S.one(Object.keys(SIDES)), `The side each is drawn from: front, side, back. ${NAMES}`, 1), facing: FACING, size: S.num('Make them larger or smaller than they were fitted. Default 1', 0.2, 5) }, ['asset', 'limb', 'seen']), 'The left arm and a leg by themselves, hanging straight down. The right ones are their mirror image'),
      hands: S.list(S.obj({ asset: S.str(), first: S.int('Default 1', 1, 60), names: S.list(S.str(), NAMES, 1), hand: S.one(['left', 'right'], 'Which hand of the character they are, seen as when it faces us. Default right'), points: S.list(S.one(['up', 'down', 'left', 'right']), 'Where the fingers of each point. Default up'), size: S.num('Make them larger or smaller than they were fitted. Default 1', 0.2, 5) }, ['asset', 'names'])),
    }, ['name', 'views']),
    run: async (a, h) => {
      const p = h.store.project, rigging = h.rigging ?? fail('Pictures cannot be read here.'), repaint = h.repaint ?? fail('Pictures cannot be changed here.'); if (p.sets?.some((s) => s.name.toLowerCase() === a.name.toLowerCase())) fail(`There is a set "${a.name}" already.`);
      const side = (q: any) => ({ seen: q.seen as Side, facing: (q.facing ?? 'left') as 'left' | 'right' }), { set, notes } = await makeSet({ rigging, repaint: (id, name, change) => repaint(id, name, change) }, {
        name: a.name, views: a.views.map((q: any) => ({ asset: picture(p, q.asset).id, figure: q.figure, ...side(q), ...(q.pose && { pose: q.pose }), ...(q.without && { without: q.without }), ...(q.joints && { joints: Object.fromEntries(Object.entries(q.joints).filter(([, v]) => v).map(([j, v]) => [camel(j), v as Point])) as Partial<Record<Joint, Point>> }), ...(q.not_moved && { still: q.not_moved.map(camel) }) })),
        limbs: (a.limbs ?? []).map((q: any) => ({ asset: picture(p, q.asset).id, first: q.first ?? 1, limb: q.limb, seen: q.seen, facing: q.facing ?? 'left', ...(q.size && { size: q.size }) })),
        heads: (a.heads ?? []).map((q: any) => ({ asset: picture(p, q.asset).id, first: q.first ?? 1, ...side(q), names: q.names, ...(q.eyes && { eyes: q.eyes.map((e: any) => ({ at: [e.x, e.y] as Point, size: e.size })) }) })), hands: (a.hands ?? []).map((q: any) => ({ asset: picture(p, q.asset).id, first: q.first ?? 1, names: q.names, hand: q.hand ?? 'right', points: q.points ?? [], ...(q.size && { size: q.size }) })),
      }).catch((e: Error) => fail(e.message));
      h.store.update(`Make a set of ${a.name}`, (d) => { (d.sets ??= []).push(set as Draft<CastSet>); }); return json({ ...describeSet(set), ...(notes.length && { look_at: notes }), next: 'place_set puts it into a scene.' });
    },
  }),
  tool({
    name: 'place_set', title: 'Place a character set', description: 'Put a character that was made with make_set into a scene, as a puppet that can turn round and change its head and hands. Direct it with direct_puppet and act_face. The same set can be placed as often as you like, and costs nothing.',
    parameters: S.obj({ scene: SCENE, set: S.str('Name or id'), facing: S.str('front, left, right, away, half_left, half_right, or degrees. Default half_left'), act: S.str(`What it does first: ${ACTS.join(', ')}. Default breathe`), pose: S.str('A pose that has views of its own, such as sit'), ...PLACE, y: S.num('The ground under its feet, in pixels from the top edge. Default near the bottom'), height: S.num('How tall it stands, in pixels of the film', 10, 20000) }, ['scene', 'set']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), set = findSet(p, a.set), v = set.views[0], high = a.height ?? Math.round(p.height * 0.62), k = high / v.ground[1], act = a.act ?? 'breathe'; if (!(ACTS as readonly string[]).includes(act) && !p.motions?.some((m) => m.id === act)) fail(`There is no act "${act}".`); if (a.pose && !set.views.some((q) => q.pose === a.pose)) fail(`"${set.name}" has no pose "${a.pose}".`);
      const layer = newLayer(set.name, { type: 'puppet', assetId: v.assetId, width: Math.round(v.rig.size[0] * k), height: Math.round(v.rig.size[1] * k), rig: structuredClone(v.rig), acts: [{ frame: 0, act, strength: 1, speed: 1 }], poses: [], life: 1, hold: 2, set: set.id, turns: [{ frame: 0, over: 0, yaw: yawFrom(a.facing ?? 'half_left') }], ...(a.pose && { wears: [{ frame: 0, over: 0, head: null, turn: 0, left: null, right: null, pose: a.pose }] }) }, a.x ?? p.width / 2, (a.y ?? Math.round(p.height * 0.92)) - (v.ground[1] - v.rig.size[1] / 2) * k * (a.scale ?? 1));
      return insert(store, s.id, layer, a, `Place ${set.name}`);
    },
  }),
];
const WAYS: Record<string, number> = { front: 0, left: -90, right: 90, away: 180, half_left: -45, half_right: 45, half_away_left: -135, half_away_right: 135 };
/** A way to face, in words or degrees. */
export function yawFrom(v: string | number): number { const n = WAYS[String(v)] ?? Number(v); return Number.isFinite(n) ? ((((n + 180) % 360) + 360) % 360) - 180 || 0 : fail(`"${v}" is no way to face. Use ${Object.keys(WAYS).join(', ')}, or degrees.`); }

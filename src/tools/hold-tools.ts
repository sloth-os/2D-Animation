import type { Draft } from 'immer';
import { setKey } from '../engine/anim.ts';
import { byMouth, canHold, CARRIES, freeHand, HANGS, holderOf, putHold, shortArms, usual, type Held } from '../engine/hold.ts';
import type { Limb, Point } from '../engine/rig/bones.ts';
import type { Puppet } from '../engine/rig/puppet.ts';
import { AT, fail, findLayer, findScene, inLayer, json, SCENE, sec, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

const SPOTS: Record<string, Point> = { middle: [0.5, 0.5], top: [0.5, 0.04], bottom: [0.5, 0.94], left: [0.06, 0.5], right: [0.94, 0.5] };

export const holdTools: Tool[] = [
  tool({
    name: 'hold_object', title: 'Put something into a hand', description: `Let anybody hold any layer: characters of the cast, puppets and character sets take a prop, a picture, a drawing, even another figure. The arm reaches for it, takes it, carries it along as the figure walks and turns, passes it on and puts it down, and no new drawing is needed. Until it is first taken, the object lies where its own x and y are. Each cue says who has it from that moment on. The hand comes and goes for \`takes\` seconds before and after. Ways to hold: low hangs down, front is before the body, out is held out to somebody, high is raised, mouth is for eating and drinking. Give several cues for the same hand to move it, as from front to mouth and back. Everybody bends down for what lies low, on the ground before the feet, and four-legged animals and the rooster take things in the mouth; for picking up from the ground give takes 0.7 or more. The arm without the object goes on acting. Things that are out of reach are named in the answer: move the figure or the object closer.`,
    parameters: S.obj({
      scene: SCENE, layer: S.str('The object: layer name or id'),
      cues: S.list(S.obj({ at: AT, by: S.str('Who has it from now on: layer name or id of a character or puppet. "nobody" puts it down'), hand: S.one(['left', 'right', 'both'], 'Its own left or right hand, or both. By default the free hand that is seen best'), way: S.one([...CARRIES], 'Default front, and low for what hangs'), takes: S.num('Seconds. Default 0.4', 0, 20), to_x: S.num('With "nobody": where it is put, in pixels. By default where it lay'), to_y: S.num(), fingers: S.str('A hand of the set, such as fist, grip or offer. It is picked by default. offer carries the object on top') }, ['at', 'by']), 'In time order', 1),
      grip: S.str('Where it is held: middle, top, bottom, left, right, or "0.9, 0.5" for parts of its width and height'), turns: S.one([...HANGS], 'level stays as it stands, as a cup does. swing hangs down and swings, as a lantern does. hand turns with the hand, as a stick does'), replace: S.bool('Forget the earlier cues first. Default true'),
    }, ['scene', 'layer', 'cues']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), item = findLayer(s, a.layer), fps = p.fps, base = item.held ?? usual(item), grip = a.grip ? SPOTS[a.grip.trim().toLowerCase()] ?? spot(a.grip) : base.grip, turn = a.turns ?? base.turn, both = usual(item).both;
      const cues = [...a.cues].sort((x: any, y: any) => x.at - y.at).map((q: any) => { const none = /^(nobody|none|no one)$/i.test(q.by), by = none ? null : findLayer(s, q.by), able: boolean = !by || canHold(by); if (by && !able) fail(`"${by.name}" is no figure. Characters of the cast and figures with a skeleton hold things: see place_character, rig_picture and place_set.`); if (by?.id === item.id) fail('Nothing holds itself.'); if (by?.held && holderOf(s, by, Math.round(q.at * fps))?.id === item.id) fail(`"${item.name}" holds "${by.name}" then.`); if (by && q.fingers) { if (by.content.type !== 'puppet') fail(`"${by.name}" is drawn in code and has one hand for everything. Leave fingers out.`); const c = by.content as { set?: string }, set = p.sets?.find((x) => x.id === c.set); if (!set?.pieces.some((x) => x.for === 'hand' && x.name === q.fingers)) fail(`"${by.name}" has no hand "${q.fingers}".`); } return { ...q, by, frame: Math.round(q.at * fps) }; });
      store.update(cues.some((q) => q.by) ? `Hold ${item.name}` : `Put down ${item.name}`, (d) => {
        const l = inLayer(d, s.id, item.id), held: Draft<Held> = { grip: [...grip] as Point, turn, keys: a.replace === false ? l.held?.keys ?? [] : [] };
        for (const q of cues) {
          const before = [...held.keys].reverse().find((k) => k.frame <= q.frame), same = q.by && before?.by === q.by.id ? before : undefined, hand = q.by && byMouth(p, q.by) ? 'right' : q.hand ?? (q.by ? same?.hand ?? (both ? 'both' : freeHand(p, s, q.by, q.frame, item.id, q.way ?? (turn === 'swing' ? 'low' : 'front'))) : 'right');
          const stiff = q.by?.content.type === 'puppet' && !q.by.content.set ? (hand === 'both' ? ['left', 'right'] : [hand]).filter((x) => (q.by.content as Puppet).rig.still.includes(`${x}Arm` as Limb)) : []; if (stiff.length) fail(`The ${stiff.join(' and the ')} arm of "${q.by.name}" does not move, so it cannot hold anything. Use the other hand, or let it move with adjust_rig.`);
          putHold(held.keys, { frame: q.frame, over: Math.round((q.takes ?? 0.4) * fps), by: q.by?.id ?? null, hand, way: q.way ?? (turn === 'swing' ? 'low' : 'front'), ...(q.fingers && { fingers: q.fingers }) });
          if (!q.by) for (const [axis, v] of [['x', q.to_x], ['y', q.to_y]] as const) if (v != null) { const t = l.transform[axis]; if (!t.keys.length) setKey(t, 0, t.value, 'hold'); for (const k of t.keys) if (k.frame < q.frame) k.ease = 'hold'; setKey(t, q.frame, v, 'hold'); }
        }
        l.held = held;
      });
      const now = findScene(store.project, s.id), mine = now.layers.find((l) => l.id === item.id)!, late = cues.find((q) => q.frame >= s.duration), warnings = [...shortArms(store.project, now, mine).map((q) => `At ${sec(q.frame, fps)}s the hand of "${q.who}" is ${q.by} pixels short of it.`), ...(late ? [`The cue at ${late.at}s is after the scene ends (${sec(s.duration, fps)}s).`] : [])];
      return json({ holds: mine.held!.keys.map((k) => ({ at: sec(k.frame, fps), by: k.by ? now.layers.find((l) => l.id === k.by)?.name : 'nobody', ...(k.by && { hand: byMouth(p, now.layers.find((l) => l.id === k.by) ?? mine) ? 'mouth' : k.hand, way: k.way }) })), ...(warnings.length && { warnings }) });
    },
  }),
];
function spot(v: string): Point { const n = v.split(/[ ,]+/).filter(Boolean).map(Number); return n.length === 2 && n.every((x) => Number.isFinite(x) && x >= -1 && x <= 2) ? [n[0], n[1]] : fail(`"${v}" is no place to hold it. Use ${Object.keys(SPOTS).join(', ')}, or two numbers from 0 to 1.`); }

import type { Draft } from 'immer';
import { HOLDS, ITEM_COLORS, ITEMS, type Item, type ItemKey } from '../engine/cel/items.ts';
import { FORMS, KINDS, PARTS, type Power } from '../engine/cel/powers.ts';
import { cleanSpace } from '../engine/space/clean.ts';
import type { Space } from '../engine/space/index.ts';
import type { Project } from '../engine/types.ts';
import { fightLayer, keepSounds, secs, tick, whoIs } from './action-tools.ts';
import { fail, findScene, inLayer, json, SCENE, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

type Any = Record<string, any>;
const LAYER = S.str('Name or id of the action layer. Can be left out when the scene has one'), PLACE3 = (d: string) => S.list(S.num(), `${d}: metres to the right, up, and towards the viewer`, 3);
const POWER = S.obj({
  at: S.num('Seconds into the layer', 0), seconds: S.num('How long it comes out. A bolt and a burst are short, 0.3', 0.05, 600), kind: S.one(KINDS, 'What it is. paper is a swarm of folded paper birds'),
  form: S.one(FORMS, 'bolt: flies to the other one and breaks there. stream: a steady jet. burst: in all directions. swirl: round whoever commands it. rise: up from the ground. wave: along the ground to the other one. shield: a wheel before them. trail: follows a hand or foot, for a burning fist. drift: everywhere in the air, for snow, petals, leaves and sparks'),
  who: S.str('Who commands it, by name. Left out, it comes from a place'), from: S.one(PARTS, 'From which part of the body. Default right_hand'), to: S.str('Whom it is meant for, by name'), place: PLACE3('Where it comes from, without who'), goal: PLACE3('Where it goes, without to'),
  size: S.num('1 is as large as two hands, 2 as a person, 4 fills a room', 0.1, 12), much: S.num('How much of it. Default 1', 0.1, 5), color: { type: 'string' as const, pattern: '^#[0-9a-fA-F]{6}$' }, again: S.int('Another number draws it differently', 0, 1e6),
}, ['at', 'kind', 'form']);
const powerOf = (c: Space, a: Any, id: string, n: number): Power => { const who = a.who && whoIs(c, a.who).id, to = a.to && whoIs(c, a.to).id; if (!who && !a.place && a.form !== 'drift') fail(`Say who commands the ${a.kind}, or from which place it comes.`); if (['trail'].includes(a.form) && !who) fail('A trail needs somebody to follow: say who.'); return { id, frame: tick(a.at), long: Math.max(1, tick(a.seconds ?? (a.form === 'bolt' || a.form === 'burst' ? 0.3 : a.form === 'drift' ? 6 : 1))), kind: a.kind, form: a.form, ...(who && { who }), ...(a.from && { part: a.from }), ...(to && { to }), ...(a.place && { at: a.place }), ...(a.goal && { goal: a.goal }), size: a.size ?? 1, much: a.much ?? 1, ...(a.color && { color: a.color }), seed: a.again ?? n }; };
const ITEM = S.obj({
  name: S.str('What it is called. One with the same name is changed'), kind: S.one(ITEMS), color: S.str('#rrggbb'), trim: S.str('The second colour, #rrggbb: string, ribbon, berries'), size: S.num('1 is as usual', 0.1, 10), from: S.num('Seconds from when on it is there', 0), until: S.num('Seconds until when', 0),
  where: S.list(S.obj({ at: S.num('Seconds from when on this holds. For a throw: when it is caught', 0), who: S.str('Who holds it, by name'), hand: S.one(HOLDS, 'Where: in the right or left hand, in both, on the back or on the head'), place: PLACE3('Or where it lies'), turn: S.num('Degrees, when it lies'), flies: S.num('It is thrown there and flies for so many seconds', 0.04, 40), high: S.num('How high above the straight way it flies, in metres. Default 0.5', -20, 50), spins: S.num('How often it turns over on the way. Default 1', -50, 50) }, ['at']), 'Where it is, one after the other. The arms hold it by themselves', 1),
}, ['name']);
const keyOf = (c: Space, k: Any): ItemKey => { if (!k.who && !k.place) fail('Say who holds it or where it lies.'); return { frame: tick(k.at), ...(k.who ? { who: whoIs(c, k.who).id, hand: k.hand ?? 'right' } : { at: k.place }), ...(k.turn != null && { turn: k.turn }), ...(k.flies != null && { over: Math.max(1, tick(k.flies)) }), ...(k.high != null && { arc: k.high }), ...(k.spins != null && { spins: k.spins }) }; };
const told = (c: Space) => ({ ...(c.powers?.length && { powers: c.powers.map((q) => ({ id: q.id, at: secs(q.frame), seconds: secs(q.long), kind: q.kind, form: q.form, ...(q.who && { who: c.fighters.find((f) => f.id === q.who)?.name }), ...(q.to && { to: c.fighters.find((f) => f.id === q.to)?.name }), size: q.size })) }), ...(c.items?.length && { things: c.items.map((q) => ({ id: q.id, name: q.name, kind: q.kind, where: q.keys.map((k) => ({ at: secs(k.frame), ...(k.who ? { who: c.fighters.find((f) => f.id === k.who)?.name, hand: k.hand } : { place: k.at }), ...(k.over && { flies: secs(k.over) }) })) })) }) });

export const powerTools: Tool[] = [
  tool({
    name: 'command_powers', title: 'Fire, water and light', description: 'Let somebody in an action layer command fire, water, smoke, ink, light, lightning, wind, stone, a swarm of paper birds, leaves or petals, or fill the air of the place with snow, leaves, petals or sparks. It is drawn like the effects of a hand drawn film, flat and with clean shapes, goes behind and before people, and fire and light shine on them. Time it with the movements: a bolt fits the movement throw at the same second, a trail fits a blow, a shield fits block. Look with render_frame.',
    parameters: S.obj({ scene: SCENE, layer: LAYER, add: S.list(POWER), change: S.list(S.obj({ id: S.str(), ...(POWER as Any).properties }, ['id'])), remove: S.list(S.str(), 'Ids'), sounds: S.bool('Put their sounds on the timeline too. Default true') }, ['scene']),
    run: (a, { store }) => {
      const s = findScene(store.project, a.scene), l = fightLayer(s, a.layer), c = JSON.parse(JSON.stringify(l.content)) as Space; let all = c.powers ?? [];
      for (const id of a.remove ?? []) { if (!all.some((q) => q.id === id)) fail(`There is no power "${id}".`); all = all.filter((q) => q.id !== id); }
      for (const x of a.change ?? []) { const i = all.findIndex((q) => q.id === x.id); if (i < 0) fail(`There is no power "${x.id}".`); const o = all[i], name = (id?: string) => c.fighters.find((f) => f.id === id)?.name; all[i] = powerOf(c, { at: secs(o.frame), seconds: secs(o.long), kind: o.kind, form: o.form, who: name(o.who), from: o.part, to: name(o.to), place: o.at, goal: o.goal, size: o.size, much: o.much, color: o.color, again: o.seed, ...x }, o.id, o.seed); }
      for (const x of a.add ?? []) { let n = all.length + 1; while (all.some((q) => q.id === `w${n}`)) n++; all.push(powerOf(c, x, `w${n}`, n)); }
      c.powers = all; const clean = cleanSpace(c, c.width, c.height); store.update('Fire, water and light', (d: Draft<Project>) => { inLayer(d, s.id, l.id).content = clean as Draft<Space>; }); const heard = keepSounds(store, s.id, l.id, a.sounds); return json({ layer: l.name, ...told(clean), ...(heard != null && { sounds: heard }) });
    },
  }),
  tool({
    name: 'give_things', title: 'Put things into hands', description: 'Let people in an action layer hold, hand over, throw, catch, carry and put down things: a parcel, a letter, a cake, a cup, a lantern, an umbrella, a book, a ball, a basket, bread, a flower or a fan. Say where each thing is from which second on; with flies it is thrown there and caught at that second. Arms hold it by themselves.',
    parameters: S.obj({ scene: SCENE, layer: LAYER, things: S.list(ITEM), remove: S.list(S.str(), 'Names or ids') }, ['scene']),
    run: (a, { store }) => {
      const s = findScene(store.project, a.scene), l = fightLayer(s, a.layer), c = JSON.parse(JSON.stringify(l.content)) as Space, is = (q: Item, r: string) => q.id === r || q.name.toLowerCase() === r.trim().toLowerCase(); let all = c.items ?? [];
      for (const r of a.remove ?? []) { if (!all.some((q) => is(q, r))) fail(`There is no thing "${r}".`); all = all.filter((q) => !is(q, r)); }
      for (const x of a.things ?? []) { const i = all.findIndex((q) => is(q, x.name)), o = all[i], kind = x.kind ?? o?.kind ?? fail(`Say what kind of thing "${x.name}" is.`); if (!o && !x.where) fail(`Say where "${x.name}" is.`); let n = all.length + 1; while (all.some((q) => q.id === `i${n}`)) n++; const made: Item = { id: o?.id ?? `i${n}`, name: o?.name ?? x.name, kind, color: x.color ?? o?.color ?? ITEM_COLORS[kind as Item['kind']][0], trim: x.trim ?? o?.trim ?? ITEM_COLORS[kind as Item['kind']][1], size: x.size ?? o?.size ?? 1, keys: x.where ? x.where.map((k: Any) => keyOf(c, k)) : o!.keys, ...((x.from ?? o?.from) != null && { from: x.from != null ? tick(x.from) : o!.from }), ...((x.until ?? o?.until) != null && { until: x.until != null ? tick(x.until) : o!.until }) }; if (o) all[i] = made; else all.push(made); }
      c.items = all; const clean = cleanSpace(c, c.width, c.height); store.update('Put things into hands', (d: Draft<Project>) => { inLayer(d, s.id, l.id).content = clean as Draft<Space>; }); return json({ layer: l.name, ...told(clean) });
    },
  }),
];

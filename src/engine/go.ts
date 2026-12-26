import type { Draft } from 'immer';
import { sample, setKey } from './anim.ts';
import { characterBounds } from './character.ts';
import { DEFAULT_LOOK } from './defaults.ts';
import { canHold, strain, type HoldKey } from './hold.ts';
import { apply, contentBox, localMatrix } from './render.ts';
import { dist, tall } from './rig/bones.ts';
import type { Puppet } from './rig/puppet.ts';
import { turnFrom } from './rig/set.ts';
import type { Action, Layer, Project, Scene } from './types.ts';

/**
 * Figures that walk up to a thing by themselves. Where one has to stand is found by trying: near enough that its hands reach without a deep
 * bend, and not on top of the thing. Then it gets an ordinary walk, with keys, acts and turns like any other, so that everything can be
 * changed by hand afterwards.
 */

/** Turns a figure that is drawn from one side around at a frame, with a hold key on its horizontal scale. */
export function face(layer: Draft<Layer>, base: 'left' | 'right', facing: 'left' | 'right', frame: number) {
  const x = layer.transform.scaleX, size = Math.abs(sample(x, frame)) || 1;
  if (!x.keys.length) setKey(x, layer.start, x.value, 'hold');
  for (const k of x.keys) if (k.frame < frame) k.ease = 'hold';
  setKey(x, frame, facing === base ? size : -size, 'hold');
}
/** The way a puppet walks: how far it gets in a second at its usual pace, in pixels of the film. */
export function pace(c: Puppet, act: string, scale: number) { const J = c.rig.joints, leg = (dist(J.leftHip, J.leftFoot) + dist(J.rightHip, J.rightFoot)) / 2, run = act === 'run', k = (c.width / c.rig.size[0]) * scale; return Math.max(20, Math.min(leg, tall(c.rig) * 0.5) * k * (run ? (0.62 * 1.45) / 0.4 : (0.42 * 0.95) / 0.6)); }
/** The same for anybody who can hold things. A character of the library takes steps as long as its legs. */
function paceOf(project: Project, l: Layer, act: 'walk' | 'run', frame: number) {
  const scale = Math.abs(sample(l.transform.scaleX, frame)) || 1; if (l.content.type === 'puppet') return pace(l.content as Puppet, act, scale);
  const id = l.content.type === 'character' ? l.content.characterId : '', look = project.characters.find((c) => c.id === id)?.look ?? DEFAULT_LOOK; return Math.max(20, (characterBounds(look).height / 400) * scale * (act === 'run' ? 400 : 200));
}
const put = <T extends { frame: number }>(list: T[], item: T) => { const i = list.findIndex((q) => q.frame >= item.frame); if (i < 0) list.push(item); else list.splice(i, list[i].frame === item.frame ? 1 : 0, item); };
/** The way a figure is drawn that has to be flipped to look the other way: 1 right, -1 left. A set turns by itself, and what looks at us needs no turn. */
const drawnTo = (c: Layer['content']) => (c.type === 'character' ? (c.facing === 'right' ? 1 : -1) : c.type !== 'puppet' || c.set || c.rig.facing === 'front' ? 0 : c.rig.facing === 'right' ? 1 : -1);

/** Sends a figure on its way, and lets it look at the thing when it is there. Later keys at the old place come along. */
export function sendTo(layer: Draft<Layer>, { x, from: sets, to, act, speed, way: looks }: Way, fps: number) {
  let from = sets; const t = layer.transform.x, was = sample(t, from), own = (f: number) => Math.max(0, f - layer.start), c = layer.content, goes = Math.sign(x - was) || looks;
  if (Math.abs(x - was) > 0.5) {
    const stays = sample(t, to); let same = true; t.keys = t.keys.filter((k) => k.frame <= from || k.frame > to); for (const k of t.keys) if (k.frame > to && (same &&= Math.abs(k.value - stays) < 0.5)) k.value = x;
    setKey(t, from, was, 'linear'); setKey(t, to, x, 'linear');
    // What it was told to do on the way, it does when it is there.
    if (c.type === 'puppet') { const told = c.acts.filter((a) => a.frame > own(from) && a.frame <= own(to) && a.act !== 'walk' && a.act !== 'run').at(-1); c.acts = c.acts.filter((a) => a.frame < own(from) || a.frame > own(to)); if (!c.acts.length && own(from)) c.acts.push({ frame: 0, act: 'breathe', strength: 1, speed: 1 }); put(c.acts, { frame: own(from), act, strength: 1, speed }); put(c.acts, told ? { ...told, frame: own(to) } : { frame: own(to), act: 'breathe', strength: 1, speed: 1 }); }
    else if (c.type === 'character') { const told = c.actions.filter((a) => a.frame > from && a.frame <= to && a.action !== 'walk' && a.action !== 'run').at(-1); c.actions = c.actions.filter((a) => a.frame < from || a.frame > to); if (!c.actions.length && from) c.actions.push({ frame: 0, action: 'idle' }); put(c.actions, { frame: from, action: act as Action }); put(c.actions, { frame: to, action: told?.action ?? 'idle' }); }
  } else from = to;
  if (c.type === 'puppet') {
    if (c.set) { const p = c as unknown as Puppet; p.turns = (p.turns ?? []).filter((k) => !k.frame || k.frame < own(from) || k.frame > own(to)); if (from < to) { turnFrom(p, own(from), goes * 90, Math.round(fps * 0.3)); turnFrom(p, own(to), looks * 45, Math.round(fps * 0.35)); } else turnFrom(p, own(to), looks * 45, Math.round(fps * 0.35)); }
  }
  const drawn = drawnTo(c as Layer['content']); if (drawn) for (const [f, way] of [[from, goes], [to, looks]] as const) if (Math.sign(sample(layer.transform.scaleX, f)) * drawn !== way) turn(layer, drawn, way, f);
}
/** Turns it round, and lets it stay so until it is turned by another key. */
function turn(layer: Draft<Layer>, drawn: number, way: number, frame: number) { const t = layer.transform.scaleX, was = sample(t, frame); face(layer, drawn > 0 ? 'right' : 'left', way > 0 ? 'right' : 'left', frame); const now = sample(t, frame); for (const k of t.keys) if (k.frame > frame) { if (Math.abs(k.value - was) > 0.001) break; k.value = now; } }

/** The scene with a figure that stands still at a place and looks one way. Nothing of the film is changed. */
function standing(scene: Scene, who: Layer, x: number, way: number): Scene {
  const c = who.content, size = Math.abs(sample(who.transform.scaleX, 0)) || 1, drawn = drawnTo(c);
  const content = c.type === 'puppet' ? { ...c, acts: [{ frame: 0, act: 'still', strength: 1, speed: 1 }], ...(c.set && { turns: [{ frame: 0, over: 0, yaw: way * 45 }] }) } : c.type === 'character' ? { ...c, actions: [{ frame: 0, action: 'idle' as const }] } : c;
  const copy = { ...who, content, transform: { ...who.transform, x: { value: x, keys: [] }, ...(drawn && { scaleX: { value: size * drawn * way, keys: [] } }) } } as Layer; return { ...scene, layers: scene.layers.map((l) => (l.id === who.id ? copy : l)) };
}

export interface Way { who: Layer; /** Where it has to stand, and which way it looks: 1 is right. */ x: number; way: number; from: number; to: number; act: 'walk' | 'run'; speed: number; /** The frame at which the thing can change hands. It is later than asked for when there is no time to get there. */ at: number; /** How far the hands still are from it. */ short: number; /** It stands well already. */ there: boolean }
/** Works out how a figure gets to a thing for one of its keys. `goes` says whether the one who takes it comes, or the one who has it. */
export function wayTo(project: Project, scene: Scene, item: Layer, key: HoldKey, goes: 'taker' | 'giver'): Way | null {
  const keys = item.held?.keys ?? [], i = keys.indexOf(key), prev = keys[i - 1], find = (id?: string | null) => { const l = id ? scene.layers.find((q) => q.id === id) : undefined; return canHold(l) ? l : undefined; }, taker = find(key.by), giver = find(prev?.by), who = goes === 'taker' && taker ? taker : giver ?? taker; if (!who || taker === giver) return null;
  const other = who === taker ? giver : taker, fps = project.fps, at = key.frame, box = contentBox(project, item, at), spot = other ? sample(other.transform.x, at) : apply(localMatrix(item, at), box ? box.x + box.width / 2 : 0, box ? box.y + box.height / 2 : 0)[0], here = sample(who.transform.x, at), way = Math.sign(spot - here) || 1;
  const size = contentBox(project, who, at), high = (size?.height ?? 400) * Math.abs(sample(who.transform.scaleY, at)), effort = (s: Scene) => [who, ...(other ? [other] : [])].map((l) => strain(project, s, s.layers.find((q) => q.id === l.id)!, item, at)).reduce((a, b) => ({ short: Math.max(a.short, b.short), down: Math.max(a.down, b.down) })), enough = project.height * 0.01;
  // It tries places from close to far. Of those from which it reaches, it takes one that is neither at its toes nor at the full length of its arms.
  const tries = Array.from({ length: 16 }, (_, n) => { const off = high * (0.08 + n * 0.055); return { off, ...effort(standing(scene, who, spot - way * off, way)) }; }), least = Math.min(...tries.map((q) => q.short)), good = tries.filter((q) => q.short <= Math.max(enough, least + 2)), far = Math.max(...good.map((q) => q.off)), like = Math.max(far * 0.8, high * 0.16), best = good.reduce((a, b) => (Math.abs(b.off - like) < Math.abs(a.off - like) ? b : a));
  const now = effort(standing(scene, who, here, way)), there = now.short <= Math.max(enough, best.short + 2) && Math.abs(spot - here) >= Math.min(best.off, high * 0.12) && Math.abs(spot - here) <= Math.max(far * 0.9, best.off), x = there ? here : Math.round(spot - way * best.off);
  // It sets out when its last way is behind it and its hands are done. It walks if there is time, and runs if there is not.
  let free = who.start; who.transform.x.keys.forEach((k, n, all) => { const b = all[n + 1]; if (b && Math.abs(b.value - k.value) > 0.5 && k.frame < at) free = Math.max(free, b.frame); }); for (const l of scene.layers) l.held?.keys.forEach((k, n, all) => { if (k !== key && k.frame < at && (k.by === who.id || all[n - 1]?.by === who.id) && !(l.id === item.id && n > i)) free = Math.max(free, k.frame + (k.by === who.id && all[n - 1]?.by === who.id ? 0 : k.over)); });
  const start = sample(who.transform.x, free), gone = there ? 0 : Math.abs(x - start), over = Math.max(key.over, 1), turns = there ? Math.round(fps * 0.1) : 0, until = at - over - turns;
  // Figures with a skeleton can hurry in both. The steps of the others always take as long.
  const hurry = who.content.type === 'puppet' && gone < high * 0.35 ? ([['walk', 1.4], ['walk', 2.2]] as const) : ([['walk', 1.4], ['run', 1], ['run', 1.35]] as const); // Nobody runs for a step or two.
  const gaits = ([['walk', 1], ...hurry] as const).filter(([, speed]) => speed === 1 || who.content.type === 'puppet').map(([act, speed]) => ({ act, speed, takes: gone ? Math.max(4, Math.ceil((gone / paceOf(project, who, act, free) / speed) * fps)) : 0 })), gait = gaits.find((g) => g.takes <= until - free) ?? gaits.at(-1)!, to = Math.max(until, free + gait.takes);
  return { who, x, way, from: to - gait.takes, to, act: gait.act, speed: gait.speed, at: to + over + turns, short: there ? now.short : best.short, there };
}

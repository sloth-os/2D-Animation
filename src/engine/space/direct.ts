import type { Beat, Event, Fight } from './act.ts';
import { ATTACKS, isAttack } from './moves.ts';
import { momentsAt, newShot, readied, type Shot, type Space } from './index.ts';
import { solidDistance } from './measure.ts';

/** Cuts a fight into shots the way action is usually covered: where we are, then with them, close before the big ones, low and wide for them. */
export function covered(s: Space, end: number): Shot[] {
  const shots: Shot[] = [], since = (f: number) => f - (shots[shots.length - 1]?.frame ?? -99), put = (frame: number, o: Partial<Shot>, apart = 16) => { const f = Math.max(0, Math.round(frame)); if (shots.length && since(f) < apart) return false; shots.push(newShot({ id: `s${shots.length + 1}`, frame: f, ...o })); return true; };
  const blows = s.beats.filter((b) => isAttack(b.do)), force = (b: Beat) => (b.power ?? 1) * (isAttack(b.do) ? ATTACKS[b.do].power : 1), landed = (b: Beat) => !b.result || ['hit', 'launched', 'slammed'].includes(b.result), first = blows[0]?.frame ?? end; let turn = 0, sway = 0;
  put(0, { view: 'wide', lens: 28, push: 0.4 }); if (first > 34) put(first - 24, { view: 'side', lens: 35, push: 0.15 });
  for (const [i, b] of blows.entries()) {
    const p = force(b), gap = (blows[i + 1]?.frame ?? end) - b.frame, before = b.frame - (blows[i - 1]?.frame ?? 0), foe = b.to ?? s.fighters.find((f) => f.id !== b.who)?.id, big = landed(b) && p >= 1.9;
    // Never in the middle of a blow: right after the one before, or as this one winds up.
    const at = Math.max((blows[i - 1]?.frame ?? -9) + 7, b.frame - (big ? 15 : 13));
    if (big) { if (before > 46) put(b.frame - 36, { view: 'close', on: b.who, lens: 50, push: 0.25 }, 20); const lean = sway++ % 2 ? -8 : 7; if (since(at) < 10 && shots.length > 1) shots.pop(); put(at, { view: 'low', lens: 20, lean, orbit: lean * -2.2 }, 8); if (gap > 26) put(b.frame + 8, { view: 'wide', lens: 28, near: 1.15 }, 8); if (gap > 100) put(b.frame + 52, { view: 'close', on: foe, lens: 60 }); continue; }
    if (since(at) < 28) continue; const calm = [{ view: 'side' as const, lens: 45, orbit: 9, near: 1.1 }, { view: 'over' as const, on: foe, lens: 30 }, { view: 'side' as const, lens: 28, high: -0.5, near: 1.15, lean: 4 }, { view: 'high' as const, lens: 32, orbit: -8 }, { view: 'over' as const, on: b.who, lens: 28 }]; put(at, calm[turn++ % calm.length]);
  }
  return shots.filter((q) => q.frame < end);
}
/** What is to be heard and when: how loud, and which of the studio's own sounds. Frames are 24 to the second. */
export function heard(s: Space): { frame: number; sound: string; volume: number; name: string }[] {
  const outs: { frame: number; sound: string; volume: number; name: string }[] = [], events: Event[] = readied(s).fight.events, last = new Map<string, number>(), put = (frame: number, sound: string, volume: number, name: string, apart = 3) => { if (frame - (last.get(sound) ?? -99) < apart || frame < 0) return; last.set(sound, frame); outs.push({ frame, sound, volume: Math.round(Math.min(1.2, volume) * 100) / 100, name }); };
  for (const e of events) switch (e.kind) {
    case 'whoosh': put(e.f - 1, e.sound === 'blade' ? 'swish' : 'whoosh', 0.35 + e.power * 0.12, 'Swing'); break; case 'hit': put(e.f, e.sound === 'blade' ? 'clash' : 'punch', 0.55 + e.power * 0.22, 'Blow'); if (e.power > 1.7) put(e.f, 'boom', 0.4 + e.power * 0.14, 'Heavy blow'); break; case 'block': put(e.f, e.sound === 'blade' ? 'clash' : 'thud', 0.45 + e.power * 0.15, 'Block'); break;
    case 'slam': put(e.f, 'boom', 0.45 + e.power * 0.2, 'Into the ground'); break; case 'crash': put(e.f, 'crash', 0.9, 'Something breaks'); break; case 'step': put(e.f, 'step', 0.3, 'Step', 2); break; case 'dust': case 'leap': put(e.f, 'thud', 0.28 * e.power, 'Landing'); break; case 'blast': put(e.f, 'laser', 0.7, 'Blast'); break; case 'aura': put(e.f, 'charge', 0.6, 'Strength gathers', 24); break; default: }
  return outs.sort((a, b) => a.frame - b.frame);
}
/** What an animation director would say on looking through it. */
export function judged(s: Space, end: number): string[] {
  const says: string[] = [], r = readied(s), fight: Fight = r.fight, name = (id?: string) => s.fighters.find((f) => f.id === id)?.name ?? id ?? 'nobody', at = (f: number) => `${Math.round((f / 24) * 100) / 100} s`;
  const blows = s.beats.filter((b) => isAttack(b.do)); for (const [i, b] of blows.entries()) { const m = ATTACKS[b.do as keyof typeof ATTACKS], last = blows.slice(0, i).reverse().find((x) => x.who === b.who); if (last && b.frame + m.steps[0].at < last.frame + 2) says.push(`${name(b.who)} begins the ${m.label.toLowerCase()} at ${at(b.frame)} before the blow before it has landed: leave at least ${Math.round((2 - m.steps[0].at) / 0.24) / 100} s between them.`); if (b.frame + m.steps[0].at < 0) says.push(`The ${m.label.toLowerCase()} at ${at(b.frame)} has no time to wind up: it needs ${Math.round((-m.steps[0].at / 24) * 100) / 100} s.`); if (s.fighters.find((f) => f.id === b.who)?.wear.weapon === 'none' && m.limb === 'weapon') says.push(`${name(b.who)} has no weapon for the ${m.label.toLowerCase()} at ${at(b.frame)}.`); if (b.frame > end) says.push(`The ${m.label.toLowerCase()} at ${at(b.frame)} comes after the end of the layer.`);
    const gap = solidDistance(s, b); if (gap !== null && gap > 0.12) says.push(`The ${m.label.toLowerCase()} at ${at(b.frame)} misses by ${Math.round(gap * 100)} cm: ${name(b.who)} cannot get there in time.`); }
  for (const id of s.fighters.map((f) => f.id)) { let was: number | null = null; for (let f = 0; f < Math.min(end, r.last); f += 2) { const p = momentsAt(s, f).get(id)!.body.hips, x = Math.hypot(p[0], p[2]); if (was !== null && Math.abs(x - was) > 1.6) { says.push(`${name(id)} covers ${Math.round(Math.abs(x - was) * 12)} metres a second at ${at(f)}. Give the way more time, or let it be a leap.`); break; } was = x; } }
  if (fight.last - 30 > end) says.push(`The fight goes on until ${at(fight.last - 30)}, but the layer ends at ${at(end)}.`);
  const heavy = fight.events.filter((e) => e.kind === 'hit' && e.power >= 1.6).length; if (blows.length > 7 && !heavy) says.push('No blow is heavier than the others. A fight needs one that counts: give one a power of 1.4 or more.'); return says;
}
const secs = (f: number) => Math.round((f / 24) * 100) / 100;
/** The fight as words and numbers, for whoever cannot see it. */
export function describeSpace(c: Space, brief = false): Record<string, unknown> {
  const name = (id?: string) => c.fighters.find((f) => f.id === id)?.name; return { fighters: c.fighters.map((f) => ({ name: f.name, at: f.at, faces: f.facing, height: f.build.height, weapon: f.wear.weapon, ...(!brief && { build: f.build, look: f.wear }) })), beats: c.beats.map((b) => ({ id: b.id, at: secs(b.frame), who: name(b.who), does: b.do, ...(b.to && { to: name(b.to) }), ...(isAttack(b.do) && { result: b.result ?? 'hit', power: b.power ?? 1 }), ...(b.goal && { goal: b.goal }), ...(b.long && { seconds: secs(b.long) }), ...(b.mirror && { left_handed: true }) })), shots: c.shots.map((s) => ({ id: s.id, at: secs(s.frame), view: s.view, ...(s.on && { on: name(s.on) }), lens: s.lens, ...(s.orbit && { orbit: s.orbit }), ...(s.push && { push: s.push }), ...(s.glide && { glide: secs(s.glide) }) })), ...(c.things.length && { things: c.things.map((t) => ({ name: t.name, kind: t.kind, at: [t.at[0], t.at[2]], size: t.size })) }), ...(c.fixes.length && { poses_by_hand: c.fixes.map((x) => ({ id: x.id, at: secs(x.frame), who: name(x.who) })) }), place: c.place.ground, sky: c.place.sky, shows: c.fighters.find((f) => f.id === c.show)?.name ?? c.show };
}

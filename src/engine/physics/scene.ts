import type { KindName } from './stuff.ts';
import type { Form, V } from './shape.ts';

/** A physics layer: things as they stand at the start, what holds them together, and what happens. Everything after that follows by itself. Metres from the middle of the layer, y down as in the picture, degrees that turn clockwise, and seconds of its own time. */
export interface Physics {
  type: 'physics'; width: number; height: number; /** Dots for one metre. */ metre: number; /** The pull, in metres a second for each second. */ pull: V; /** How thick the air is: 1 is ours, 0 is empty space. */ air: number; wind: V; /** Walls round the picture: none, only a floor, a floor and sides, or all four. */ walls: 'none' | 'floor' | 'cup' | 'box'; /** How far below the middle the floor lies, in metres. Left out, it is near the lower edge. */ floor?: number;
  /** Everything draws everything else, as stars do: how strongly, where 1 makes a ton pull as hard as the earth does, one metre away. */ gravity: number;
  bodies: Body[]; joints: Tie[]; pours: Pour[]; smokes: Puff[]; events: Happening[]; slows: Slow[]; /** How it should end. */ wish: Wish | null; /** The try that ends that way: how far each chosen thing is nudged. */ nudge: number;
  /** Which chance is used for how things break and where drops go. */ seed: number; /** Fineness of water and smoke: how many grid cells go across the picture. */ fine: number;
  look: Look; show: Show; graphs: Graph[]; /** The view goes with this thing. */ follow: string; /** Sounds for what hits what, and how loud. */ noise: number;
  /** Layers whose figures push what lies here, and who of them goes limp, and when. */ meets?: string[]; dolls?: Doll[]; /** What those figures do, read from their layers. It is never kept. */ crew?: Crew;
}
/** From this second of the physics on somebody is only weight and bones. */
export interface Doll { id: string; layer: string; /** Which figure, where a layer has more than one. */ who: string; from: number; /** A shove as it happens, in metres a second, and turns a second. */ push: V; spin: number; /** How much strength is left in the joints: 0 is a rag. */ stiff: number }
/** Written where a limb is not in the picture. */
export const GONE_AT = -1e6;
/** Where each limb is in each frame: both ends, in thousandths of a metre. */
export interface Crew { sig: string; rate: number; limbs: { id: string; who: string; part: string; r: number; face: number; at: number[] }[] }
export const MATTER = {
  wood: { dens: 650, rub: 0.5, bounce: 0.25, strength: 14, roll: 0.01, color: '#c98f4e' }, stone: { dens: 2500, rub: 0.7, bounce: 0.12, strength: 11, roll: 0.01, color: '#8d8f94' }, brick: { dens: 1900, rub: 0.75, bounce: 0.08, strength: 7, roll: 0.02, color: '#b5553a' }, glass: { dens: 2500, rub: 0.3, bounce: 0.35, strength: 3.2, roll: 0.002, color: '#a9dbe8' }, metal: { dens: 7800, rub: 0.35, bounce: 0.35, strength: Infinity, roll: 0.002, color: '#8796a5' }, gold: { dens: 19300, rub: 0.35, bounce: 0.12, strength: Infinity, roll: 0.004, color: '#e8b23a' },
  rubber: { dens: 1100, rub: 1, bounce: 0.82, strength: Infinity, roll: 0.012, color: '#e0463f' }, ice: { dens: 917, rub: 0.04, bounce: 0.15, strength: 6, roll: 0.002, color: '#cfeaf5' }, plastic: { dens: 950, rub: 0.4, bounce: 0.5, strength: Infinity, roll: 0.006, color: '#4a8fe0' }, cork: { dens: 240, rub: 0.6, bounce: 0.45, strength: Infinity, roll: 0.02, color: '#d8a878' }, foam: { dens: 60, rub: 0.7, bounce: 0.35, strength: Infinity, roll: 0.03, color: '#f2efe6' }, paper: { dens: 90, rub: 0.5, bounce: 0.05, strength: Infinity, roll: 0.05, color: '#f4efe0' }, clay: { dens: 1800, rub: 0.9, bounce: 0, strength: Infinity, roll: 0.08, color: '#a8683f' }, flesh: { dens: 1000, rub: 0.8, bounce: 0.05, strength: Infinity, roll: 0.05, color: '#eab08c' },
} as const;
export type Matter = keyof typeof MATTER;
export const MATTERS = Object.keys(MATTER) as Matter[];
export interface Body {
  id: string; name: string; form: Form; at: V; turn: number; matter: Matter; color: string; /** free moves by itself, fixed stays, moved follows its path whatever stands in the way. */ kind: 'free' | 'fixed' | 'moved'; speed: V; /** Degrees a second. */ spin: number;
  /** Where it goes when it is moved: seconds, place and turn. */ path: { t: number; at: V; turn: number }[]; loop: boolean; /** Leave out to go by what it is made of. */ dens?: number; rub?: number; bounce?: number; /** How fast a hit it stands, in metres a second. 0 never breaks. */ strength?: number; /** How much of the pull it feels: less than 0 rises like a balloon. */ weight: number;
  /** Things with the same number do not touch each other. */ crowd: number; /** It only feels, and lets all through. */ ghost: boolean; /** A moving surface, in metres a second. */ belt: number; /** For charged things: likes push apart. */ charge: number; from: number; until: number | null;
  /** A picture or layer that is drawn in its place. */ image: string; /** Letters on it. */ label: string; /** Painted on: none, stripes, dots of a die, a number ball, a face. */ mark: Mark; /** Which side of a die is up at the start, or the number. */ number: number; hidden: boolean; /** It leaves a line behind it. */ trail: boolean; /** A hit on it sounds this note (60 is the C in the middle), and it lights up. 0: it sounds like what it is made of. */ note: number;
}
export const MARKS = ['none', 'stripe', 'die', 'ball', 'face', 'crate', 'ring', 'spokes'] as const;
export type Mark = (typeof MARKS)[number];
export interface Tie {
  id: string; kind: 'pin' | 'rod' | 'spring' | 'rope' | 'weld' | 'slide' | 'wheel' | 'gear' | 'pulley'; /** Empty: the world itself. */ a: string; b: string; /** Where it holds, as things stand at the start. */ at: V; to: V; /** 0 takes the way between the two spots. */ long: number; /** Swings a second for a spring, and how soon it rests, from 0 to 1. */ hz: number; calm: number;
  /** A motor: turns a second, or metres a second for a slide, and how strong, in newton metres or newtons. */ motor: number; force: number; /** Degrees for a pin, metres for a slide. */ low: number | null; high: number | null; /** The way of a slide or of a wheel's spring, in degrees. */ way: number; /** The pull at which it tears, in newtons. 0 holds for ever. */ breaks: number; ratio: number; /** Over which two spots a pulley's rope goes. */ over: [V, V]; thick: number; color: string; hidden: boolean;
}
/** Water and its like: an area full at the start, or a tap. */
export interface Pour { id: string; kind: KindName; color: string; /** Middle and size of the area, or the mouth of the tap. */ at: V; size: V; /** An outline instead of a box, for a jelly in some shape. */ points: V[]; /** A tap runs from one second to another. */ tap: boolean; from: number; until: number; speed: V; image: string }
export interface Puff { id: string; kind: 'smoke' | 'fire' | 'steam' | 'dust'; color: string; at: V; size: number; /** How much comes out: 1 is a chimney. */ much: number; from: number; until: number; speed: V; /** A thing that carries it. */ on: string }
export interface Happening {
  id: string; /** At this second, or when two things meet. */ t: number; when: { a: string; b: string } | null; act: 'free' | 'fix' | 'cut' | 'break' | 'push' | 'blast' | 'pull' | 'vanish' | 'motor'; /** The thing or joint. Empty: all. */ who: string; /** A speed, a new pull, or the place of a blast. */ to: V; /** How strong: metres a second for a blast one metre away, turns a second for a motor. */ much: number;
}
/** The picture's own time runs slower or faster: from this second of the layer, for so long, at such a speed. 0 stands still. */
export interface Slow { t: number; long: number; speed: number; ease: number }
/** first: it is the first to get there. lands: it comes to rest there. number: a die shows it. hits: these two meet. misses: they do not. */
export interface Wish { how: 'first' | 'lands' | 'number' | 'hits' | 'misses' | 'last'; who: string; at: V; size: V; other: string; number: number }
export const LOOKS = ['ink', 'flat', 'shaded', 'blueprint', 'neon', 'chalk'] as const;
export interface Look { style: (typeof LOOKS)[number]; line: number; ink: string; /** Hold each picture for so many film pictures: 2 is drawn on twos. */ hold: number; /** Smear lines behind what is fast. */ smear: number; foam: number; shadow: number; /** The colour of the ground: empty for the usual one, none to draw no ground at all. */ ground: string }
export interface Show { speed: boolean; force: boolean; path: boolean; energy: boolean; names: boolean; middle: boolean; grid: boolean; clock: boolean; scale: number }
export interface Graph { id: string; who: string; what: 'height' | 'speed' | 'turn' | 'energy' | 'force' | 'across'; at: V; size: V; color: string; title: string }

export const LOOK: Look = { style: 'ink', line: 3, ink: '#1d1a26', hold: 1, smear: 0.4, foam: 1, shadow: 0.25, ground: '' };
export const SHOW: Show = { speed: false, force: false, path: false, energy: false, names: false, middle: false, grid: false, clock: false, scale: 1 };
export const newPhysics = (width: number, height: number, o: Partial<Physics> = {}): Physics => ({ type: 'physics', width, height, metre: Math.round(height / 7.2), pull: [0, 9.81], air: 0, wind: [0, 0], walls: 'floor', gravity: 0, bodies: [], joints: [], pours: [], smokes: [], events: [], slows: [], wish: null, nudge: 0, seed: 1, fine: 150, look: { ...LOOK }, show: { ...SHOW }, graphs: [], follow: '', noise: 1, ...o });
export const newBody = (id: string, form: Form, at: V, o: Partial<Body> = {}): Body => ({ id, name: id, form, at, turn: 0, matter: 'wood', color: '', kind: 'free', speed: [0, 0], spin: 0, path: [], loop: false, weight: 1, crowd: 0, ghost: false, belt: 0, charge: 0, from: 0, until: null, image: '', label: '', mark: 'none', number: 0, hidden: false, trail: false, note: 0, ...o });
export const newTie = (id: string, kind: Tie['kind'], a: string, b: string, at: V, o: Partial<Tie> = {}): Tie => ({ id, kind, a, b, at, to: o.to ?? at, long: 0, hz: 2, calm: 0.1, motor: 0, force: 0, low: null, high: null, way: 0, breaks: 0, ratio: 1, over: [[0, 0], [0, 0]], thick: 0.04, color: '', hidden: false, ...o });
export const newPour = (id: string, kind: KindName, at: V, size: V, o: Partial<Pour> = {}): Pour => ({ id, kind, color: '', at, size, points: [], tap: false, from: 0, until: 0, speed: [0, 0], image: '', ...o });
export const newPuff = (id: string, kind: Puff['kind'], at: V, o: Partial<Puff> = {}): Puff => ({ id, kind, color: '', at, size: 0.3, much: 1, from: 0, until: 1e3, speed: [0, -1], on: '', ...o });
export const newHappening = (id: string, act: Happening['act'], o: Partial<Happening> = {}): Happening => ({ id, t: 0, when: null, act, who: '', to: [0, 0], much: 1, ...o });

/** The layer's own second at which the picture shows which second of the physics, with all slow parts counted in. */
export function inner(slows: readonly Slow[], t: number): number {
  let out = Math.max(0, t); for (const s of slows) { const e = Math.min(s.ease, s.long / 2), a = t - s.t; if (a <= 0) continue; const u = Math.min(a, s.long), lost = 1 - s.speed; const ramp = (x: number) => { if (e <= 0) return 0; const k = Math.min(1, x / e); return e * (k * k * k - (k * k * k * k) / 2); }; let full = ramp(u) + Math.max(0, Math.min(u, s.long - e) - e); if (u > s.long - e) full += ramp(e) - ramp(s.long - u); out -= full * lost; }
  return Math.max(0, out);
}
/** The other way round: when a second of the physics shows in the layer. */
export function outer(slows: readonly Slow[], t: number): number { let lo = 0, hi = t + slows.reduce((n, s) => n + s.long, 0) + 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (inner(slows, m) < t) lo = m; else hi = m; } return hi; }
/** The part that decides what happens. Two scenes that agree in it move the same. */
export const essence = (p: Physics): string => JSON.stringify([p.width, p.height, p.metre, p.pull, p.air, p.wind, p.walls, p.floor ?? null, p.gravity, p.nudge, p.seed, p.fine, p.slows, p.joints.map((j) => ({ ...j, color: 0, hidden: 0, thick: j.kind === 'rope' ? j.thick : 0 })), p.bodies.map((b) => ({ ...b, color: 0, image: 0, label: 0, mark: 0, number: b.number, hidden: 0, trail: 0, name: 0, note: 0 })), p.pours.map((b) => ({ ...b, color: 0, image: 0 })), p.smokes.map((b) => ({ ...b, color: 0 })), p.events, p.crew?.sig ?? 0, p.crew && p.dolls]);

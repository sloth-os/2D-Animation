import type { Hands } from './hands.ts';
import { clamp, lerp } from '../anim.ts';
import type { Ease } from '../types.ts';

/**
 * What a face does, for every kind of figure: drawn characters, puppets made from a picture, sets and fighters read the same words.
 * Everything is 0 at rest, but `lids`, which are 1. Left and right are those of the picture.
 */
export interface Look {
  /** Degrees that the head turns towards the right of the picture, nods down, and leans over to the right. */ turn: number; nod: number; tilt: number;
  /** Where the eyes look, -1 to 1: to the right of the picture, and down. */ x: number; y: number;
  /** Both eyes turn in to something near, 0 to 1. */ focus: number; /** Pupils small, below 0, or wide. */ pupils: number;
  /** 0 shuts the eyes, 1 is at rest, 1.5 is wide with surprise. */ lids: number; /** One eye shuts more than the other, as in a wink: above 0 the right one. */ lidsBy: number;
  /** Lower lids come up, 0 to 1. */ squint: number; /** Eyes that shut upwards, as in joy, 0 to 1. */ joy: number;
  /** Brows up, or down below 0. */ brows: number; /** One brow higher than the other: above 0 the right one. */ browsBy: number;
  /** The inner ends of the brows down, as in anger, or up below 0, as in sorrow. */ frown: number; /** Brows drawn together, 0 to 1. */ pinch: number;
  /** The nose wrinkles and lifts the upper lip, 0 to 1. */ sneer: number; /** Cheeks blown up, or sucked in below 0. */ puff: number;
  /** Corners of the mouth up, or down below 0. */ smile: number; /** One corner more than the other: above 0 the right one. */ smileBy: number;
  /** How far the lips part, 0 to 1. */ open: number; /** The chin goes lower than the lips ask for, or stays up below 0. */ jaw: number; /** The chin goes to a side. */ slide: number;
  /** The mouth stretched, or drawn together below 0. */ wide: number; /** Lips forward and round, 0 to 1. */ round: number;
  /** Upper lip lifted, 0 to 1. */ upper: number; /** Lower lip down, or pushed up below 0. */ lower: number; /** Lips pressed together, 0 to 1. */ press: number; /** Lower lip under the upper teeth, 0 to 1. */ bite: number;
  /** Teeth shut in an open mouth, 0 to 1. */ teeth: number; /** The tongue up behind the teeth at 0.5, out at 1. */ tongue: number; /** The lips and chin quiver, 0 to 1. */ tremble: number;
  /** 0 to 1: water in the eyes, and past a half it runs. */ tears: number; /** Red cheeks, or pale below 0. */ blush: number; /** 0 to 1. */ sweat: number; /** Light in the eyes, 0 to 1, or none left below 0. */ shine: number;
}
const LIMITS = {
  turn: [-90, 90], nod: [-40, 40], tilt: [-40, 40], x: [-1, 1], y: [-1, 1], focus: [0, 1], pupils: [-1, 1], lids: [0, 1.5], lidsBy: [-1, 1], squint: [0, 1], joy: [0, 1], brows: [-1, 1], browsBy: [-1, 1], frown: [-1, 1], pinch: [0, 1],
  sneer: [0, 1], puff: [-1, 1], smile: [-1, 1], smileBy: [-1, 1], open: [0, 1], jaw: [-1, 1], slide: [-1, 1], wide: [-1, 1], round: [0, 1], upper: [0, 1], lower: [-1, 1], press: [0, 1], bite: [0, 1], teeth: [0, 1], tongue: [0, 1], tremble: [0, 1], tears: [0, 1], blush: [-1, 1], sweat: [0, 1], shine: [-1, 1],
} as const satisfies Record<keyof Look, readonly [number, number]>;
export const LOOK_LIMITS = LIMITS as unknown as Record<keyof Look, [number, number]>;
export const LOOK_KEYS = Object.keys(LIMITS) as (keyof Look)[];
export const PLAIN: Look = Object.freeze({ ...Object.fromEntries(LOOK_KEYS.map((k) => [k, k === 'lids' ? 1 : 0])) } as unknown as Look);
/** What each part of the face is called, for people. */
export const LOOK_PARTS: { name: string; keys: [keyof Look, string][] }[] = [
  { name: 'Head', keys: [['turn', 'Turn'], ['nod', 'Nod'], ['tilt', 'Lean']] },
  { name: 'Eyes', keys: [['x', 'Look across'], ['y', 'Look down'], ['lids', 'Open'], ['lidsBy', 'Wink'], ['squint', 'Lower lids'], ['joy', 'Laughing eyes'], ['focus', 'Look near'], ['pupils', 'Pupils'], ['shine', 'Light in them']] },
  { name: 'Brows', keys: [['brows', 'Raise'], ['browsBy', 'One brow'], ['frown', 'Slant'], ['pinch', 'Together']] },
  { name: 'Mouth', keys: [['smile', 'Smile'], ['smileBy', 'One corner'], ['open', 'Open'], ['jaw', 'Jaw'], ['wide', 'Wide'], ['round', 'Round'], ['upper', 'Upper lip'], ['lower', 'Lower lip'], ['press', 'Press'], ['bite', 'Bite the lip'], ['teeth', 'Shut teeth'], ['tongue', 'Tongue'], ['slide', 'Jaw aside'], ['tremble', 'Quiver']] },
  { name: 'Skin', keys: [['sneer', 'Wrinkle the nose'], ['puff', 'Cheeks'], ['blush', 'Blush'], ['tears', 'Tears'], ['sweat', 'Sweat']] },
];

/** Drawn over the head, as in comics. */
export const SIGNS = ['none', 'vein', 'gloom', 'hearts', 'stars', 'spiral', 'steam', 'question', 'shock', 'snooze', 'notes', 'drop'] as const;
export type Sign = (typeof SIGNS)[number];
/** From a frame on, the face goes over to a look and keeps it. */
export interface FaceKey {
  frame: number; /** Frames that it takes. */ over: number; ease: Ease; look: Look;
  /** How the change runs over the face: 0 moves everything at once, 1 lets the eyes and brows go well before the mouth and the head. Without it 0.5. */ flow?: number;
  /** A moment in between, such as a blink before a start: how strong it is, 0 to 1. */ take?: number; sign?: Sign; /** What the hands do from here on, until the next moment. */ hands?: Hands;
}

/** Ready-made faces. The first ones are as old as the studio and stay as they were. */
export const MOODS = {
  plain: {}, happy: { smile: 0.8, brows: 0.25, lids: 0.95 }, joyful: { smile: 1, joy: 1, lids: 0, brows: 0.45, open: 0.45 }, sad: { smile: -0.7, frown: -0.9, brows: 0.1, lids: 0.72, y: 0.35, nod: 6 }, angry: { smile: -0.55, frown: 1, brows: -0.45, lids: 0.8 },
  surprised: { lids: 1.45, brows: 1, open: 0.55 }, scared: { lids: 1.4, brows: 0.75, frown: -0.8, smile: -0.5, open: 0.2 }, worried: { frown: -0.8, brows: 0.3, smile: -0.35 }, sleepy: { lids: 0.35, brows: 0.15, nod: 7 }, asleep: { lids: 0, nod: 12 }, sly: { lids: 0.55, smile: 0.6, frown: 0.45, x: 0.5 }, thoughtful: { x: 0.6, y: -0.7, brows: 0.3, frown: 0.2 }, proud: { smile: 0.55, lids: 0.6, nod: -9, brows: 0.35 },
  // Glad.
  content: { smile: 0.45, lids: 0.72, squint: 0.2, brows: 0.1 }, amused: { smile: 0.6, smileBy: 0.45, squint: 0.35, lids: 0.85, browsBy: 0.35 }, laughing: { smile: 1, joy: 1, lids: 0, open: 0.85, brows: 0.5, upper: 0.4, squint: 0.6, nod: -8 }, loving: { smile: 0.65, lids: 0.78, brows: 0.3, frown: -0.3, squint: 0.25, pupils: 0.8, shine: 0.9, blush: 0.6, tilt: 6 }, hopeful: { smile: 0.4, brows: 0.6, frown: -0.55, lids: 1.12, shine: 0.7, y: -0.25 }, relieved: { smile: 0.45, lids: 0.25, frown: -0.45, brows: 0.3, open: 0.16, round: 0.3, nod: 5 },
  excited: { smile: 0.95, open: 0.55, lids: 1.25, brows: 0.8, shine: 1, upper: 0.3, blush: 0.35 }, moved: { smile: 0.5, frown: -0.8, pinch: 0.35, brows: 0.35, tears: 0.45, shine: 0.8, lids: 0.85, squint: 0.35, tremble: 0.25 }, playful: { smile: 0.75, smileBy: -0.35, lidsBy: 0.95, brows: 0.35, browsBy: -0.4, tongue: 1, open: 0.12, tilt: -7 }, confident: { smile: 0.4, smileBy: 0.6, lids: 0.76, brows: -0.05, browsBy: 0.35, frown: 0.25, nod: -4 },
  // Sorrow.
  crying: { smile: -0.85, frown: -1, pinch: 0.6, lids: 0.35, squint: 0.65, open: 0.42, wide: 0.5, tears: 1, tremble: 0.8, lower: 0.35, blush: 0.35, nod: 5 }, grieving: { smile: -0.8, frown: -1, pinch: 0.8, lids: 0.1, squint: 0.3, tears: 0.75, press: 0.5, tremble: 0.35, nod: 14, shine: -0.4 }, disappointed: { smile: -0.4, frown: -0.35, lids: 0.6, brows: -0.1, y: 0.55, x: -0.3, press: 0.35, nod: 6 }, lonely: { smile: -0.25, frown: -0.6, lids: 0.68, x: -0.55, y: 0.25, shine: 0.3, tilt: -5 }, guilty: { smile: -0.35, frown: -0.7, pinch: 0.25, lids: 0.62, x: 0.65, y: 0.5, press: 0.45, nod: 8 }, pleading: { smile: -0.3, frown: -1, brows: 0.6, lids: 1.25, pupils: 1, shine: 1, tears: 0.3, lower: -0.45, nod: 9, y: -0.35 }, hurt: { smile: -0.6, frown: -0.35, pinch: 1, brows: -0.5, lids: 0, squint: 0.8, teeth: 1, open: 0.32, wide: 0.7, sneer: 0.5 },
  // Fear and surprise.
  shocked: { lids: 1.5, brows: 1, open: 0.95, round: 0.35, pupils: -0.8, blush: -0.7, jaw: 0.3 }, terrified: { lids: 1.5, brows: 0.85, frown: -0.85, pinch: 0.4, pupils: -1, open: 0.7, wide: 0.6, smile: -0.7, lower: 0.5, sweat: 0.8, blush: -1, tremble: 0.7, shine: -0.7 }, anxious: { frown: -0.7, pinch: 0.55, brows: 0.3, lids: 1.12, smile: -0.35, wide: 0.35, press: 0.4, sweat: 0.55, x: -0.45 }, amazed: { lids: 1.35, brows: 0.9, open: 0.42, smile: 0.3, shine: 1, pupils: 0.4, y: -0.3 }, embarrassed: { smile: 0.35, wide: 0.3, frown: -0.65, blush: 1, x: -0.65, y: 0.35, lids: 0.8, sweat: 0.35, teeth: 0.5, open: 0.12, tilt: 5 }, shy: { smile: 0.3, frown: -0.4, blush: 0.85, y: 0.55, x: 0.4, lids: 0.68, wide: -0.2, nod: 9, tilt: 5 },
  // Anger and dislike.
  furious: { frown: 1, pinch: 1, brows: -0.75, lids: 1.12, squint: 0.3, sneer: 0.8, open: 0.75, teeth: 0.25, upper: 0.7, lower: 0.6, wide: 0.55, smile: -0.7, pupils: -0.6, blush: 0.4, nod: 5 }, raging: { frown: 1, pinch: 1, brows: -0.8, lids: 1, squint: 0.55, sneer: 1, open: 0.45, teeth: 1, upper: 0.8, lower: 0.8, wide: 0.8, smile: -0.5, pupils: -0.7, tremble: 0.3, nod: 7 }, annoyed: { frown: 0.55, pinch: 0.35, brows: -0.2, browsBy: 0.4, lids: 0.6, smile: -0.4, smileBy: -0.4, press: 0.4, x: 0.35 }, disgusted: { sneer: 1, frown: 0.55, pinch: 0.4, brows: -0.35, squint: 0.55, lids: 0.7, smile: -0.7, upper: 0.55, open: 0.1, tongue: 0.4, nod: -5, turn: -8 }, contemptuous: { smileBy: 0.9, smile: 0.12, sneer: 0.25, lids: 0.55, browsBy: 0.5, brows: 0.1, nod: -9 }, jealous: { frown: 0.7, pinch: 0.4, lids: 0.65, smile: -0.45, smileBy: 0.35, x: 0.8, press: 0.5, puff: 0.2 }, stubborn: { frown: 0.75, pinch: 0.3, lids: 0.7, puff: 0.55, wide: -0.45, press: 0.5, smile: -0.4, lower: -0.5 }, wicked: { smile: 0.95, frown: 0.95, brows: -0.2, lids: 0.75, squint: 0.45, open: 0.28, teeth: 1, wide: 0.55, pupils: -0.5, nod: 8, y: -0.35 },
  // Thinking.
  curious: { brows: 0.55, browsBy: 0.45, lids: 1.15, smile: 0.12, tilt: 9, shine: 0.3, open: 0.06 }, doubtful: { browsBy: 0.95, brows: 0.05, frown: 0.25, lids: 0.65, lidsBy: -0.35, smile: -0.3, smileBy: 0.4, press: 0.25, tilt: -4 }, confused: { browsBy: -0.8, brows: 0.25, frown: -0.2, pinch: 0.5, lids: 1.05, open: 0.12, slide: 0.35, smile: -0.2, tilt: 10 }, determined: { frown: 0.75, pinch: 0.35, brows: -0.2, lids: 0.88, squint: 0.25, press: 0.55, smile: -0.05, nod: 3 }, bored: { lids: 0.42, brows: 0.1, smile: -0.2, y: 0.15, x: 0.5, slide: 0.2, shine: -0.6 }, tired: { lids: 0.4, frown: -0.35, brows: -0.1, smile: -0.25, nod: 8, open: 0.05, shine: -0.7, blush: -0.3 }, dazed: { lids: 0.85, lidsBy: 0.35, brows: 0.35, browsBy: 0.4, open: 0.25, smile: 0.1, slide: -0.25, tilt: -8, pupils: 0.3, shine: -0.4 }, polite: { smile: 0.5, wide: 0.35, squint: 0, lids: 0.95, press: 0.25 }, yawning: { open: 1, round: 0.4, lids: 0.1, frown: -0.4, brows: 0.6, tears: 0.2, nod: -8, jaw: 0.4 },
} as const satisfies Record<string, Partial<Look>>;
export type Mood = keyof typeof MOODS;
export const MOOD_NAMES = Object.keys(MOODS) as Mood[];
/** Families for a picker. */
export const MOOD_GROUPS: { name: string; moods: Mood[] }[] = [
  { name: 'Calm', moods: ['plain', 'content', 'polite', 'sleepy', 'asleep', 'yawning', 'bored', 'tired'] }, { name: 'Glad', moods: ['happy', 'joyful', 'laughing', 'amused', 'excited', 'loving', 'hopeful', 'relieved', 'moved', 'proud', 'confident', 'playful'] },
  { name: 'Sad', moods: ['sad', 'crying', 'grieving', 'disappointed', 'lonely', 'guilty', 'pleading', 'hurt'] }, { name: 'Afraid', moods: ['surprised', 'shocked', 'amazed', 'worried', 'anxious', 'scared', 'terrified', 'shy', 'embarrassed'] },
  { name: 'Angry', moods: ['annoyed', 'angry', 'furious', 'raging', 'disgusted', 'contemptuous', 'jealous', 'stubborn', 'sly', 'wicked'] }, { name: 'Thinking', moods: ['thoughtful', 'curious', 'doubtful', 'confused', 'determined', 'dazed'] },
];
/** Signs that go with a mood when signs are wanted. */
export const MOOD_SIGNS: Partial<Record<Mood, Sign>> = { furious: 'vein', raging: 'steam', annoyed: 'vein', grieving: 'gloom', disappointed: 'gloom', loving: 'hearts', excited: 'stars', dazed: 'spiral', confused: 'question', shocked: 'shock', asleep: 'snooze', embarrassed: 'drop', playful: 'notes' };

export const fit = (l: Partial<Look>): Look => Object.fromEntries(LOOK_KEYS.map((k) => [k, clamp(l[k] ?? PLAIN[k], ...LOOK_LIMITS[k])])) as unknown as Look;
/** A look weaker or stronger than it was written: 0 is a plain face, 1 as written. Small amounts still show. */
export const strong = (l: Partial<Look>, k: number): Look => fit(Object.fromEntries(LOOK_KEYS.map((q) => [q, PLAIN[q] + ((l[q] ?? PLAIN[q]) - PLAIN[q]) * k])));
/** Several moods at once, each with its share: half glad and half sad is not a plain face, for every feeling keeps its own part. */
export function blend(list: { mood: Mood | Partial<Look>; much: number }[]): Look {
  const out: Record<string, number> = {}; for (const k of LOOK_KEYS) { let up = 0, down = 0; for (const { mood, much } of list) { const l = typeof mood === 'string' ? (MOODS[mood] as Partial<Look>) : mood, v = ((l[k] ?? PLAIN[k]) - PLAIN[k]) * much; if (v > 0) up = Math.max(up, v); else down = Math.min(down, v); } out[k] = PLAIN[k] + (Math.abs(up + down) < 0.25 * Math.max(up, -down) ? (up > -down ? up : down) * 0.35 : up + down); } return fit(out);
}
const MOST = new Set<keyof Look>(['open', 'joy', 'squint', 'teeth', 'press', 'bite', 'tongue', 'tears', 'sweat', 'tremble']);
/** Two looks at once: what is set by hand comes on top of what an act does. */
export const joined = (a: Look, b: Partial<Look>): Look => fit(Object.fromEntries(LOOK_KEYS.map((k) => [k, k === 'lids' ? a.lids * (b.lids ?? 1) : MOST.has(k) ? Math.max(a[k], b[k] ?? 0) : a[k] + (b[k] ?? 0)])));
export const mixLook = (a: Look, b: Look, k: number): Look => Object.fromEntries(LOOK_KEYS.map((q) => [q, lerp(a[q], b[q], k)])) as unknown as Look;
/** The same face in a mirror. */
export const mirrored = (l: Look): Look => ({ ...l, turn: -l.turn, tilt: -l.tilt, x: -l.x, browsBy: -l.browsBy, lidsBy: -l.lidsBy, smileBy: -l.smileBy, slide: -l.slide });

/** The joints a figure is moved by. Left and right are the figure's own, as for a person. */
export const JOINTS = ['head', 'neck', 'hips', 'leftShoulder', 'leftElbow', 'leftHand', 'rightShoulder', 'rightElbow', 'rightHand', 'leftHip', 'leftKnee', 'leftFoot', 'rightHip', 'rightKnee', 'rightFoot'] as const;
export type Joint = (typeof JOINTS)[number];
export type Point = [number, number];
export const LIMBS = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const;
export type Limb = (typeof LIMBS)[number];
export const LIMB_JOINTS: Record<Limb, [Joint, Joint, Joint]> = { leftArm: ['leftShoulder', 'leftElbow', 'leftHand'], rightArm: ['rightShoulder', 'rightElbow', 'rightHand'], leftLeg: ['leftHip', 'leftKnee', 'leftFoot'], rightLeg: ['rightHip', 'rightKnee', 'rightFoot'] };
export const isArm = (l: Limb) => l === 'leftArm' || l === 'rightArm';

/** Something that hangs on the figure and follows late: a tail, an ear, the end of a scarf. */
export interface Tail { base: Point; tip: Point; /** How loosely it hangs, 0 to 2. */ loose: number }
/** Where the face of a drawn figure is, for turning its head and moving its features. */
export interface Face {
  /** The skull with its cheeks and hat, without ears: its middle, and half its width and height. */ at: Point; size: Point;
  /** The tip of the nose. It stands out most, so it goes furthest when the head turns. */ nose: Point;
}
/** One stroke of the weight brush: along its points, places follow a bone more, or less, or more like the places round them. */
export interface Dab { /** `chest`, `leftFore`… or `tail0`. */ bone: string; /** The part it is on, or every part. */ part?: string; way: 'more' | 'less' | 'even'; points: Point[]; /** From its middle to its rim. */ size: number; /** 0 to 1. */ strength: number }
/** How a drawing is put together. All places are in pixels of the drawing, `size` wide and high. */
export interface Rig {
  size: Point;
  /** A figure has a head, arms and legs. A thing has only an axis, from `hips` to `head`, and bends along it. */
  kind: 'figure' | 'thing';
  facing: 'left' | 'right' | 'front';
  joints: Record<Joint, Point>;
  /** Limbs that lie behind the body in the drawing. The others lie before it. */
  behind: Limb[];
  /** Limbs that cannot be seen, or are not to be moved by themselves. */
  still: Limb[];
  tails: Tail[];
  /** Middles of the eyes and how large each is, for blinking. */
  eyes: { at: Point; size: number }[];
  /** Where words come out, and how wide, for speaking. */
  mouth: { at: Point; size: number } | null;
  /** Known for a face that is seen from the front or in three-quarter view. Then the head can turn, and the face can act. */
  face?: Face | null;
  /** What the weight brush changed. */
  dabs?: Dab[];
  /** How sure the pose model was, 0 to 1. */
  sure?: number;
}

export const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
export const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
export const mid = (a: Point, b: Point, k = 0.5): Point => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The way a bone points: 0 hangs down, and it grows towards the right of the picture. */
export const angle = (from: Point, to: Point) => Math.atan2(to[0] - from[0], to[1] - from[1]);
export const along = (from: Point, a: number, length: number): Point => [from[0] + Math.sin(a) * length, from[1] + Math.cos(a) * length];
/** The same turn, written as less than half a round. */
export const near = (a: number) => { const t = (a + Math.PI) % (2 * Math.PI); return (t < 0 ? t + 2 * Math.PI : t) - Math.PI; };
/** How far a point is from a line between two points, and where along it, 0 to 1. */
export function toBone(x: number, y: number, a: Point, b: Point): [number, number] { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)); return [Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t), t]; }
export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a || 1e-9))); return t * t * (3 - 2 * t); };
/** How tall the figure is, for measuring moves. */
export const tall = (r: Rig) => Math.max(1, dist(r.joints.head, r.joints.neck) + dist(r.joints.neck, r.joints.hips) + (r.kind === 'thing' ? 0 : Math.max(legLength(r, 'leftLeg'), legLength(r, 'rightLeg'))));
export const legLength = (r: Rig, l: Limb) => { const [a, b, c] = LIMB_JOINTS[l].map((j) => r.joints[j]); return dist(a, b) + dist(b, c); };

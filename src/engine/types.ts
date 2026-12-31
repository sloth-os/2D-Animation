import type { HeadLook } from './face/head.ts';
import type { FaceKey } from './face/look.ts';
import type { Sound } from './face/sounds.ts';
import type { Hits } from './physics/hits.ts';
import type { Physics } from './physics/scene.ts';
import type { Space } from './space/index.ts';
import type { Plan } from '../notes/shots.ts';
import type { Hand, MachineRules } from '../deliver/rights.ts';
import type { Brand } from './brand.ts';
import type { Tongue } from './tongue.ts';
import type { View } from './view.ts';
/** The film document. Plain JSON, so it can be saved, diffed, sent over MCP and edited by agents. */
import type { Drawn } from './drawn.ts';
import type { DrawnThing } from './things.ts';
import type { Detail } from './details.ts';
import type { Bend } from './between/bend.ts';
import type { Held } from './hold.ts';
import type { Rig } from './rig/bones.ts';
import type { Motion as Copied, PoseKey } from './rig/move.ts';
import type { CastSet, TurnKey, WearKey } from './rig/set.ts';

export type Ease = 'linear' | 'hold' | 'in' | 'out' | 'inOut' | 'back' | 'bounce' | 'elastic' | 'expo' | 'spring' | 'curve';
export const EASES: Ease[] = ['linear', 'hold', 'in', 'out', 'inOut', 'back', 'bounce', 'elastic', 'expo', 'spring', 'curve'];

export interface Key {
  frame: number;
  value: number;
  /** How the value travels from this key to the next one. */
  ease: Ease;
  /** The curve of `ease: 'curve'`: two handles as x and y, in parts of the time and of the way. y may leave 0 to 1. */
  curve?: [number, number, number, number];
  /** Handles for a way that bends in the picture: how far on from this value it heads when it leaves, and comes from when it arrives. */
  out?: number; in?: number;
}
/** A number that may change over time. `value` applies while there are no keys. */
export interface Anim {
  value: number;
  keys: Key[];
}

export const TRANSFORM_PROPS = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity'] as const;
export type TransformProp = (typeof TRANSFORM_PROPS)[number];
export type Transform = Record<TransformProp, Anim>;

/** `shake` is how far the camera is thrown about, in pixels. */
export const CAMERA_PROPS = ['x', 'y', 'zoom', 'rotation', 'shake'] as const;
export type CameraProp = (typeof CAMERA_PROPS)[number];
export type Camera = Record<CameraProp, Anim>;

export type BrushTool = 'pencil' | 'ink' | 'marker' | 'eraser' | 'fill';
/** What a brush leaves of the paper: chalk and charcoal crumble, a dry brush shows its hairs, and water pools at the edge. */
export const GRAINS = ['chalk', 'charcoal', 'dry', 'water'] as const;
export type Grain = (typeof GRAINS)[number];
export interface Stroke {
  tool: BrushTool;
  /** A colour, a theme colour such as @accent, or a pot of the film's palette, as @pot_ab12c. */
  color: string;
  size: number;
  /** Flat list: x, y, pressure (0..1), x, y, pressure… in layer space (0,0 is the layer's anchor). */
  points: number[];
  grain?: Grain;
  /** For a painted area with holes: the points at which its next rings begin. */
  cuts?: number[];
  /** Where the paint was poured, and across how wide a gap in the lines. When the lines change it is poured again. */
  seed?: [number, number]; gap?: number;
}
export const ROLES = ['key', 'breakdown', 'between'] as const;
export type CelRole = (typeof ROLES)[number];
/** One drawing, shown from `frame` until the next cel starts. An empty cel shows nothing. */
export interface Cel {
  id: string;
  frame: number;
  strokes: Stroke[];
  /** What animators call it, on the timing sheet. Without it, it goes by its number. */
  name?: string;
  role?: CelRole;
  /** It shows another drawing again, by its id. Then it has no strokes of its own. */
  like?: string;
  /** Which stroke here becomes which stroke of the next key, where the studio was told. */
  pairs?: [number, number][];
}
/** A pot of paint: change it, and everything painted from it changes. */
/** A part of a kept pose. Where the figure itself stands is not kept. */
export interface RigPart { layer: string; root?: true; x: number; y: number; rotation: number; scaleX: number; scaleY: number; bend?: number[]; drawing?: string }
export interface RigPose { id: string; name: string; parts: RigPart[] }
export interface Pot { id: string; name: string; color: string }

export const SHAPES = ['rect', 'ellipse', 'line', 'arrow', 'polygon', 'star', 'heart', 'bubble'] as const;
export type ShapeKind = (typeof SHAPES)[number];
/** How words arrive. The ones after `pop` work word by word or letter by letter. */
export const TEXT_EFFECTS = ['none', 'typewriter', 'rise', 'pop', 'words', 'letters', 'wave', 'scramble'] as const;
export type TextEffect = (typeof TEXT_EFFECTS)[number];

/** How a layer comes, goes and stays alive, worked out from its start and end, so it needs no keys. */
export const MOVES = ['none', 'fade', 'up', 'down', 'left', 'right', 'pop', 'grow', 'spin', 'blur', 'wipe', 'draw'] as const;
export type Move = (typeof MOVES)[number];
export const LOOPS = ['none', 'float', 'pulse', 'sway', 'spin'] as const;
export type Loop = (typeof LOOPS)[number];
export interface Motion { enter: Move; enterFrames: number; exit: Move; exitFrames: number; loop: Loop }

/** Something that happens inside a layer at a frame counted from the layer's start. What `do` may be depends on the content. */
export interface Cue { frame: number; do: string; target: string; text: string }

export const CHARTS = ['columns', 'bars', 'stacked', 'line', 'area', 'scatter', 'donut', 'pie', 'race'] as const;
export type ChartKind = (typeof CHARTS)[number];
export const FLOWS = ['auto', 'right', 'down', 'cycle', 'hub'] as const;
export type Flow = (typeof FLOWS)[number];
export const DEVICES = ['browser', 'window', 'laptop', 'tablet', 'phone', 'none'] as const;
export type Device = (typeof DEVICES)[number];
export const LANGUAGES = ['typescript', 'javascript', 'python', 'go', 'rust', 'java', 'c', 'sql', 'bash', 'json', 'html', 'css', 'terminal', 'text'] as const;
export type Language = (typeof LANGUAGES)[number];

/** A typeset formula: outlines placed in units of a thousandth of the letter size, kept in the film so that drawing needs no typesetter. */
export interface Formula { width: number; ascent: number; descent: number; marks: { shape: string; x: number; y: number; sx: number; sy: number; color: string }[] }

export const ACTIONS = [
  'idle', 'walk', 'run', 'jump', 'wave', 'talk', 'point', 'think', 'cheer', 'dance', 'sit', 'sad', 'sleep', 'reach', 'kick', 'kneel',
] as const;
export type Action = (typeof ACTIONS)[number];
export const EXPRESSIONS = [...(['neutral', 'happy', 'sad', 'angry', 'surprised', 'worried', 'sleepy', 'love'] as const), ...(['content', 'amused', 'laughing', 'joyful', 'excited', 'loving', 'hopeful', 'relieved', 'moved', 'proud', 'confident', 'playful', 'polite', 'asleep', 'yawning', 'bored', 'tired', 'crying', 'grieving', 'disappointed', 'lonely', 'guilty', 'pleading', 'hurt', 'shocked', 'amazed', 'anxious', 'scared', 'terrified', 'shy', 'embarrassed', 'annoyed', 'furious', 'raging', 'disgusted', 'contemptuous', 'jealous', 'stubborn', 'sly', 'wicked', 'thoughtful', 'curious', 'doubtful', 'confused', 'determined', 'dazed'] as const)] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export const SPECIES = ['person', 'cat', 'dog', 'bear', 'rabbit', 'robot', 'donkey', 'rooster'] as const;
export type Species = (typeof SPECIES)[number];
export const HAIR_STYLES = ['none', 'short', 'long', 'bun', 'curly', 'spiky', 'bob'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];
export const ACCESSORIES = ['none', 'glasses', 'hat', 'scarf', 'crown', 'cape', 'backpack', 'mask'] as const;
export type Accessory = (typeof ACCESSORIES)[number];
export const BUILDS = ['child', 'adult', 'elder', 'big'] as const;
export type Build = (typeof BUILDS)[number];

/** Animals can go upright like people, or on all fours. */
export const STANCES = ['upright', 'fours'] as const;
export type Stance = (typeof STANCES)[number];

export interface Look {
  species: Species;
  build: Build;
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  top: string;
  bottom: string;
  shoes: string;
  accessory: Accessory;
  accessoryColor: string;
  stance?: Stance;
  beard?: boolean;
  /** A head that turns, feels and speaks in full, in place of the plain round one. */
  face?: HeadLook;
}
export interface Character {
  id: string;
  name: string;
  description: string;
  look: Look;
  /** Drawings that lie on the puppet instead of its built-in look. */
  drawn?: Drawn;
  /** A gateway voice id for generated speech. */
  voice?: string;
}

/** One drawing of a sequence, shown from `frame` (counted from the layer's start) until the next. `x`, `y` move its middle. */
export interface Pose { frame: number; assetId: string; width: number; height: number; x: number; y: number; /** The drawing before is bent into this one. Without it they just change. */ bend?: Bend }

export type Content =
  | { type: 'drawing'; cels: Cel[]; /** A line through the drawing that can be bent, and everything drawn along it bends too. */ bend?: Bender }
  /** Nothing to see by itself: the layers that belong to it move, fade and are masked as one. */
  | { type: 'group'; width: number; height: number }
  | {
      type: 'shape'; kind: ShapeKind; width: number; height: number; fill: string; stroke: string;
      strokeWidth: number; sides: number; radius: number;
      /** A second fill colour, for a gradient along `angle` degrees. */
      fill2?: string; angle?: number;
    }
  | {
      type: 'text'; text: string; font: string; size: number; color: string; align: 'left' | 'center' | 'right';
      weight: number; outline: string; effect: TextEffect; width: number;
      /** Colour of the words between *stars*. Without it stars are just stars. */
      accent?: string;
    }
  | {
      type: 'image'; assetId: string; width: number; height: number;
      /** Drawings that take over one after another, so that pictures animate as cels do. */
      poses?: Pose[];
    }
  | {
      type: 'video'; assetId: string; width: number; height: number; offset: number; loop: boolean;
      /** The moment of the shot shown at each frame of the layer, in seconds: slow motion, speed ramps and freezes. Replaces `offset` and `loop`. */
      time?: Anim;
      /** Film frames that each picture stays, as in drawn animation: 2 is "on twos". */
      hold?: number;
    }
  | {
      /** A drawing that moves: cut along its lines into body, limbs and tails, and bent by a skeleton. */
      type: 'puppet'; assetId: string; width: number; height: number; rig: Rig;
      /** What it does and from when. `act` is one of the ready-made acts or the id of a copied movement. */
      acts: { frame: number; act: string; strength: number; speed: number }[];
      /** Poses set by hand, on top of what it does. */
      poses: PoseKey[];
      /** Where its head turns and what its face does, on top of what goes with the act. */
      looks?: FaceKey[];
      /** How much it breathes, sways and blinks by itself, 0 to 2. */
      life: number;
      /** Film frames that each drawing stays: 2 is "on twos". */
      hold: number;
      /** Whose lines move its mouth. */
      characterId?: string;
      /** The set it plays with (see `rig/set.ts`): other views, heads and hands. The picture and the skeleton above are its first view. */
      set?: string; turns?: TurnKey[]; wears?: WearKey[];
    }
  | { type: 'prop'; kind: string; width: number; height: number; colors: string[]; seed: number; speed: number; /** When a lantern, lamp, fire or lighthouse goes on and out, by the scene's frames. Without it the light is on. */ light?: { frame: number; on: boolean }[] }
  | {
      type: 'character'; characterId: string; facing: 'left' | 'right';
      actions: { frame: number; action: Action }[];
      expressions: { frame: number; expression: Expression }[];
      /** What its face does by hand, on top of what it feels. Only for a character whose look has a `face`. */
      looks?: FaceKey[];
    }
  | {
      type: 'number'; from: number; to: number; seconds: number; decimals: number; prefix: string; suffix: string;
      size: number; color: string; font: string; weight: number; align: 'left' | 'center' | 'right';
    }
  | { type: 'icon'; name: string; width: number; height: number; color: string; strokeWidth: number }
  /** Cues: data (text is a new table), highlight (target is a row or column, empty for all), note (target is a row). */
  | {
      type: 'chart'; kind: ChartKind; width: number; height: number;
      /** A table as CSV: the first row names the columns, the first column names the rows. */
      data: string;
      title: string; source: string; prefix: string; suffix: string; seconds: number; values: boolean; colors: string[]; cues: Cue[];
    }
  /** Cues: set (text is "a = 3"), point, tangent and area (target is a curve, text is "x = 2" or "0..2"), highlight. */
  | {
      type: 'plot'; width: number; height: number;
      /** One curve a line, as `sin(x) : label`, and numbers that can change, as `a = 2`. */
      functions: string;
      x: [number, number]; y: [number, number]; seconds: number; colors: string[]; cues: Cue[];
    }
  /** Cues: show, highlight (targets are boxes, with commas), flow (target is "A -> B -> C", text rides along). */
  | { type: 'diagram'; width: number; height: number; source: string; flow: Flow; seconds: number; colors: string[]; cues: Cue[] }
  /** Cues: code (text is the new code; what stays, moves), highlight (target is lines such as "2-4", empty for all). */
  | { type: 'code'; width: number; height: number; code: string; language: Language; title: string; size: number; lines: boolean; typing: boolean; dark: boolean; cues: Cue[] }
  /** Cues: tex (text is the next formula; what stays, moves). `set` holds every formula used, ready to draw. */
  | { type: 'formula'; tex: string; size: number; color: string; width: number; height: number; writing: boolean; set: Record<string, Formula>; cues: Cue[] }
  /** Cues: tap, type, set, page, scroll, hover, toast, zoom. Targets are labels on the page or "x%, y%". */
  | {
      type: 'screen'; device: Device; width: number; height: number;
      /** Pages as text, a part a line. See `motion/screen.ts`. */
      source: string;
      url: string; dark: boolean; follow: boolean; cues: Cue[];
    }
  /** A fight or any other action staged in depth, that draws itself as ink and flat colour. Its frames count 24 to the second whatever the film's rate. See `space/`. */
  | Space
  | Physics;
export type Cued = Extract<Content, { cues: Cue[] }>;

export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'lighter';

/** The spine of a drawing: where it lies when the drawing is as drawn, and where it goes. Points are x, y, x, y… in layer space. */
export interface Bender { rest: number[]; keys: { frame: number; ease: Ease; to: number[] }[] }
/**
 * Something that is done to the finished picture of a layer. `amount` and `size` can be animated, by the scene's frames.
 * blur: size in pixels. glow: amount, size, colour. shade and rim: a shadow side and a lit edge for light that comes from `angle`,
 * as wide as `size` and as soft as `soft`. outline: size, colour. tint: amount of one colour over it. color: amount is saturation,
 * size is brightness (1 is as it is) and angle turns the hue. wave: amount in pixels, size is the length of a wave, soft its speed.
 */
export const EFFECTS = ['blur', 'glow', 'shade', 'rim', 'outline', 'tint', 'color', 'wave'] as const;
export type EffectKind = (typeof EFFECTS)[number];
export interface Effect { id: string; kind: EffectKind; off?: boolean; color: string; amount: Anim; size: Anim; angle: number; soft: number }

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  /** First frame shown and the frame after the last one shown, inside the scene. `end: null` means to the end. */
  start: number;
  end: number | null;
  /** Multiplane distance: 0 stays with the camera's plane, 1 is infinitely far, negative is nearer than the plane. */
  depth: number;
  /** Ignores the camera altogether: titles, frames. */
  pinned: boolean;
  blend: Blend;
  transform: Transform;
  motion?: Motion;
  /** How much of a frame the shutter stays open: what moves is blurred along its way. 0.5 is usual for film, 0 is off. */
  shutter?: number;
  /** A soft shadow under the layer, 0 to 1. */
  shadow?: number;
  /** Who holds it, and from when. Until then, and once it is put down, it lies where `transform` says. */
  held?: Held;
  /** The layer it goes along with, as a hand goes with an arm. A layer that belongs to a group is drawn with the group. */
  parent?: string;
  /** When that is a physics layer: the thing in it that carries this layer. Its place is then seen from the middle of that thing. */
  rides?: string;
  /** The point it turns and grows around, in layer space. Without it that is its own 0, 0. */
  pivot?: [number, number];
  /** Another layer cuts it: only what lies inside that layer is seen, or only what lies outside. That layer may be hidden. */
  mask?: { by: string; way: 'in' | 'out' };
  effects?: Effect[];
  /** Lines that live: how far they shake, in pixels, each time a new drawing would come, and for how many frames each lasts. */
  boil?: { by: number; hold: number };
  content: Content;
}

/** In `morph`, layers with the same name in both scenes travel from their old place to the new one. */
export const TRANSITIONS = ['cut', 'fade', 'crossfade', 'wipe', 'iris', 'slide', 'push', 'zoom', 'morph'] as const;
export type TransitionType = (typeof TRANSITIONS)[number];

export interface Scene {
  id: string;
  name: string;
  /** Length in frames. */
  duration: number;
  background: string;
  /** What happens, in words: the storyboard panel's caption and the agents' shared plan. */
  note: string;
  /** How this scene comes in. It overlaps the previous scene by `frames`. */
  transition: { type: TransitionType; frames: number };
  camera: Camera;
  /** Bottom to top. */
  layers: Layer[];
  /** Pots of the palette that hold another colour in this scene, such as at night. */
  light?: Record<string, string>;
}

export interface MouthCue {
  /** Seconds from the start of the clip. */
  t: number;
  /** 0 closed … 1 wide open. */
  open: number;
  /** 0 spread … 1 round. */
  round: number;
  /** What is said from here on, and how strongly. Lines from before there were sounds have only the two numbers above. */
  s?: Sound; k?: number;
}

export type SoundSource =
  | { type: 'asset'; assetId: string }
  | { type: 'sfx'; name: string; seed: number }
  | { type: 'music'; mood: string; seed: number }
  /** What a physics layer sounds like: every hit, by what it is made of. */
  | ({ type: 'hits' } & Hits)
  /** A line with no recording yet: captions and mouth movement only. */
  | { type: 'silent' };

export interface AudioClip {
  id: string;
  name: string;
  track: 'dialogue' | 'music' | 'sfx';
  /** The scene the clip moves with, or null for a clip placed on the whole film. */
  sceneId: string | null;
  start: number;
  /** Length in frames. */
  duration: number;
  /** Seconds skipped at the start of the source. */
  offset: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  loop: boolean;
  source: SoundSource;
  text: string;
  characterId: string | null;
  mouth: MouthCue[];
  /** How the line is said: how much the jaw and the lips move. 1 is usual. */
  manner?: { jaw: number; lips: number };
}

export interface Provenance {
  /** How the material came to be. */
  origin: 'imported' | 'recorded' | 'gateway' | 'rendered';
  /** Which gateway task made it, from what, and what it cost. */
  taskId?: string;
  model?: string;
  prompt?: string;
  costUsd?: number;
  gateway?: string;
  /** The file in the asset folder it was taken from, and which version of it. */
  file?: { path: string; etag: string };
}
/** Whose a piece of material is, and on what terms it may be used. */
export interface Rights { owner?: string; licence?: string; /** Until when it may be used, as a day. */ until?: string; /** The person whose face or voice it is, and where their consent is kept. */ person?: string; consent?: string }
/** What somebody said about a moment of the film, and what became of it. */
export interface Note {
  id: string;
  /** The scene and the frame inside it, so that a note stays with its picture when the film is cut anew. Null when it is about the whole film. */
  sceneId: string | null; frame: number;
  /** A spot in the picture, and what was drawn on it, in parts of its width and height. */
  spot?: [number, number]; lines?: number[][];
  text: string; by: string; at: string; state: 'open' | 'done' | 'kept';
  /** The version they were looking at. */
  version?: string; answers?: { by: string; at: string; text: string }[];
}
/** Somebody's word on one version. `print` says which film exactly, so that a later change shows. */
export interface Approval { by: string; at: string; verdict: 'approved' | 'changes'; words?: string; version: string; print: string }
/** What a client calls the film. It stands on the slate and in the names of delivered files. */
export interface Job { client?: string; code?: string; version?: string }
export interface Asset {
  id: string;
  name: string;
  kind: 'image' | 'audio' | 'video' | 'font' | /** A character in three dimensions. */ 'model';
  mime: string;
  size: number;
  width?: number;
  height?: number;
  seconds?: number;
  createdAt: string;
  provenance: Provenance;
  rights?: Rights;
  /** The layered file this piece was taken from, where it lay in it, and a mark that tells when the artist changed it. */
  sheet?: { file: string; path: string; box: [number, number, number, number]; of: [number, number]; mark: string };
  /** What can be seen in the picture, by name. */
  details?: Detail[];
}

export interface Project {
  format: '2d-animation';
  version: 1;
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  captions: boolean;
  /** The language it is spoken and written in, such as en or pt-BR. */
  language?: string;
  job?: Job;
  /** Every shot with its number, its work, who has it and until when. */
  plan?: Plan;
  /** Logline, script and style notes. */
  script: string;
  style: string;
  characters: Character[];
  scenes: Scene[];
  audio: AudioClip[];
  assets: Asset[];
  /** Movements copied from videos, for puppets. */
  motions?: Copied[];
  /** Figures drawn once as views, heads and hands, for puppets to play with. */
  sets?: CastSet[];
  /** Things of the prop box that have been drawn for this film. */
  things?: DrawnThing[];
  /** What a client allows machines to make for this film, and which language models worked on it. */
  machines?: MachineRules;
  hands?: Hand[];
  /** The rules of the client's brand, which the film is held against. */
  brand?: Brand;
  /** The film in other languages. */
  tongues?: Tongue[];
  /** Other picture shapes of this film, such as upright for phones. */
  views?: View[];
  /** Set on the way to the renderer, never saved: the film is drawn through a window of another shape. */
  framing?: { master: Project; view: View };
  notes?: Note[];
  approvals?: Approval[];
  /** Colours and letters for the whole film. A colour written as @accent follows it. */
  theme?: Theme;
  /** The palette the drawings are painted from. */
  pots?: Pot[];
  /** Poses of rigs, for every figure whose layers have the same names. */
  stances?: RigPose[];
}
export interface Theme { name: string; bg: string; surface: string; text: string; muted: string; accent: string; accent2: string; font: string; palette: string[] }

/** The part of CanvasRenderingContext2D the engine uses, so the same code draws in a browser and in Node. */
export type Ctx = CanvasRenderingContext2D;

export interface Pcm {
  sampleRate: number;
  channels: Float32Array[];
}

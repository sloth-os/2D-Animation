/** The film document. Plain JSON, so it can be saved, diffed, sent over MCP and edited by agents. */

export type Ease = 'linear' | 'hold' | 'in' | 'out' | 'inOut' | 'back' | 'bounce' | 'elastic';
export const EASES: Ease[] = ['linear', 'hold', 'in', 'out', 'inOut', 'back', 'bounce', 'elastic'];

export interface Key {
  frame: number;
  value: number;
  /** How the value travels from this key to the next one. */
  ease: Ease;
}
/** A number that may change over time. `value` applies while there are no keys. */
export interface Anim {
  value: number;
  keys: Key[];
}

export const TRANSFORM_PROPS = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity'] as const;
export type TransformProp = (typeof TRANSFORM_PROPS)[number];
export type Transform = Record<TransformProp, Anim>;

export const CAMERA_PROPS = ['x', 'y', 'zoom', 'rotation'] as const;
export type CameraProp = (typeof CAMERA_PROPS)[number];
export type Camera = Record<CameraProp, Anim>;

export type BrushTool = 'pencil' | 'ink' | 'marker' | 'eraser' | 'fill';
export interface Stroke {
  tool: BrushTool;
  color: string;
  size: number;
  /** Flat list: x, y, pressure (0..1), x, y, pressure… in layer space (0,0 is the layer's anchor). */
  points: number[];
}
/** One drawing, shown from `frame` until the next cel starts. An empty cel shows nothing. */
export interface Cel {
  id: string;
  frame: number;
  strokes: Stroke[];
}

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'polygon' | 'star' | 'heart' | 'bubble';
export type TextEffect = 'none' | 'typewriter' | 'rise' | 'pop';

export const ACTIONS = [
  'idle', 'walk', 'run', 'jump', 'wave', 'talk', 'point', 'think', 'cheer', 'dance', 'sit', 'sad', 'sleep', 'reach',
] as const;
export type Action = (typeof ACTIONS)[number];
export const EXPRESSIONS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'worried', 'sleepy', 'love'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export const SPECIES = ['person', 'cat', 'dog', 'bear', 'rabbit', 'robot'] as const;
export type Species = (typeof SPECIES)[number];
export const HAIR_STYLES = ['none', 'short', 'long', 'bun', 'curly', 'spiky', 'bob'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];
export const ACCESSORIES = ['none', 'glasses', 'hat', 'scarf', 'crown', 'cape', 'backpack'] as const;
export type Accessory = (typeof ACCESSORIES)[number];
export const BUILDS = ['child', 'adult', 'elder', 'big'] as const;
export type Build = (typeof BUILDS)[number];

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
}
export interface Character {
  id: string;
  name: string;
  description: string;
  look: Look;
  /** A gateway voice id for generated speech. */
  voice?: string;
}

export type Content =
  | { type: 'drawing'; cels: Cel[] }
  | {
      type: 'shape'; kind: ShapeKind; width: number; height: number; fill: string; stroke: string;
      strokeWidth: number; sides: number; radius: number;
    }
  | {
      type: 'text'; text: string; font: string; size: number; color: string; align: 'left' | 'center' | 'right';
      weight: number; outline: string; effect: TextEffect; width: number;
    }
  | { type: 'image'; assetId: string; width: number; height: number }
  | { type: 'video'; assetId: string; width: number; height: number; offset: number; loop: boolean }
  | { type: 'prop'; kind: string; width: number; height: number; colors: string[]; seed: number; speed: number }
  | {
      type: 'character'; characterId: string; facing: 'left' | 'right';
      actions: { frame: number; action: Action }[];
      expressions: { frame: number; expression: Expression }[];
    };

export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'lighter';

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
  content: Content;
}

export const TRANSITIONS = ['cut', 'fade', 'crossfade', 'wipe', 'iris', 'slide'] as const;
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
}

export interface MouthCue {
  /** Seconds from the start of the clip. */
  t: number;
  /** 0 closed … 1 wide open. */
  open: number;
  /** 0 spread … 1 round. */
  round: number;
}

export type SoundSource =
  | { type: 'asset'; assetId: string }
  | { type: 'sfx'; name: string; seed: number }
  | { type: 'music'; mood: string; seed: number }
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
}
export interface Asset {
  id: string;
  name: string;
  kind: 'image' | 'audio' | 'video';
  mime: string;
  size: number;
  width?: number;
  height?: number;
  seconds?: number;
  createdAt: string;
  provenance: Provenance;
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
  /** Logline, script and style notes. */
  script: string;
  style: string;
  characters: Character[];
  scenes: Scene[];
  audio: AudioClip[];
  assets: Asset[];
}

/** The part of CanvasRenderingContext2D the engine uses, so the same code draws in a browser and in Node. */
export type Ctx = CanvasRenderingContext2D;

export interface Pcm {
  sampleRate: number;
  channels: Float32Array[];
}

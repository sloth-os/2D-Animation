import { anim, clamp } from './anim.ts';
import { DEFAULT_LOOK, newCamera, newProject, newScene, newTransform, uid } from './defaults.ts';
import { PROPS } from './props.ts';
import {
  ACCESSORIES, ACTIONS, BUILDS, CAMERA_PROPS, EASES, EXPRESSIONS, HAIR_STYLES, SPECIES, TRANSFORM_PROPS, TRANSITIONS,
  type Anim, type Asset, type AudioClip, type Cel, type Character, type Content, type Layer, type Project, type Scene,
  type SoundSource, type Stroke,
} from './types.ts';

type Any = Record<string, unknown>;
const obj = (v: unknown): Any => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Any) : {});
const list = (v: unknown, max = 5000): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const num = (v: unknown, fallback: number, lo = -1e6, hi = 1e6) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
const int = (v: unknown, fallback: number, lo = 0, hi = 1e6) => Math.round(num(v, fallback, lo, hi));
const str = (v: unknown, fallback = '', max = 500) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const one = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
/** Colours reach canvas only, but keep them to plain colour syntax anyway. */
const color = (v: unknown, fallback: string) => (typeof v === 'string' && (v === '' || /^(#[0-9a-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%/a-z]+\))$/i.test(v)) ? v : fallback);

function animated(v: unknown, fallback: number): Anim {
  if (typeof v === 'number') return anim(num(v, fallback));
  const o = obj(v), seen = new Map<number, Anim['keys'][number]>();
  for (const k of list(o.keys).map(obj)) { const frame = int(k.frame, 0); seen.set(frame, { frame, value: num(k.value, fallback), ease: one(k.ease, EASES, 'inOut') }); }
  return { value: num(o.value, fallback), keys: [...seen.values()].sort((a, b) => a.frame - b.frame) };
}
const steps = <T>(v: unknown, make: (o: Any, frame: number) => T) => list(v).map(obj).map((o) => make(o, int(o.frame, 0))).sort((a, b) => (a as { frame: number }).frame - (b as { frame: number }).frame);

function stroke(v: unknown): Stroke {
  const o = obj(v), points = list(o.points, 60000).map((p) => num(p, 0));
  return { tool: one(o.tool, ['pencil', 'ink', 'marker', 'eraser', 'fill'] as const, 'ink'), color: color(o.color, '#222222'), size: num(o.size, 6, 0.2, 600), points: points.slice(0, points.length - (points.length % 3)) };
}
function content(v: unknown): Content | null {
  const o = obj(v), w = num(o.width, 200, 1, 20000), h = num(o.height, 140, 1, 20000);
  switch (o.type) {
    case 'drawing': {
      const seen = new Map<number, Cel>();
      for (const c of list(o.cels).map(obj)) { const frame = int(c.frame, 0); seen.set(frame, { id: str(c.id, '', 64) || uid('cel'), frame, strokes: list(c.strokes).map(stroke) }); }
      return { type: 'drawing', cels: [...seen.values()].sort((a, b) => a.frame - b.frame) };
    }
    case 'shape': return { type: 'shape', kind: one(o.kind, ['rect', 'ellipse', 'line', 'polygon', 'star', 'heart', 'bubble'] as const, 'rect'), width: w, height: h, fill: color(o.fill, '#e76f51'), stroke: color(o.stroke, ''), strokeWidth: num(o.strokeWidth, 0, 0, 400), sides: int(o.sides, 5, 3, 64), radius: num(o.radius, 0, 0, 5000) };
    case 'text': return { type: 'text', text: str(o.text, '', 5000), font: str(o.font, 'rounded', 40), size: num(o.size, 64, 4, 2000), color: color(o.color, '#1d2433'), align: one(o.align, ['left', 'center', 'right'] as const, 'center'), weight: int(o.weight, 700, 100, 900), outline: color(o.outline, ''), effect: one(o.effect, ['none', 'typewriter', 'rise', 'pop'] as const, 'none'), width: num(o.width, 0, 0, 20000) };
    case 'image': return { type: 'image', assetId: str(o.assetId, '', 64), width: w, height: h };
    case 'video': return { type: 'video', assetId: str(o.assetId, '', 64), width: w, height: h, offset: num(o.offset, 0, 0, 1e5), loop: bool(o.loop, false) };
    case 'prop': {
      const kind = str(o.kind, '', 40);
      return Object.hasOwn(PROPS, kind) ? { type: 'prop', kind, width: num(o.width, PROPS[kind].size[0], 1, 20000), height: num(o.height, PROPS[kind].size[1], 1, 20000), colors: list(o.colors, 8).map((c) => color(c, '')), seed: int(o.seed, 1), speed: num(o.speed, 1, 0, 20) } : null;
    }
    case 'character': return { type: 'character', characterId: str(o.characterId, '', 64), facing: one(o.facing, ['left', 'right'] as const, 'right'), actions: steps(o.actions, (a, frame) => ({ frame, action: one(a.action, ACTIONS, 'idle') })), expressions: steps(o.expressions, (a, frame) => ({ frame, expression: one(a.expression, EXPRESSIONS, 'neutral') })) };
    default: return null;
  }
}
function layer(v: unknown): Layer | null {
  const o = obj(v), c = content(o.content);
  if (!c) return null;
  const t = obj(o.transform), transform = newTransform(0, 0);
  for (const p of TRANSFORM_PROPS) transform[p] = animated(t[p], transform[p].value);
  return {
    id: str(o.id, '', 64) || uid('lay'), name: str(o.name, 'Layer', 120), visible: bool(o.visible, true), locked: bool(o.locked, false),
    start: int(o.start, 0), end: o.end === null || o.end === undefined ? null : int(o.end, 0), depth: num(o.depth, 0, -2, 1), pinned: bool(o.pinned, false),
    blend: one(o.blend, ['normal', 'multiply', 'screen', 'overlay', 'lighter'] as const, 'normal'), transform, content: c,
  };
}
function scene(v: unknown, base: Pick<Project, 'width' | 'height' | 'fps'>): Scene {
  const o = obj(v), t = obj(o.transition), c = obj(o.camera), camera = newCamera(base.width, base.height);
  for (const p of CAMERA_PROPS) camera[p] = animated(c[p], camera[p].value);
  return newScene(base, {
    id: str(o.id, '', 64) || uid('scn'), name: str(o.name, 'Scene', 120), duration: int(o.duration, base.fps * 4, 1, 200000), background: color(o.background, '#f4efe6'), note: str(o.note, '', 4000),
    transition: { type: one(t.type, TRANSITIONS, 'cut'), frames: int(t.frames, 0, 0, 1000) }, camera, layers: list(o.layers, 500).map(layer).filter((l) => l !== null),
  });
}
function source(v: unknown): SoundSource {
  const o = obj(v);
  if (o.type === 'asset') return { type: 'asset', assetId: str(o.assetId, '', 64) };
  if (o.type === 'sfx') return { type: 'sfx', name: str(o.name, 'pop', 40), seed: int(o.seed, 1) };
  if (o.type === 'music') return { type: 'music', mood: str(o.mood, 'calm', 40), seed: int(o.seed, 1) };
  return { type: 'silent' };
}
const clip = (v: unknown): AudioClip => {
  const o = obj(v);
  return {
    id: str(o.id, '', 64) || uid('aud'), name: str(o.name, 'Sound', 200), track: one(o.track, ['dialogue', 'music', 'sfx'] as const, 'sfx'), sceneId: typeof o.sceneId === 'string' ? o.sceneId : null,
    start: int(o.start, 0), duration: int(o.duration, 24, 1), offset: num(o.offset, 0, 0, 1e5), volume: num(o.volume, 1, 0, 4), fadeIn: int(o.fadeIn, 0), fadeOut: int(o.fadeOut, 0), loop: bool(o.loop, false),
    source: source(o.source), text: str(o.text, '', 4000), characterId: typeof o.characterId === 'string' ? o.characterId : null,
    mouth: list(o.mouth, 20000).map(obj).map((m) => ({ t: num(m.t, 0, 0, 1e5), open: num(m.open, 0, 0, 1), round: num(m.round, 0, 0, 1) })).sort((a, b) => a.t - b.t),
  };
};
const character = (v: unknown): Character => {
  const o = obj(v), l = obj(o.look), d = DEFAULT_LOOK;
  const c: Character = {
    id: str(o.id, '', 64) || uid('chr'), name: str(o.name, 'Character', 80), description: str(o.description, '', 2000),
    look: { species: one(l.species, SPECIES, d.species), build: one(l.build, BUILDS, d.build), hairStyle: one(l.hairStyle, HAIR_STYLES, d.hairStyle), accessory: one(l.accessory, ACCESSORIES, d.accessory), skin: color(l.skin, d.skin), hair: color(l.hair, d.hair), top: color(l.top, d.top), bottom: color(l.bottom, d.bottom), shoes: color(l.shoes, d.shoes), accessoryColor: color(l.accessoryColor, d.accessoryColor) },
  };
  if (typeof o.voice === 'string' && o.voice) c.voice = o.voice.slice(0, 128);
  return c;
};
const asset = (v: unknown): Asset | null => {
  const o = obj(v), p = obj(o.provenance), id = str(o.id, '', 64);
  if (!/^[\w-]+$/.test(id)) return null;
  const maybe = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined), text = (x: unknown, max = 4000) => (typeof x === 'string' ? x.slice(0, max) : undefined);
  return {
    id, name: str(o.name, 'Material', 200), kind: one(o.kind, ['image', 'audio', 'video'] as const, 'image'), mime: str(o.mime, 'application/octet-stream', 100), size: num(o.size, 0, 0, 1e12), width: maybe(o.width), height: maybe(o.height), seconds: maybe(o.seconds), createdAt: str(o.createdAt, '', 40),
    provenance: { origin: one(p.origin, ['imported', 'recorded', 'gateway', 'rendered'] as const, 'imported'), taskId: text(p.taskId, 200), model: text(p.model, 200), prompt: text(p.prompt), costUsd: maybe(p.costUsd), gateway: text(p.gateway, 300) },
  };
};
const unique = <T extends { id: string }>(items: T[], prefix: string): T[] => {
  const seen = new Set<string>();
  return items.map((item) => { if (seen.has(item.id)) item = { ...item, id: uid(prefix) }; seen.add(item.id); return item; });
};

/** Turn any JSON into a film that the editor can open. Files come from anywhere, so nothing in them is trusted. */
export function sanitize(input: unknown): Project {
  const o = obj(input);
  if (o.format !== '2d-animation') throw new Error('This is not a 2D Animation Studio film.');
  if (typeof o.version === 'number' && o.version > 1) throw new Error('This film was made with a newer version of the studio.');
  const base = { width: int(o.width, 1280, 64, 4096), height: int(o.height, 720, 64, 4096), fps: int(o.fps, 24, 1, 60) };
  const scenes = unique(list(o.scenes, 1000).map((s) => scene(s, base)), 'scn');
  return newProject({
    ...base, id: str(o.id, '', 64) || uid('prj'), name: str(o.name, 'Untitled film', 200), captions: bool(o.captions, false), script: str(o.script, '', 200000), style: str(o.style, '', 8000),
    characters: unique(list(o.characters, 200).map(character), 'chr'), scenes: scenes.length ? scenes.map((s) => ({ ...s, layers: unique(s.layers, 'lay') })) : [newScene(base, { name: 'Scene 1' })],
    audio: unique(list(o.audio, 2000).map(clip), 'aud'), assets: list(o.assets, 5000).map(asset).filter((a) => a !== null),
  });
}

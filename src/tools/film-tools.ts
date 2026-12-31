import { describeSpace } from '../engine/space/direct.ts';
import type { Version } from '../notes/versions.ts';
import type { Variant } from '../deliver/variants.ts';
import type { DeliveryRecord } from '../deliver/papers.ts';
import { seatHeight } from '../engine/character.ts';
import { upright } from '../engine/animal.ts';
import { loudness, truePeak } from '../review/loudness.ts';
import type { Sight } from '../review/find.ts';
import type { Draft } from 'immer';
import { anim, clamp, sample, setKey } from '../engine/anim.ts';
import { checkFilm } from '../engine/check.ts';
import { cutOut } from '../engine/cutout.ts';
import { newCharacter, newClip, newLayer, newScene, newShape, newText, uid } from '../engine/defaults.ts';
import { face } from '../engine/go.ts';
import { filmLength, overlap, spans } from '../engine/film.ts';
import { mouthFromAudio, mouthFromText, speechSeconds } from '../engine/lipsync.ts';
import { isCued } from '../engine/motion/cues.ts';
import { newMotion } from '../engine/motion/enter.ts';
import { canHold } from '../engine/hold.ts';
import { lookFor } from '../engine/motion/theme.ts';
import { edgeAt, PROPS, type PropDef } from '../engine/props.ts';
import { type Resources, layerCorners } from '../engine/render.ts';
import { named, without } from '../engine/cels.ts';
import { leave } from '../engine/belong.ts';
import { simplify, taper } from '../engine/strokes.ts';
import { canHaveHead, headForLook, HEADS } from '../engine/face/clean.ts';
import type { HeadLook } from '../engine/face/head.ts';
import { MOOD_GROUPS, SIGNS } from '../engine/face/look.ts';
import { makeSfx, MOODS, SFX } from '../engine/synth.ts';
import {
  ACCESSORIES, ACTIONS, BUILDS, CAMERA_PROPS, EASES, EXPRESSIONS, GRAINS, HAIR_STYLES, LOOPS, MOVES, SHAPES, SPECIES, STANCES, TEXT_EFFECTS, TRANSITIONS,
  type Action, type Cel, type Character, type Ease, type Expression, type Layer, type Look, type Pcm, type Project, type Scene, type TransitionType,
} from '../engine/types.ts';
import type { Store } from '../state/store.ts';
import type { VectorOptions } from '../engine/vectorize.ts';
import { verdict, type Matching, type Pair } from '../engine/between/bend.ts';
import type { Rigging } from '../pose/rigging.ts';
import { S, type Schema } from './schema.ts';

export interface ToolImage { data: string; mimeType: string }
export interface ToolResult { text: string; images?: ToolImage[] }
/** What a tool may reach besides the film: things only the running studio can do. */
export interface ToolHost {
  store: Store;
  /** Draw a frame of a scene as a PNG or JPEG. */
  renderFrame?(sceneIndex: number, frame: number, width: number): Promise<ToolImage>;
  signal?: AbortSignal;
  /** The pictures of the film and paper to draw on, to look at a layer by itself. */
  media?: Resources;
  /** Kept versions of the film, the newest last. */
  versions?: { list(): Promise<Version[]>; keep(o: { name?: string; note?: string }): Promise<Version> };
  /** One recording of the material. */
  sound?(assetId: string): Pcm | null;
  /** Make a delivery in a folder of its own. */
  deliverTo?(to: string, height?: number, variants?: Variant[]): Promise<{ folder: string; records: { variant: string; record: DeliveryRecord }[] }>;
  /** Draw a moment of the film in another shape or language. */
  renderAny?(film: Project, frame: number, width: number): Promise<ToolImage>;
  /** The whole sound of the film as it will be heard. */
  mix?(film?: Project): Promise<Pcm | null>;
  /** Go through the finished picture and sound of the film, or of some frames of it, frame by frame. */
  review?(o: { from?: number; to?: number; look: boolean }): Promise<ToolResult>;
  /** Paint a picture of the material anew, as a new piece of material with see-through parts. The painter may say which part to keep. */
  repaint?(assetId: string, name: string, painter: (p: { data: Uint8ClampedArray; width: number; height: number }) => { x: number; y: number; width: number; height: number } | null): Promise<{ id: string; name: string; width?: number; height?: number }>;
  /** Turn a picture of the material into shapes, as a new piece of material. */
  vectorize?(assetId: string, name: string, options: VectorOptions): Promise<{ id: string; name: string; width?: number; height?: number; size: number; shapes: number }>;
  /** Look for joints in pictures and videos of the material. */
  rigging?: Rigging;
  /** The pictures of the material, to be looked at with a ruler on them. */
  sight?: Sight;
  /** Pieces that are kept for every film: figures with all their parts, and scenes. */
  pieces?: Pieces;
  /** Match two drawings beside the studio, so that one can be bent into the other. */
  match?(pair: Pair): Promise<Matching>;
}
export interface Pieces { list(): Promise<{ id: string; name: string; scenes: number; layers: number }[]>; keep(o: { scene: string; layers?: string[]; name: string }): Promise<{ id: string; name: string }>; use(id: string, at: { scene: string; frame: number }): Promise<string[]> }
export interface Tool<H extends ToolHost = ToolHost> {
  name: string;
  title: string;
  description: string;
  parameters: Schema;
  /** Changes nothing. */
  readOnly?: boolean;
  /** Removes something the person made. Undo brings it back. */
  destructive?: boolean;
  /** Asks a provider for generated material, which can cost money. */
  spends?: boolean;
  /** Comes from another MCP server, which checks its own arguments. */
  external?: boolean;
  run(args: any, host: H): Promise<ToolResult> | ToolResult;
}

export class ToolError extends Error {}
export const fail = (message: string): never => { throw new ToolError(message); };

export function findScene(project: Project, ref: unknown): Scene {
  const scenes = project.scenes, text = String(ref ?? '').trim();
  const byNumber = /^#?\d+$/.test(text) ? scenes[Number(text.replace('#', '')) - 1] : undefined;
  return scenes.find((s) => s.id === text) ?? scenes.find((s) => s.name.toLowerCase() === text.toLowerCase()) ?? byNumber
    ?? fail(`There is no scene "${text}". The film has: ${scenes.map((s, i) => `${i + 1} "${s.name}"`).join(', ')}`);
}
export function findLayer(scene: Scene, ref: unknown): Layer {
  const text = String(ref ?? '').trim(), named = scene.layers.filter((l) => l.name.toLowerCase() === text.toLowerCase());
  if (named.length > 1 && !scene.layers.some((l) => l.id === text)) fail(`${named.length} layers are called "${text}". Use an id: ${named.map((l) => l.id).join(', ')}`);
  return scene.layers.find((l) => l.id === text) ?? named[0]
    ?? fail(`Scene "${scene.name}" has no layer "${text}". It has: ${scene.layers.map((l) => `"${l.name}"`).join(', ') || 'none'}`);
}
export function findCharacter(project: Project, ref: unknown): Character {
  const text = String(ref ?? '').trim();
  return project.characters.find((c) => c.id === text) ?? project.characters.find((c) => c.name.toLowerCase() === text.toLowerCase())
    ?? fail(`There is no character "${text}". The cast is: ${project.characters.map((c) => c.name).join(', ') || 'empty'}`);
}
export const inScene = (d: Draft<Project>, id: string) => d.scenes.find((s) => s.id === id)!;
export const inLayer = (d: Draft<Project>, scene: string, layer: string) => inScene(d, scene).layers.find((l) => l.id === layer)!;
/** The puppet of a character in a scene. */
function puppet(project: Project, scene: Scene, ref: unknown): Layer {
  const byLayer = scene.layers.find((l) => l.content.type === 'character' && (l.id === ref || l.name.toLowerCase() === String(ref).toLowerCase()));
  if (byLayer) return byLayer;
  const who = findCharacter(project, ref);
  return scene.layers.find((l) => l.content.type === 'character' && l.content.characterId === who.id) ?? fail(`${who.name} is not in scene "${scene.name}". Add them with place_character first.`);
}

export const sec = (frames: number, fps: number) => Math.round((frames / fps) * 100) / 100;
export const json = (v: unknown): ToolResult => ({ text: JSON.stringify(v) });
const freeName = (scene: Scene, wanted: string) => { let name = wanted, i = 2; while (scene.layers.some((l) => l.name === name)) name = `${wanted} ${i++}`; return name; };

const LOOK = {
  species: S.one(SPECIES), stance: S.one(STANCES, 'Animals stand upright like people, or go on all fours. A rooster is always a bird'), beard: S.bool('For a person, in the hair colour'), build: S.one(BUILDS), skin: S.color('Skin or fur colour, #rrggbb'), hair: S.color('Hair colour'), hair_style: S.one(HAIR_STYLES),
  top: S.color('Colour of the top'), bottom: S.color('Colour of trousers or skirt'), shoes: S.color('Shoe colour'), accessory: S.one(ACCESSORIES), accessory_color: S.color('Accessory colour'),
};
const lookOf = (a: any): Partial<Look> => {
  const out: Record<string, unknown> = {};
  for (const [from, to] of [['species', 'species'], ['build', 'build'], ['skin', 'skin'], ['hair', 'hair'], ['hair_style', 'hairStyle'], ['top', 'top'], ['bottom', 'bottom'], ['shoes', 'shoes'], ['accessory', 'accessory'], ['accessory_color', 'accessoryColor'], ['stance', 'stance'], ['beard', 'beard']]) if (a[from] != null) out[to] = a[from];
  return out as Partial<Look>;
};
export const SCENE = S.ref('Scene id, name or number (1 is the first)');
export const AT = S.num('Seconds from the start of the scene', 0);
export const PLACE = {
  x: S.num('Pixels from the left edge of the picture'), y: S.num('Pixels from the top edge'), scale: S.num('1 is normal size', 0.01, 50), rotation: S.num('Degrees'), opacity: S.num(undefined, 0, 1),
  depth: S.num('0 moves with the camera plane, 0.9 is far background, negative is close foreground', -2, 1), name: S.str('Layer name'), start: S.num('Seconds into the scene when it appears', 0), end: S.num('Seconds into the scene when it goes', 0),
  behind: S.str('Put it just below this layer. By default it goes on top'),
  enter: S.one(MOVES, 'How it arrives'), enter_seconds: S.num(undefined, 0.02, 20), exit: S.one(MOVES, 'How it leaves'), exit_seconds: S.num(undefined, 0.02, 20), loop: S.one(LOOPS, 'How it moves while it stays'), shadow: S.num('Soft shadow under it', 0, 1), motion_blur: S.num('Blur along its way when it or the camera moves fast. 0.5 is usual, 1 to 2 is a smear, 0 is off', 0, 4),
};
/** Entrance, exit, idle movement and shadow, for tools that add or change a layer. */
export function setMotion(l: Layer | Draft<Layer>, a: any, fps: number) {
  if (a.motion_blur != null) { if (a.motion_blur) l.shutter = a.motion_blur; else delete l.shutter; }
  if (a.shadow != null) { if (a.shadow) l.shadow = a.shadow; else delete l.shadow; }
  if (a.enter == null && a.exit == null && a.loop == null && a.enter_seconds == null && a.exit_seconds == null) return;
  const m = l.motion ?? newMotion(fps);
  l.motion = { enter: a.enter ?? m.enter, exit: a.exit ?? m.exit, loop: a.loop ?? m.loop, enterFrames: a.enter_seconds != null ? Math.max(1, Math.round(a.enter_seconds * fps)) : m.enterFrames, exitFrames: a.exit_seconds != null ? Math.max(1, Math.round(a.exit_seconds * fps)) : m.exitFrames };
}
/** Common placing for every "add something to a scene" tool. */
const lit = (cues: { at: number; on: boolean }[], def: PropDef | null, fps: number) => (def?.light ? cues.map((q) => ({ frame: Math.round(q.at * fps), on: q.on })).sort((x, y) => x.frame - y.frame) : fail(`${def?.label ?? 'This'} gives no light. A lantern, a street lamp, a campfire and a lighthouse do.`));
const OPEN = 'Only sea, ground, hills, beach and desert take top.';
const MAX_VOLUME = 12;
export function insert(store: Store, sceneId: string, layer: Layer, a: any, label: string): ToolResult {
  const project = store.project, scene = project.scenes.find((s) => s.id === sceneId)!, t = layer.transform;
  layer.name = freeName(scene, a.name || layer.name);
  if (a.scale != null) { t.scaleX = anim(a.scale); t.scaleY = anim(a.scale); }
  if (a.rotation != null) t.rotation = anim(a.rotation);
  if (a.opacity != null) t.opacity = anim(a.opacity);
  if (a.depth != null) layer.depth = a.depth;
  setMotion(layer, a, project.fps);
  if (a.start != null) layer.start = Math.round(a.start * project.fps);
  if (a.end != null) layer.end = Math.round(a.end * project.fps);
  if (layer.end !== null && layer.end <= layer.start) fail('end must be after start');
  const below = a.behind ? findLayer(scene, a.behind).id : null;
  store.update(label, (d) => {
    const layers = inScene(d, sceneId).layers, i = below ? layers.findIndex((l) => l.id === below) : layers.length;
    layers.splice(i, 0, layer as Draft<Layer>);
  });
  return json({ layer: layer.name, id: layer.id, scene: scene.name });
}

/** Charts, code and the like as an agent reads them: the text they are made of, and their cues in scene time. */
function describeBlock(c: Exclude<Layer['content'], { type: 'physics' | 'group' | 'drawing' | 'shape' | 'text' | 'image' | 'video' | 'prop' | 'character' | 'puppet' }>, start: number, fps: number) {
  const { type: _t, ...rest } = c, out: Record<string, unknown> = { ...rest }; delete out.set; delete out.cues;
  for (const k of ['colors', 'source', 'title', 'prefix', 'suffix', 'url']) if (out[k] === '' || (Array.isArray(out[k]) && !(out[k] as unknown[]).length)) delete out[k];
  if (isCued(c) && c.cues.length) out.cues = c.cues.map((q) => ({ at: sec(start + q.frame, fps), do: q.do, ...(q.target && { target: q.target }), ...(q.text && { text: q.text.length > 400 ? `${q.text.slice(0, 400)}…` : q.text }) }));
  return out;
}
export function describeLayer(project: Project, scene: Scene, layer: Layer) {
  const c = layer.content, fps = project.fps, t = layer.transform, now = (p: keyof typeof t) => Math.round(sample(t[p], layer.start) * 100) / 100;
  const keys: Record<string, unknown> = {};
  for (const p of Object.keys(t) as (keyof typeof t)[]) if (t[p].keys.length) keys[p] = t[p].keys.map((k) => [sec(k.frame, fps), Math.round(k.value * 100) / 100, k.ease]);
  const q = layerCorners(project, scene, layer, layer.start);
  const detail = c.type === 'character' ? { character: project.characters.find((x) => x.id === c.characterId)?.name, facing: c.facing, actions: c.actions.map((x) => [sec(x.frame, fps), x.action]), expressions: c.expressions.map((x) => [sec(x.frame, fps), x.expression]), ...(c.looks?.length && { face_cues: c.looks.map((x) => sec(x.frame, fps)) }) }
    : c.type === 'drawing' ? { drawings: c.cels.map((x) => ({ at: sec(x.frame, fps), called: named(c.cels).get(x.id), ...(x.like ? { shown_again: true } : { strokes: x.strokes.length }), ...(x.role && { role: x.role }) })), ...(c.bend && { bends_at: c.bend.keys.map((k) => sec(k.frame, fps)) }) }
    : c.type === 'physics' ? { bodies: c.bodies.length, joints: c.joints.length, fill: c.pours.map((q) => q.kind), look: c.look.style, more: 'get_physics' } : c.type === 'space' ? describeSpace(c, true) : c.type === 'group' ? { holds: scene.layers.filter((l) => l.parent === layer.id).map((l) => l.name) } : c.type === 'text' ? { text: c.text, size: c.size, color: c.color } : c.type === 'prop' ? { kind: c.kind, colors: c.colors, ...(c.light && { light: c.light.map((q) => ({ at: sec(q.frame, fps), on: q.on })) }) } : c.type === 'shape' ? { shape: c.kind, fill: c.fill, size: [c.width, c.height] }
    : c.type === 'puppet' ? { ...(c.set && { set: project.sets?.find((q) => q.id === c.set)?.name ?? c.set, faces: (c.turns ?? []).map((x) => [sec(x.frame + layer.start, fps), x.yaw]), ...(c.wears?.length && { wears: c.wears.map((x) => ({ at: sec(x.frame + layer.start, fps), head: x.head ?? 'auto', left_hand: x.left ?? 'auto', right_hand: x.right ?? 'auto', ...(x.turn && { head_turn: x.turn }), ...(x.pose && { pose: x.pose }) })) }) }), asset: c.assetId, size: [c.width, c.height], facing: c.rig.facing, does: c.acts.map((x) => [sec(x.frame + layer.start, fps), project.motions?.find((m) => m.id === x.act)?.name ?? x.act, x.strength, x.speed]), ...(c.poses.length && { posed_at: c.poses.map((x) => sec(x.frame + layer.start, fps)) }), ...(c.rig.sure !== undefined && { joints_sure: c.rig.sure }), face: !!c.rig.face, ...(c.looks?.length && { looks_at: c.looks.map((x) => sec(x.frame + layer.start, fps)) }), life: c.life, ...(c.hold > 1 && { hold: c.hold }), ...(c.characterId && { speaks_for: project.characters.find((x) => x.id === c.characterId)?.name }) }
    : c.type === 'image' || c.type === 'video' ? { asset: c.assetId, size: [c.width, c.height], ...(c.type === 'video' && c.time && { shows: c.time.keys.map((k) => [sec(k.frame + layer.start, fps), k.value, k.ease]) }), ...(c.type === 'video' && c.hold && { hold: c.hold }), ...(c.type === 'image' && c.poses && { poses: c.poses.map((q) => [sec(q.frame + layer.start, fps), q.assetId, ...(q.bend ? [`bent for ${sec(q.bend.over, fps)} s: ${verdict(q.bend)}`] : [])]) }) } : describeBlock(c, layer.start, fps);
  return {
    id: layer.id, name: layer.name, type: c.type, ...detail, x: now('x'), y: now('y'), scale: now('scaleX'), rotation: now('rotation'), opacity: now('opacity'), depth: layer.depth,
    ...(q && { box_on_screen: [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))].map(Math.round) }),
    start: sec(layer.start, fps), end: layer.end === null ? null : sec(layer.end, fps), ...(Object.keys(keys).length && { keys }), ...(layer.motion && { enter: layer.motion.enter, exit: layer.motion.exit, loop: layer.motion.loop }), ...(layer.shadow && { shadow: layer.shadow }), ...(layer.parent && { goes_with: scene.layers.find((l) => l.id === layer.parent)?.name }), ...(layer.mask && { cut_by: scene.layers.find((l) => l.id === layer.mask!.by)?.name, seen: layer.mask.way === 'in' ? 'inside' : 'outside' }), ...(layer.effects?.length && { effects: layer.effects.map((e) => e.kind) }), ...(layer.held && { held: layer.held.keys.map((k) => ({ at: sec(k.frame, fps), by: k.by ? scene.layers.find((l) => l.id === k.by)?.name ?? k.by : 'nobody', ...(k.by && { hand: k.hand, way: k.way }) })) }), ...(!layer.visible && { hidden: true }), ...(layer.locked && { locked: true }),
  };
}
const describeClip = (project: Project, c: Project['audio'][number]) => ({
  id: c.id, name: c.name, track: c.track, at: sec(c.start, project.fps), seconds: sec(c.duration, project.fps), volume: c.volume,
  ...(c.text && { text: c.text, character: project.characters.find((x) => x.id === c.characterId)?.name ?? null, voiced: c.source.type !== 'silent' }),
  ...(c.source.type === 'sfx' && { sound: c.source.name }), ...(c.source.type === 'music' && { mood: c.source.mood }), ...(c.source.type === 'asset' && { asset: c.source.assetId }),
});
export function outline(project: Project) {
  const all = spans(project), fps = project.fps;
  return {
    name: project.name, size: [project.width, project.height], fps, seconds: sec(filmLength(project), fps), captions: project.captions, ...(project.theme && { theme: project.theme.name }), script: project.script, style: project.style,
    characters: project.characters.map((c) => ({ id: c.id, name: c.name, description: c.description, look: c.look, voice: c.voice })),
    scenes: project.scenes.map((s, i) => ({
      number: i + 1, id: s.id, name: s.name, starts_at: sec(all[i].start, fps), seconds: sec(s.duration, fps), note: s.note,
      ...(s.transition.type !== 'cut' && { transition: s.transition.type, transition_seconds: sec(overlap(project, i), fps) }), layers: s.layers.map((l) => l.name),
      sound: project.audio.filter((c) => c.sceneId === s.id).map((c) => describeClip(project, c)),
    })),
    ...(project.motions?.length && { copied_movements: project.motions.map((m) => ({ id: m.id, name: m.name, seconds: Math.round((m.frames.length / m.fps) * 10) / 10, loops: m.loop })) }), film_sound: project.audio.filter((c) => !c.sceneId).map((c) => describeClip(project, c)), assets: project.assets.length,
  };
}

export const tool = (t: Tool): Tool => t;
export const filmTools: Tool[] = [
  tool({
    name: 'get_film', title: 'Read the film', readOnly: true, description: 'Read the whole film in outline: settings, script, cast, every scene with its layers and sounds. Start here.', parameters: S.obj({}),
    run: (_a, { store }) => json(outline(store.project)),
  }),
  tool({
    name: 'get_scene', title: 'Read a scene', readOnly: true, description: 'Read one scene in full: every layer bottom to top with position, box on screen, keys and actions, the camera, and the sounds.', parameters: S.obj({ scene: SCENE }, ['scene']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), camera: Record<string, unknown> = {};
      for (const k of CAMERA_PROPS) camera[k] = s.camera[k].keys.length ? s.camera[k].keys.map((x) => [sec(x.frame, p.fps), x.value, x.ease]) : s.camera[k].value;
      return json({ id: s.id, number: p.scenes.indexOf(s) + 1, name: s.name, seconds: sec(s.duration, p.fps), background: s.background, note: s.note, transition: s.transition.type, picture: [p.width, p.height], camera, layers: s.layers.map((l) => describeLayer(p, s, l)), sound: p.audio.filter((c) => c.sceneId === s.id).map((c) => describeClip(p, c)) });
    },
  }),
  tool({
    name: 'list_library', title: 'List the offline library', readOnly: true, description: 'List what the studio can draw and play with no network: scenery, objects, weather and action effects for add_prop, moving backgrounds for motion graphics, sound effects and music moods for add_sound, and character actions, expressions and looks. For charts, diagrams, code, formulas, app screens, icons, themes and ready-made scenes see list_motion.', parameters: S.obj({}),
    run: () => {
      const props: Record<string, unknown> = {};
      for (const [k, p] of Object.entries(PROPS)) if (k !== 'lamp') (props[p.group] ??= {} as any)[k as never] = { size: p.size, colors: p.parts, ...(p.edge && { top: 'yes' }), ...(p.light && { light: 'yes' }), ...(p.note && { note: p.note }) } as never;
      return json({ props, sound_effects: Object.fromEntries(Object.entries(SFX).map(([k, v]) => [k, { seconds: v.seconds, loops: !!v.loop }])), music_moods: Object.keys(MOODS), actions: ACTIONS, expressions: EXPRESSIONS, moods_of_a_face: MOOD_GROUPS, signs_over_a_head: SIGNS, heads: Object.keys(HEADS), species: SPECIES, stances: STANCES, builds: BUILDS, hair_styles: HAIR_STYLES, accessories: ACCESSORIES, transitions: TRANSITIONS, eases: EASES, character_height: 'An adult is about 400 px tall at scale 1, a child about 310. x, y is the point on the ground between the feet.' });
    },
  }),
  tool({
    name: 'update_film', title: 'Change the film settings', description: 'Change the film name, script, visual style notes, captions, picture size or frame rate. Changing the size does not move what is already placed.',
    parameters: S.obj({ name: S.str(), script: S.str('The screenplay'), style: S.str('Visual style notes used for every generated picture'), captions: S.bool('Burn the spoken lines into the picture'), language: S.str('The language that is spoken, such as en, de, ja or pt-BR. Mouths and feelings are read by it'), width: S.int(undefined, 64, 4096), height: S.int(undefined, 64, 4096), fps: S.int(undefined, 1, 60) }),
    run: (a, { store }) => {
      store.update('Change film settings', (d) => {
        // A camera that looks at the middle keeps looking at the middle.
        for (const [axis, was, now] of [['x', d.width, a.width], ['y', d.height, a.height]] as const) if (now) for (const s of d.scenes) for (const k of [s.camera[axis], ...s.camera[axis].keys]) if (k.value === was / 2) k.value = now / 2;
        for (const k of ['name', 'script', 'style', 'captions', 'width', 'height'] as const) if (a[k] != null) (d as any)[k] = a[k];
        if (a.language) { if (!/^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(a.language)) throw new ToolError(`"${a.language}" is no language code. Use one such as en, de, ja or pt-BR.`); d.language = a.language; }
        if (a.fps && a.fps !== d.fps) changeFps(d, a.fps);
      });
      return json({ ok: true });
    },
  }),
  tool({
    name: 'add_scene', title: 'Add a scene', description: 'Add an empty scene. A transition blends it over the end of the previous scene.',
    parameters: S.obj({ name: S.str(), seconds: S.num('Length', 0.1, 3600), background: S.color('Paper colour behind all layers, #rrggbb'), note: S.str('What happens, for the storyboard'), transition: S.one(TRANSITIONS), transition_seconds: S.num(undefined, 0, 10), position: S.int('1 puts it first. By default it goes last', 1) }, ['name', 'seconds']),
    run: (a, { store }) => {
      const p = store.project, scene = newScene(p, { name: a.name, duration: Math.max(1, Math.round(a.seconds * p.fps)), note: a.note ?? '', ...(a.background && { background: a.background }), transition: { type: (a.transition ?? 'cut') as TransitionType, frames: Math.round((a.transition_seconds ?? 0.5) * p.fps) } });
      // A new film starts with one blank scene; the first real scene takes its place.
      const blank = p.scenes.length === 1 && !p.scenes[0].layers.length && !p.scenes[0].note && !p.audio.length;
      store.update(`Add scene ${a.name}`, (d) => { if (blank) d.scenes = [scene as Draft<Scene>]; else d.scenes.splice(a.position ? a.position - 1 : d.scenes.length, 0, scene as Draft<Scene>); });
      return json({ scene: scene.name, id: scene.id, number: store.project.scenes.findIndex((s) => s.id === scene.id) + 1 });
    },
  }),
  tool({
    name: 'update_scene', title: 'Change a scene', description: 'Change a scene: name, length, background, storyboard note, transition, or place in the film.',
    parameters: S.obj({ scene: SCENE, name: S.str(), seconds: S.num(undefined, 0.1, 3600), background: S.color(), note: S.str(), transition: S.one(TRANSITIONS), transition_seconds: S.num(undefined, 0, 10), position: S.int('New place in the film, 1 is first', 1) }, ['scene']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene);
      store.update(`Change scene ${s.name}`, (d) => {
        const x = inScene(d, s.id);
        for (const k of ['name', 'background', 'note'] as const) if (a[k] != null) x[k] = a[k];
        if (a.seconds != null) x.duration = Math.max(1, Math.round(a.seconds * p.fps));
        if (a.transition) x.transition.type = a.transition;
        if (a.transition_seconds != null) x.transition.frames = Math.round(a.transition_seconds * p.fps);
        else if (a.transition && a.transition !== 'cut' && !x.transition.frames) x.transition.frames = Math.round(p.fps / 2);
        if (a.position) { const i = d.scenes.findIndex((y) => y.id === s.id); d.scenes.splice(a.position - 1, 0, d.scenes.splice(i, 1)[0]); }
      });
      return json({ ok: true });
    },
  }),
  tool({
    name: 'duplicate_scene', title: 'Copy a scene', description: 'Copy a scene with its layers and sounds, right after the original. Good for a new shot of the same place.', parameters: S.obj({ scene: SCENE, name: S.str() }, ['scene']),
    run: (a, { store }) => {
      const s = findScene(store.project, a.scene), copy = copyScene(s, a.name || `${s.name} copy`);
      store.update(`Copy scene ${s.name}`, (d) => {
        d.scenes.splice(d.scenes.findIndex((x) => x.id === s.id) + 1, 0, copy as Draft<Scene>);
        for (const c of store.project.audio) if (c.sceneId === s.id) d.audio.push({ ...structuredClone(c), id: uid('aud'), sceneId: copy.id });
      });
      return json({ scene: copy.name, id: copy.id });
    },
  }),
  tool({
    name: 'copy_set', title: 'Take over the set of another scene', description: 'Copy the place of one scene into another: its scenery, objects, lights, weather and paper colour, without the people, the words and what somebody carries. So a place that comes back looks the same. A light that has gone out by the end of an earlier scene stays out. What the scene has already stays in front of it.',
    parameters: S.obj({ from: S.ref('The scene that shows the place'), to: S.ref('The scene that needs it') }, ['from', 'to']),
    run: (a, { store }) => {
      const p = store.project, from = findScene(p, a.from), to = findScene(p, a.to); if (from.id === to.id) fail('Give two different scenes.');
      const set = from.layers.filter((l) => !(canHold(l) as boolean) && (!l.pinned || l.content.type === 'prop') && l.content.type !== 'text' && !l.held?.keys.length); if (!set.length) fail(`"${from.name}" has no set yet.`);
      // Everything stands still as it was at the start: what happened there belongs to that scene. But a light that went out is still out afterwards.
      const later = p.scenes.indexOf(to) > p.scenes.indexOf(from), burns = (light: { frame: number; on: boolean }[]) => (later ? light[light.length - 1].on : light[0].frame <= 0 ? light[0].on : !light[0].on);
      const still = set.map((l) => { const c = structuredClone(l) as Draft<Layer>; c.id = uid('lay'); c.start = 0; c.end = null; for (const k of Object.keys(c.transform) as (keyof typeof c.transform)[]) c.transform[k] = anim(sample(l.transform[k], l.start)); delete c.held; if (c.content.type === 'prop' && c.content.light) c.content.light = [{ frame: 0, on: burns(c.content.light) }]; return c; });
      store.update(`Take over the set of ${from.name}`, (d) => { const x = inScene(d, to.id); for (const c of still) if (x.layers.some((l) => l.name === c.name)) c.name = freeName(x as Scene, c.name); x.background = from.background; x.layers.unshift(...still); });
      return json({ copied: still.map((l) => l.name), left_out: from.layers.filter((l) => !set.includes(l)).map((l) => l.name) });
    },
  }),
  tool({
    name: 'delete_scene', title: 'Delete a scene', destructive: true, description: 'Delete a scene with its layers and sounds. Undo brings it back.', parameters: S.obj({ scene: SCENE }, ['scene']),
    run: (a, { store }) => { const s = findScene(store.project, a.scene); if (store.project.scenes.length === 1) fail('A film needs at least one scene.'); store.update(`Delete scene ${s.name}`, (d) => removeScene(d, s.id)); return json({ deleted: s.name }); },
  }),
  tool({
    name: 'add_character', title: 'Cast a character', description: 'Add a character to the cast. The puppet is drawn in code, acts and lip-syncs offline, and looks the same in every scene. Then use place_character. design_face changes its face; act_face and play_line act with it.',
    parameters: S.obj({ name: S.str(), description: S.str('Who they are, in a sentence'), ...LOOK, voice: S.str('Voice id from list_voices, for generated speech'), simple_face: S.bool('A simple round face from the side, in place of a full one that turns to every side and shows every feeling') }, ['name']),
    run: (a, { store }) => {
      if (store.project.characters.some((c) => c.name.toLowerCase() === a.name.toLowerCase())) fail(`${a.name} is already in the cast. Use update_character.`);
      const c = newCharacter(a.name, lookOf(a), a.description ?? ''); if (a.voice) c.voice = a.voice; if (!a.simple_face && canHaveHead(c.look)) c.look.face = headForLook(c.look);
      store.update(`Cast ${a.name}`, (d) => { d.characters.push(c); });
      return json({ character: c.name, id: c.id });
    },
  }),
  tool({
    name: 'update_character', title: 'Change a character', description: 'Change a character’s name, look, description or voice in every scene at once.', parameters: S.obj({ character: S.str('Name or id'), name: S.str(), description: S.str(), ...LOOK, voice: S.str() }, ['character']),
    run: (a, { store }) => {
      const c = findCharacter(store.project, a.character);
      store.update(`Change ${c.name}`, (d) => { const x = d.characters.find((y) => y.id === c.id)!; const was = x.look.face; Object.assign(x.look, lookOf(a)); if (was) { if (!canHaveHead(x.look)) delete x.look.face; else if (a.species && a.species !== c.look.species) x.look.face = headForLook(x.look) as Draft<HeadLook>; else x.look.face = { ...was, ...(a.skin && { skin: a.skin }), ...(a.hair && { hair: a.hair }), ...(a.hair_style && { hairStyle: headForLook(x.look).hairStyle }) }; } for (const k of ['name', 'description', 'voice'] as const) if (a[k] != null) x[k] = a[k]; });
      return json({ ok: true });
    },
  }),
  tool({
    name: 'place_character', title: 'Put a character in a scene', description: 'Put a cast member into a scene. x, y is the ground between the feet; an adult is about 400 px tall at scale 1.',
    parameters: S.obj({ scene: SCENE, character: S.str('Name or id'), ...PLACE, facing: S.one(['left', 'right']), action: S.one(ACTIONS), expression: S.one(EXPRESSIONS) }, ['scene', 'character']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), c = findCharacter(p, a.character), notes: string[] = [];
      // On a chair and in a boat there is one right place, so the studio finds it.
      if (upright(c.look)) {
        const x = a.x ?? p.width / 2, things = s.layers.flatMap((l) => (l.content.type === 'prop' && l.visible ? [{ l, kind: l.content.kind, x: sample(l.transform.x, l.start), y: sample(l.transform.y, l.start), k: Math.abs(sample(l.transform.scaleY, l.start)), w: l.content.width, h: l.content.height }] : []));
        const chair = a.action === 'sit' ? things.find((t) => t.kind === 'chair' && Math.abs(t.x - x) < 120 * t.k) : undefined, boat = things.find((t) => t.kind === 'open_boat' && Math.abs(t.x - x) < t.w * t.k * 0.4);
        const rock = a.action === 'sit' && !chair ? things.find((t) => t.kind === 'rock' && Math.abs(t.x - x) < 120 * t.k) : undefined;
        if (rock) { a = { ...a, x: rock.x, y: Math.round(rock.y - rock.h * rock.k * 0.3 + seatHeight(c.look) * (a.scale ?? 1)) }; notes.push(`${c.name} sits on "${rock.l.name}": x ${a.x}, y ${a.y}.`); }
        if (chair) { a = { ...a, x: chair.x, y: Math.round(chair.y + chair.h * chair.k * 0.02 + seatHeight(c.look) * (a.scale ?? 1)) }; notes.push(`${c.name} sits on "${chair.l.name}": x ${a.x}, y ${a.y}.`); }
        else if (boat && !a.behind) { a = { ...a, y: Math.round(boat.y + 40 * boat.k), behind: boat.l.id }; notes.push(`${c.name} stands in "${boat.l.name}", behind its side: y ${a.y}.`); }
      }
      const done = insert(store, s.id, newLayer(c.name, { type: 'character', characterId: c.id, facing: a.facing ?? 'right', actions: [{ frame: 0, action: a.action ?? 'idle' }], expressions: [{ frame: 0, expression: a.expression ?? 'neutral' }] }, a.x ?? p.width / 2, a.y ?? p.height * 0.88), a, `Place ${c.name}`);
      return notes.length ? json({ ...JSON.parse(done.text), placed: notes.join(' ') }) : done;
    },
  }),
  tool({
    name: 'direct_character', title: 'Direct a character', description: 'Give a character timed cues in a scene: what they do, how they feel, where they go. Between cues they keep doing the last action. With move_to_x they travel there until the next cue (or for move_seconds) and turn to face the way they go; use action walk or run for it.',
    parameters: S.obj({ scene: SCENE, character: S.str('Name or id'), cues: S.list(S.obj({ at: AT, action: S.one(ACTIONS), expression: S.one(EXPRESSIONS), move_to_x: S.num('Pixels'), move_to_y: S.num('Pixels'), move_seconds: S.num(undefined, 0.05), facing: S.one(['left', 'right']) }, ['at']), 'In time order', 1), replace: S.bool('Forget the earlier cues first. Default true') }, ['scene', 'character', 'cues']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), layer = puppet(p, s, a.character), fps = p.fps;
      const cues = [...a.cues].sort((x: any, y: any) => x.at - y.at), warn: string[] = [];
      store.update(`Direct ${layer.name}`, (d) => {
        const l = inLayer(d, s.id, layer.id), c = l.content;
        if (c.type !== 'character') return;
        if (a.replace !== false) {
          c.actions = c.actions.slice(0, 1); c.expressions = c.expressions.slice(0, 1);
          if (cues.some((q: any) => q.move_to_x != null)) l.transform.x = anim(sample(l.transform.x, l.start));
          if (cues.some((q: any) => q.move_to_y != null)) l.transform.y = anim(sample(l.transform.y, l.start));
        }
        const put = <T extends { frame: number }>(list: T[], item: T) => { const i = list.findIndex((q) => q.frame >= item.frame); if (i < 0) list.push(item); else if (list[i].frame === item.frame) list[i] = item; else list.splice(i, 0, item); };
        let turned = false;
        cues.forEach((q: any, i: number) => {
          const frame = Math.round(q.at * fps);
          if (frame >= s.duration) warn.push(`The cue at ${q.at}s is after the scene ends (${sec(s.duration, fps)}s).`);
          if (q.action) put(c.actions, { frame, action: q.action as Action });
          if (q.expression) put(c.expressions, { frame, expression: q.expression as Expression });
          const until = q.move_seconds != null ? frame + Math.round(q.move_seconds * fps) : i + 1 < cues.length ? Math.round(cues[i + 1].at * fps) : s.duration;
          let facing = q.facing;
          for (const [axis, target] of [['x', q.move_to_x], ['y', q.move_to_y]] as const) {
            if (target == null) continue;
            const from = sample(l.transform[axis], frame);
            // Constant speed keeps the feet in step with the ground.
            setKey(l.transform[axis], frame, from, 'linear'); setKey(l.transform[axis], Math.max(frame + 1, until), target, 'linear');
            if (axis === 'x' && !facing && Math.abs(target - from) > 1) facing = target > from ? 'right' : 'left';
          }
          if (facing) { if (!turned && frame <= l.start) c.facing = facing; else face(l, c.facing, facing, frame); turned = true; }
        });
      });
      return json({ ok: true, ...(warn.length && { warnings: warn }) });
    },
  }),
  tool({
    name: 'add_prop', title: 'Add scenery, an object, weather or an action effect', description: 'Add something from the offline library (see list_library): scenery fills the picture by itself (leave out x, y, width and height; say with top how high the sea or the ground comes), objects stand where you put them, weather moves by itself, and action effects (focus_lines, impact, shockwave, aura, debris, dust, slash…) begin when their layer starts. impact_frame and negative redraw everything under them, for one to three frames of a blow. Give far scenery a depth such as 0.6 so a camera move gets parallax. For objects y is the middle, so an object h px tall stands on the ground at y = ground - h/2.',
    parameters: S.obj({ scene: SCENE, kind: S.one(Object.keys(PROPS).filter((k) => k !== 'lamp')), ...PLACE, width: S.num(undefined, 1, 20000), height: S.num(undefined, 1, 20000), colors: S.list(S.color(), 'Colours for the parts in list_library order; "" keeps the default'), top: S.num('For sea, ground, hills, beach and desert: how many pixels from the top of the picture their upper edge lies. They fill everything below it'), light: S.list(S.obj({ at: AT, on: S.bool() }, ['at', 'on']), 'For a lantern, lamp, campfire or lighthouse: when its light goes on and out. One that is out from the start and lit at 6 s: [{"at":0,"on":false},{"at":6,"on":true}]'), speed: S.num('How fast it moves by itself, 0 is still', 0, 20), seed: S.int('Another number gives another arrangement', 0) }, ['scene', 'kind']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), def = PROPS[a.kind], full = def.size[0] >= 1600;
      if (def.group === 'motion' && def.parts[0] === 'paper' && !a.behind && s.layers.some((l) => l.content.type === 'prop' && ['scenery', 'object'].includes(PROPS[l.content.kind]?.group))) fail(`${a.kind} is a paper background for motion graphics: it would cover the scenery that is here already. It is no light. A lighthouse, a lamp, a lantern and a campfire shine by themselves, with light.`);
      // A strip of sea or ground still goes from side to side. Scenery is a quarter larger than the picture, so a moving camera does not find its edge.
      const cover = Math.max(p.width / def.size[0], p.height / def.size[1]) * 1.25, [w, h] = full ? [def.size[0] * cover, def.size[1] * cover] : def.size, k = a.width ? a.width / w : a.height && !full ? a.height / h : 1;
      const laid = a.top == null ? null : edgeAt(a.kind, a.top, p) ?? fail(`${def.label} fills its whole box, so it has no top. ${OPEN}`);
      const layer = newLayer(def.label, { type: 'prop', kind: a.kind, width: laid?.width ?? a.width ?? w * k, height: laid?.height ?? a.height ?? h * k, colors: a.colors ?? [], seed: a.seed ?? 1, speed: a.speed ?? 1 }, a.x ?? p.width / 2, laid?.y ?? a.y ?? p.height / 2);
      if (a.light && layer.content.type === 'prop') layer.content.light = lit(a.light, def, p.fps);
      // A dark border and the weather belong to the picture, not to the set: a moving camera must not find their edge.
      if (full && (a.kind === 'vignette' || def.group === 'weather')) layer.pinned = true;
      return insert(store, s.id, layer, a, `Add ${def.label}`);
    },
  }),
  tool({
    name: 'add_text', title: 'Add text', description: 'Add a title or words in the picture. Put a few words between *stars* to colour them with the accent. The words, letters, wave and scramble effects are for motion graphics. A pinned text ignores the camera.',
    parameters: S.obj({ scene: SCENE, text: S.str(), ...PLACE, size: S.num('Letter height in pixels', 4, 2000), color: S.color(), outline: S.color('Outline colour'), font: S.one(['rounded', 'sans', 'serif', 'comic', 'mono']), align: S.one(['left', 'center', 'right']), effect: S.one(TEXT_EFFECTS), weight: S.int('400 is regular, 700 bold, 900 heaviest', 100, 900), accent: S.color('Colour of the words between *stars*. @accent by default'), width: S.num('Wrap at this width', 0), pinned: S.bool() }, ['scene', 'text']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), extra: Record<string, unknown> = {};
      // With a theme, or on dark paper, words start out in a colour that can be read.
      if (p.theme) { extra.color = '@text'; extra.font = p.theme.font; } else if (lookFor(p, s).dark) extra.color = lookFor(p, s).text;
      if (/\*[^*]+\*/.test(a.text)) extra.accent = '@accent';
      for (const k of ['size', 'color', 'outline', 'font', 'align', 'effect', 'width', 'weight', 'accent'] as const) if (a[k] != null) extra[k] = a[k];
      return insert(store, s.id, newLayer(a.text.replaceAll('*', '').slice(0, 24), newText(a.text, extra), a.x ?? p.width / 2, a.y ?? p.height / 2, { pinned: a.pinned ?? true }), a, 'Add text');
    },
  }),
  tool({
    name: 'add_shape', title: 'Add a shape', description: 'Add a flat shape: rectangle, ellipse, line, arrow, polygon, star, heart or speech bubble. A second fill makes a gradient. With enter "draw" its outline is drawn by a pen.',
    parameters: S.obj({ scene: SCENE, shape: S.one(SHAPES), ...PLACE, width: S.num(undefined, 1, 20000), height: S.num(undefined, 1, 20000), fill: S.color(), fill2: S.color('Second colour, for a gradient'), angle: S.num('Direction of the gradient in degrees'), stroke: S.color(), stroke_width: S.num(undefined, 0, 400), sides: S.int(undefined, 3, 64), corner_radius: S.num(undefined, 0) }, ['scene', 'shape']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene);
      return insert(store, s.id, newLayer(a.shape, newShape({ kind: a.shape, ...(a.width && { width: a.width }), ...(a.height && { height: a.height }), ...(a.fill != null ? { fill: a.fill } : p.theme && { fill: '@accent' }), ...(a.fill2 && { fill2: a.fill2, angle: a.angle ?? 45 }), ...(a.stroke != null && { stroke: a.stroke, strokeWidth: a.stroke_width ?? 6 }), ...(a.sides && { sides: a.sides }), ...(a.corner_radius && { radius: a.corner_radius }) }), a.x ?? p.width / 2, a.y ?? p.height / 2), a, `Add ${a.shape}`);
    },
  }),
  tool({
    name: 'draw', title: 'Draw frame by frame', description: 'Hand-draw on a drawing layer. Each drawing is shown from its time until the next one, so several drawings make frame-by-frame animation. Points are pixels relative to the layer anchor (which is the picture centre for a new layer), as [x, y] or [x, y, pressure 0..1]. Tool "fill" paints the closed outline.',
    parameters: S.obj({
      scene: SCENE, layer: S.str('An existing drawing layer. Without it a new one is made'), ...PLACE,
      drawings: S.list(S.obj({ at: AT, clear: S.bool('Replace the drawing at this time instead of adding to it. Default true'), strokes: S.list(S.obj({ tool: S.one(['pencil', 'ink', 'marker', 'eraser', 'fill']), color: S.color('#rrggbb, @accent, or a pot of the palette as @pot_… (see set_palette)'), brush: S.one(GRAINS, 'What the brush leaves of the paper. Smooth without it'), thin_ends: S.num('How much of the line runs thin at its ends, 0 to 1', 0, 1), size: S.num(undefined, 0.2, 600), points: S.list(S.list(S.num(), undefined, 2), undefined, 1) }, ['points'])) }, ['at', 'strokes']), undefined, 1),
    }, ['scene', 'drawings']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene);
      let layer = a.layer ? findLayer(s, a.layer) : null, made: ToolResult | null = null;
      if (layer && layer.content.type !== 'drawing') fail(`"${layer.name}" is not a drawing layer.`);
      const own = !store.grouping;
      if (own) store.begin('Draw');
      try {
        if (!layer) { const fresh = newLayer('Drawing', { type: 'drawing', cels: [] }, a.x ?? p.width / 2, a.y ?? p.height / 2); made = insert(store, s.id, fresh, a, 'Add drawing'); layer = fresh; }
        store.update('Draw', (d) => {
          const c = inLayer(d, s.id, layer!.id).content;
          if (c.type !== 'drawing') return;
          for (const drawing of a.drawings) {
            const frame = Math.round(drawing.at * p.fps), strokes = drawing.strokes.map((k: any) => ({ tool: k.tool ?? 'ink', color: k.color ?? '#222222', size: k.size ?? 6, points: simplify(taper(k.points.flatMap((q: number[]) => [q[0], q[1], clamp(q[2] ?? 1, 0, 1)]), k.tool === 'fill' ? 0 : (k.thin_ends ?? 0) / 2, k.tool === 'fill' ? 0 : (k.thin_ends ?? 0) / 2)), ...(k.brush && { grain: k.brush }) }));
            const old = c.cels.find((x) => x.frame === frame);
            if (old) old.strokes = drawing.clear === false ? [...old.strokes, ...strokes] : strokes;
            else { c.cels.push({ id: uid('cel'), frame, strokes }); c.cels.sort((x, y) => x.frame - y.frame); }
          }
        });
      } finally { if (own) store.end(); }
      return made ?? json({ layer: layer!.name, id: layer!.id });
    },
  }),
  tool({
    name: 'add_media', title: 'Place a picture or video', description: 'Place an imported or generated picture or video from the film’s material (see list_assets).', parameters: S.obj({ scene: SCENE, asset: S.str('Asset id or name'), ...PLACE, width: S.num(undefined, 1, 20000), height: S.num(undefined, 1, 20000), fill_picture: S.bool('Cover the whole picture, for a background') }, ['scene', 'asset']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), m = p.assets.find((x) => x.id === a.asset) ?? p.assets.find((x) => x.name.toLowerCase() === a.asset.toLowerCase()) ?? fail(`There is no material "${a.asset}".`);
      if (m.kind === 'audio') fail('That is a sound. Use add_sound with its asset id.');
      return insert(store, s.id, mediaLayer(p, m, a), a, `Place ${m.name}`);
    },
  }),
  tool({
    name: 'set_poses', title: 'Animate with drawings', description: 'Turn a placed picture into a sequence of drawings, as cels are animated: each drawing takes over at its time and stays until the next. Fast action changes the drawing every 2 to 4 film frames, and holds the strong poses much longer. animate moves the whole sequence, and motion_blur smears it on the way. bend_poses then bends each drawing into the next, so that few drawings are enough. Give all the drawings: earlier ones are replaced.',
    parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id of the picture'), poses: S.list(S.obj({ at: AT, asset: S.str('Asset id or name'), scale: S.num('Against the layer’s usual size', 0.01, 50), x: S.num('Moves this drawing, in pixels of the layer'), y: S.num(), feet: S.bool('Stand on the same line as the first drawing, whatever its height') }, ['at', 'asset'])) }, ['scene', 'layer', 'poses']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer), c = layer.content; if (c.type !== 'image') return fail(`"${layer.name}" is not a picture.`);
      const base = p.assets.find((x) => x.id === c.assetId), k = base?.width ? c.width / base.width : 1;
      const poses = a.poses.map((q: any) => {
        const m = p.assets.find((x) => x.id === q.asset) ?? p.assets.find((x) => x.name.toLowerCase() === q.asset.toLowerCase()) ?? fail(`There is no material "${q.asset}".`); if (m.kind !== 'image') fail(`"${m.name}" is not a picture.`);
        const size = k * (q.scale ?? 1), width = Math.round((m.width ?? 640) * size), height = Math.round((m.height ?? 360) * size);
        return { frame: Math.max(0, Math.round(q.at * p.fps) - layer.start), assetId: m.id, width, height, x: q.x ?? 0, y: (q.y ?? 0) + (q.feet ? (c.height - height) / 2 : 0) };
      }).sort((x: { frame: number }, y: { frame: number }) => x.frame - y.frame);
      store.update(`Animate ${layer.name}`, (d) => { const l = inLayer(d, s.id, layer.id).content; if (l.type === 'image') { for (const q of poses) { const old = l.poses?.find((x) => x.assetId === q.assetId && x.width === q.width && x.height === q.height && x.x === q.x && x.y === q.y); if (old?.bend) q.bend = old.bend; } if (poses.length) l.poses = poses; else delete l.poses; } });
      return json({ drawings: poses.length });
    },
  }),
  tool({
    name: 'cut_out', title: 'Cut a drawing out', description: 'Make the plain backdrop of a picture clear, so that a drawn figure can stand on any set. Best with a figure generated on a flat bright green. Gives a new picture, trimmed to what is left.',
    parameters: S.obj({ asset: S.str('Asset id or name'), name: S.str('Name of the new picture'), color: S.color('The backdrop’s colour. Found by itself when left out'), reach: S.num('How unlike the colour may be and still go. 1 is usual', 0.1, 4) }, ['asset']),
    run: async (a, h) => {
      const p = h.store.project, m = p.assets.find((x) => x.id === a.asset) ?? p.assets.find((x) => x.name.toLowerCase() === a.asset.toLowerCase()) ?? fail(`There is no material "${a.asset}".`);
      if (m.kind !== 'image') fail(`"${m.name}" is not a picture.`); if (!h.repaint) return fail('Pictures cannot be changed here.');
      const hex = /^#([0-9a-f]{6})$/i.exec(a.color ?? '')?.[1], color = hex && ([0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]); if (a.color && !color) fail('Give the colour as #rrggbb.');
      const made = await h.repaint(m.id, a.name ?? `${m.name} cut out`, (q) => { const left = cutOut(q, color || undefined, a.reach ?? 1); return left.width ? left : fail('Nothing would be left. Name the backdrop colour, or use a smaller reach.'); });
      return json({ asset: made.id, name: made.name, size: [made.width, made.height] });
    },
  }),
  tool({
    name: 'vectorize', title: 'Turn a picture into vectors', description: 'Redraw a picture made of pixels as shapes with smooth outlines (SVG). It stays sharp in any close-up and in 4K, loses its grain, and takes on the flat look of a painted cel. Best for drawn figures and cut-outs; keep soft painted backgrounds as pixels, since their runs of colour turn into steps. Works on this device and costs nothing. Gives a new picture.',
    parameters: S.obj({ asset: S.str('Asset id or name'), name: S.str('Name of the new picture'), detail: S.num('How much is kept: 0.25 is a poster, 1 is usual, 2 to 4 keeps fine marks and makes a larger file', 0.25, 4), replace: S.bool('Use the new picture wherever the film uses the old one. Default false') }, ['asset']),
    run: async (a, h) => {
      const p = h.store.project, m = p.assets.find((x) => x.id === a.asset) ?? p.assets.find((x) => x.name.toLowerCase() === a.asset.toLowerCase()) ?? fail(`There is no material "${a.asset}".`);
      if (m.kind !== 'image') fail(`"${m.name}" is not a picture.`); if (m.mime === 'image/svg+xml') fail(`"${m.name}" is a vector picture already.`); if (!h.vectorize) return fail('Pictures cannot be changed here.');
      const made = await h.vectorize(m.id, a.name ?? `${m.name} vector`, { detail: a.detail ?? 1 }); let places = 0;
      if (a.replace) h.store.update(`Turn ${m.name} into vectors`, (d) => { for (const s of d.scenes) for (const l of s.layers) if (l.content.type === 'puppet' && l.content.assetId === m.id) { l.content.assetId = made.id; places++; } else if (l.content.type === 'image') { if (l.content.assetId === m.id) { l.content.assetId = made.id; places++; } for (const q of l.content.poses ?? []) { if (q.assetId === m.id) { q.assetId = made.id; places++; } if (q.bend?.from === m.id) q.bend.from = made.id; } } });
      return json({ asset: made.id, name: made.name, size: [made.width, made.height], shapes: made.shapes, kilobytes: Math.round(made.size / 1024), ...(a.replace ? { places } : {}) });
    },
  }),
  tool({
    name: 'time_video', title: 'Time a video shot', description: 'Decide which moment of a video shot is on screen when: slow motion, speed ramps, freezes and fast forward. Each key says "at this second of the scene, show this second of the shot". Two keys that show the same moment freeze it, which gives a blow its weight. hold 2 or 3 keeps each picture for that many film frames, so that smooth generated video moves like drawn animation.',
    parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id of the video'), keys: S.list(S.obj({ at: AT, shows: S.num('Seconds into the shot', 0), ease: S.one(EASES, 'How the time travels to the next key. Default linear') }, ['at', 'shows']), 'Empty plays it normally'), hold: S.int('Film frames that each picture stays. 1 is every frame', 1, 12) }, ['scene', 'layer']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer), c = layer.content; if (c.type !== 'video') return fail(`"${layer.name}" is not a video.`);
      const long = p.assets.find((x) => x.id === c.assetId)?.seconds, late = (a.keys ?? []).find((k: { shows: number }) => long && k.shows > long + 0.05); if (late) fail(`The shot is ${long!.toFixed(2)} seconds long, so it cannot show second ${late.shows}.`);
      store.update(`Time ${layer.name}`, (d) => {
        const v = inLayer(d, s.id, layer.id).content; if (v.type !== 'video') return;
        if (a.keys) { delete v.time; if (a.keys.length) { v.time = anim(a.keys[0].shows); for (const k of a.keys) setKey(v.time, Math.round(k.at * p.fps) - layer.start, k.shows, (k.ease ?? 'linear') as Ease); } }
        if (a.hold != null) { if (a.hold > 1) v.hold = a.hold; else delete v.hold; }
      });
      return json({ ok: true });
    },
  }),
  tool({
    name: 'update_layer', title: 'Change a layer', description: 'Change a layer: place, size, visibility, timing, depth, order, or its contents (text, colours, shape; for charts, diagrams, code, formulas, plots and screens use change_block). x, y, scale, rotation and opacity here set a still value and remove any animation of that property; use animate to move it over time.',
    parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id'), ...PLACE, speed: S.num('For scenery, objects and weather: how fast it moves by itself, 0 is still', 0, 20), visible: S.bool(), locked: S.bool(), pinned: S.bool('Ignore the camera'), blend: S.one(['normal', 'multiply', 'screen', 'overlay', 'lighter']), move: S.one(['front', 'back', 'forward', 'backward']), text: S.str(), size: S.num(undefined, 4, 2000), color: S.color('Text or shape colour'), width: S.num(undefined, 1, 20000), height: S.num(undefined, 1, 20000), colors: S.list(S.color(), 'Prop colours'), facing: S.one(['left', 'right']), light: S.list(S.obj({ at: AT, on: S.bool() }, ['at', 'on']), 'For a lantern, lamp, campfire or lighthouse: when its light goes on and out. One that is out from the start and lit at 6 s: [{"at":0,"on":false},{"at":6,"on":true}]'), top: S.num('For sea, ground, hills, beach and desert: how many pixels from the top of the picture their upper edge lies. They fill everything below it') }, ['scene', 'layer']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer), below = a.behind ? findLayer(s, a.behind).id : null;
      const laid = a.top == null ? null : (layer.content.type === 'prop' && edgeAt(layer.content.kind, a.top, p)) || fail(`"${layer.name}" has no upper edge to place. ${OPEN}`);
      const light = a.light && lit(a.light, layer.content.type === 'prop' ? PROPS[layer.content.kind] : null, p.fps);
      store.update(`Change ${layer.name}`, (d) => {
        const x = inScene(d, s.id), l = x.layers.find((y) => y.id === layer.id)!, t = l.transform, c = l.content;
        if (a.x != null) t.x = anim(a.x); if (a.y != null) t.y = anim(a.y);
        if (a.scale != null) { t.scaleX = anim(a.scale); t.scaleY = anim(a.scale); }
        if (a.rotation != null) t.rotation = anim(a.rotation); if (a.opacity != null) t.opacity = anim(a.opacity);
        for (const k of ['name', 'depth', 'visible', 'locked', 'pinned', 'blend'] as const) if (a[k] != null) (l as any)[k] = a[k];
        if (a.start != null) l.start = Math.round(a.start * p.fps); if (a.end != null) l.end = Math.round(a.end * p.fps);
        setMotion(l, a, p.fps);
        if (laid && c.type === 'prop') { t.x = anim(p.width / 2); t.y = anim(laid.y); t.scaleX = anim(1); t.scaleY = anim(1); c.width = laid.width; c.height = laid.height; }
        if (a.width != null && 'width' in c) c.width = a.width; if (a.height != null && 'height' in c) c.height = a.height;
        if (c.type === 'text') { if (a.text != null) c.text = a.text; if (a.size != null) c.size = a.size; if (a.color != null) c.color = a.color; }
        if (c.type === 'shape' && a.color != null) c.fill = a.color; if ((c.type === 'number' || c.type === 'icon' || c.type === 'formula') && a.color != null) c.color = a.color; if ((c.type === 'number' || c.type === 'formula' || c.type === 'code') && a.size != null) c.size = a.size;
        if (c.type === 'prop' && a.colors) c.colors = a.colors; if (light && c.type === 'prop') c.light = light; if (c.type === 'prop' && a.speed != null) c.speed = a.speed;
        if (c.type === 'character' && a.facing) c.facing = a.facing;
        const i = x.layers.indexOf(l);
        if (below || a.move) {
          const [moved] = x.layers.splice(i, 1);
          x.layers.splice(below ? x.layers.findIndex((y) => y.id === below) : a.move === 'front' ? x.layers.length : a.move === 'back' ? 0 : clamp(i + (a.move === 'forward' ? 1 : -1), 0, x.layers.length), 0, moved);
        }
      });
      return json({ ok: true });
    },
  }),
  tool({
    name: 'delete_layer', title: 'Delete a layer', destructive: true, description: 'Delete a layer from a scene. Undo brings it back.', parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id') }, ['scene', 'layer']),
    run: (a, { store }) => { const s = findScene(store.project, a.scene), l = findLayer(s, a.layer); store.update(`Delete ${l.name}`, (d) => { leave(store.project, s, inScene(d, s.id), l.id, l.start); }); return json({ deleted: l.name }); },
  }),
  tool({
    name: 'animate', title: 'Animate a layer or the camera', description: 'Move, scale, turn or fade a layer over time, or move the camera (layer "camera": x, y is the point it looks at, zoom 1 shows the whole picture, 2 is twice as close, shake for impacts). Each key names the values at a time; the ease says how it travels to the next key.',
    parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id, or "camera"'), keys: S.list(S.obj({ at: AT, x: S.num(), y: S.num(), scale: S.num(undefined, 0, 50), scale_x: S.num(), scale_y: S.num(), rotation: S.num('Degrees'), opacity: S.num(undefined, 0, 1), zoom: S.num('Camera only', 0.05, 20), shake: S.num('Camera only: how far a blow throws the picture about, in pixels. 0 is still, 14 a hit, 40 an explosion. Let it die away with a second key at 0', 0, 400), ease: S.one(EASES), curve: S.list(S.num(), 'With ease "curve": two handles as x1, y1, x2, y2, as in CSS cubic-bezier. y may leave 0 to 1, for a wind-up or an overshoot'), arc: S.num('With x and y: how many pixels the way to the next key bends to the left of its straight line, as a thrown ball or a swinging hand goes. Negative bends to the right') }, ['at']), undefined, 1), replace: S.bool('Remove earlier keys of the same properties first. Default true') }, ['scene', 'layer', 'keys']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), camera = a.layer.toLowerCase() === 'camera' && !s.layers.some((l) => l.name.toLowerCase() === 'camera'), layer = camera ? null : findLayer(s, a.layer);
      const names = camera ? ({ x: ['x'], y: ['y'], zoom: ['zoom'], rotation: ['rotation'], shake: ['shake'] } as Record<string, string[]>) : ({ x: ['x'], y: ['y'], scale: ['scaleX', 'scaleY'], scale_x: ['scaleX'], scale_y: ['scaleY'], rotation: ['rotation'], opacity: ['opacity'] } as Record<string, string[]>);
      let count = 0;
      for (const k of a.keys) for (const prop of Object.keys(k)) if (prop !== 'at' && prop !== 'ease' && prop !== 'curve' && prop !== 'arc' && !names[prop]) fail(camera ? `The camera has no "${prop}". It has x, y, zoom, rotation and shake.` : `A layer has no "${prop}".`);
      store.update(camera ? 'Move the camera' : `Animate ${layer!.name}`, (d) => {
        const target = (camera ? inScene(d, s.id).camera : inLayer(d, s.id, layer!.id).transform) as Record<string, ReturnType<typeof anim>>, cleared = new Set<string>();
        for (const k of a.keys) for (const [prop, into] of Object.entries(names)) if (k[prop] != null) for (const name of into) {
          if (a.replace !== false && !cleared.has(name)) { target[name] = anim(target[name].value); cleared.add(name); }
          setKey(target[name], Math.round(k.at * p.fps), k[prop], (k.curve ? 'curve' : k.ease ?? 'inOut') as Ease); if (k.curve?.length === 4) target[name].keys.find((q) => q.frame === Math.round(k.at * p.fps))!.curve = k.curve; count++;
        }
        // A bent way: both of its handles stand off to the side.
        const sorted = [...a.keys].filter((k: any) => k.x != null && k.y != null).sort((x: any, y: any) => x.at - y.at); sorted.forEach((k: any, i: number) => { const n = sorted[i + 1]; if (!k.arc || !n) return; const dx = n.x - k.x, dy = n.y - k.y, l = Math.hypot(dx, dy) || 1, side = [(dy / l) * k.arc * 1.333, (-dx / l) * k.arc * 1.333]; (['x', 'y'] as const).forEach((q, j) => { const from = target[q].keys.find((z) => z.frame === Math.round(k.at * p.fps)), to = target[q].keys.find((z) => z.frame === Math.round(n.at * p.fps)), third = (j ? dy : dx) / 3; if (from) from.out = Math.round((third + side[j]) * 10) / 10; if (to) to.in = Math.round((-third + side[j]) * 10) / 10; }); });
      });
      return count ? json({ keys: count }) : fail('Give at least one value to animate, such as x or opacity.');
    },
  }),
  tool({
    name: 'add_dialogue', title: 'Add a spoken line', description: 'Give a character (or a narrator) a line in a scene. The mouth moves with the words and captions can show them. The line has no voice until it is recorded or generated with generate_speech. Lengthens the scene when the line would not fit.',
    parameters: S.obj({ scene: SCENE, text: S.str('Exactly what is said'), character: S.str('Who says it. Leave out for a narrator'), at: AT, seconds: S.num('How long it takes. Worked out from the words by default', 0.2) }, ['scene', 'text', 'at']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), who = a.character ? findCharacter(p, a.character) : null, seconds = a.seconds ?? speechSeconds(a.text);
      const clip = newClip({ name: `${who?.name ?? 'Narrator'}: ${a.text.slice(0, 30)}`, track: 'dialogue', sceneId: s.id, start: Math.round(a.at * p.fps), duration: Math.max(1, Math.round(seconds * p.fps)), source: { type: 'silent' }, text: a.text, characterId: who?.id ?? null, mouth: mouthFromText(a.text, seconds, undefined, p.language) });
      const need = clip.start + clip.duration + Math.round(p.fps * 0.25), grew = need > s.duration;
      store.update('Add a line', (d) => { d.audio.push(clip); if (grew) inScene(d, s.id).duration = need; });
      return json({ sound: clip.id, seconds: sec(clip.duration, p.fps), ends_at: sec(clip.start + clip.duration, p.fps), ...(grew && { scene_now_lasts: sec(need, p.fps) }) });
    },
  }),
  tool({
    name: 'add_sound', title: 'Add a sound effect or music', description: 'Add an offline sound effect or music mood (see list_library), or a sound from the film’s material. Leave scene out to lay music under the whole film.',
    parameters: S.obj({ scene: S.ref('Scene id, name or number. Leave out for the whole film'), effect: S.one(Object.keys(SFX)), music: S.one(Object.keys(MOODS)), asset: S.str('Asset id of a recorded or generated sound'), track: S.one(['sfx', 'music'], 'For an asset. Music steps back while someone speaks'), character: S.str('Whose mouth makes the sound, such as a rooster crowing. Their mouth moves with it'), at: S.num('Seconds from the start of the scene, or of the film without a scene', 0), seconds: S.num(undefined, 0.05, 7200), volume: S.num('1 is full. Music sounds right at about 0.4, wind and waves at 0.2 to 0.4, effects at 0.4 to 0.8', 0, 12), loop: S.bool(), fade_in: S.num('Seconds', 0), fade_out: S.num('Seconds', 0), seed: S.int(undefined, 0) }),
    run: (a, { store }) => {
      const p = store.project, s = a.scene != null ? findScene(p, a.scene) : null, given = [a.effect, a.music, a.asset].filter(Boolean).length, at = Math.round((a.at ?? 0) * p.fps);
      if (given !== 1) fail('Give exactly one of effect, music or asset.');
      const m = a.asset ? p.assets.find((x) => x.id === a.asset && x.kind === 'audio') ?? fail(`There is no sound "${a.asset}".`) : null;
      const room = Math.max(1, (s ? s.duration : filmLength(p)) - at), natural = a.effect ? Math.round(SFX[a.effect].seconds * p.fps) : m?.seconds ? Math.round(m.seconds * p.fps) : room;
      const loop = a.loop ?? (a.effect ? !!SFX[a.effect].loop && a.seconds != null && a.seconds > SFX[a.effect].seconds : false);
      const duration = Math.max(1, a.seconds != null ? Math.round(a.seconds * p.fps) : loop || a.music ? room : natural);
      const clip = newClip({
        name: a.effect ? SFX[a.effect].label : a.music ? `${MOODS[a.music].label} music` : m!.name, track: a.effect ? 'sfx' : a.music ? 'music' : a.track ?? 'sfx', sceneId: s?.id ?? null, start: at, duration, loop, volume: a.volume ?? (a.music ? 0.55 : 0.8),
        fadeIn: Math.round((a.fade_in ?? 0) * p.fps), fadeOut: Math.round((a.fade_out ?? (a.music ? 1 : 0)) * p.fps), source: a.effect ? { type: 'sfx', name: a.effect, seed: a.seed ?? 1 } : a.music ? { type: 'music', mood: a.music, seed: a.seed ?? 1 } : { type: 'asset', assetId: m!.id },
      });
      if (a.character) {
        clip.characterId = findCharacter(p, a.character).id;
        if (a.effect) clip.mouth = mouthFromAudio(makeSfx(a.effect, a.seed ?? 1)); else fail('Only a sound effect can come from a mouth. Use add_dialogue for words.');
      }
      store.update(`Add ${clip.name}`, (d) => { d.audio.push(clip); });
      return json({ sound: clip.id, at: sec(at, p.fps), seconds: sec(duration, p.fps) });
    },
  }),
  tool({
    name: 'update_sound', title: 'Change a sound', description: 'Change when a line, effect or piece of music plays, how loud and how long, or what a line says.', parameters: S.obj({ sound: S.str('Sound id'), at: S.num(undefined, 0), seconds: S.num(undefined, 0.05), volume: S.num(undefined, 0, 12), loop: S.bool(), fade_in: S.num(undefined, 0), fade_out: S.num(undefined, 0), text: S.str() }, ['sound']),
    run: (a, { store }) => {
      const p = store.project, clip = p.audio.find((c) => c.id === a.sound) ?? fail(`There is no sound "${a.sound}".`);
      if (a.text != null && clip.source.type !== 'silent') fail('This line is already voiced, so its words cannot change. Delete it and add a new line.');
      store.update(`Change ${clip.name}`, (d) => {
        const c = d.audio.find((x) => x.id === clip.id)!;
        if (a.at != null) c.start = Math.round(a.at * p.fps); if (a.seconds != null) c.duration = Math.max(1, Math.round(a.seconds * p.fps));
        if (a.volume != null) c.volume = a.volume; if (a.loop != null) c.loop = a.loop; if (a.fade_in != null) c.fadeIn = Math.round(a.fade_in * p.fps); if (a.fade_out != null) c.fadeOut = Math.round(a.fade_out * p.fps);
        if (a.text != null) { c.text = a.text; if (a.seconds == null) c.duration = Math.round(speechSeconds(a.text) * p.fps); }
        if ((a.text != null || a.seconds != null) && c.track === 'dialogue' && c.source.type === 'silent') c.mouth = mouthFromText(c.text, c.duration / p.fps, undefined, p.language);
      });
      return json({ ok: true });
    },
  }),
  tool({
    name: 'level_sound', title: 'Level the sound', description: 'Measure how loud the whole film is and turn all its sounds up or down together, so that the balance between them stays. Before that it turns down what drowns a spoken line. It aims at a loudness for online players, and the mix holds the loudest moments down by itself. Do this last, once.',
    parameters: S.obj({ loudness: S.num('LUFS. -14 suits online players and is the default, -23 television', -40, -8) }),
    run: async (a, { store, mix }) => {
      const p = store.project; if (!mix) return fail('The sound cannot be measured here.'); const want = a.loudness ?? -14, round = (v: number) => Math.round(v * 10) / 10;
      const hear = async () => { const pcm = await mix(); if (!pcm) return null; let top = 0, at = 0; for (const c of pcm.channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > top) { top = v; at = i / pcm.sampleRate; } } return { loud: loudness(pcm), peak: truePeak(pcm), at: round(at) }; };
      const was = await hear(); if (!was || !Number.isFinite(was.loud) || was.loud < -65) return fail('Nothing can be heard in this film yet.');
      // Every word has to be understood: what else sounds during a line stays 9 dB under it.
      const words = await mix({ ...p, audio: p.audio.filter((c) => c.track === 'dialogue') }), rest = words && await mix({ ...p, audio: p.audio.map((c) => (c.track === 'dialogue' ? { ...c, volume: 0 } : c)) }), cleared: string[] = [];
      const first = spans(p), start = (c: (typeof p.audio)[number]) => ((c.sceneId ? first[p.scenes.findIndex((x) => x.id === c.sceneId)]?.start ?? 0 : 0) + c.start) / p.fps, down = new Map<string, number>();
      if (words && rest) {
        const power = (m: Pcm, a: number, b: number) => { let e = 1e-9; for (const c of m.channels) for (let i = Math.max(0, Math.floor(a * m.sampleRate)); i < Math.min(c.length, b * m.sampleRate); i++) e += c[i] * c[i]; return e; };
        for (const c of p.audio) if (c.track === 'dialogue' && c.source.type !== 'silent') {
          const s = start(c), e = s + c.duration / p.fps, over = 10 * Math.log10(power(words, s, e) / power(rest, s, e)); if (over >= 8.5) continue;
          cleared.push(c.text.slice(0, 40)); for (const o of p.audio) if (o.track !== 'dialogue' && start(o) < e - 0.1 && start(o) + o.duration / p.fps > s + 0.1) down.set(o.id, Math.min(down.get(o.id) ?? 1, 10 ** (Math.max(-15, over - 9) / 20)));
        }
        if (down.size) store.update('Make room for the voices', (d) => { for (const c of d.audio) { const k = down.get(c.id); if (k) c.volume = Math.round(c.volume * k * 1000) / 1000; } }, 'level');
      }
      // The mix holds its peaks down by itself, so what is turned up a lot grows less loud than it is turned up. It stops where that no longer helps.
      let now = cleared.length ? (await hear())! : was, k = 1; const before = new Map(store.project.audio.map((c) => [c.id, c.volume])), most = MAX_VOLUME / Math.max(0.01, ...before.values());
      for (let go = 0; go < 6; go++) {
        const gain = want - now.loud; if (Math.abs(gain) <= 0.3) break; const next = Math.min(most, k * 10 ** (gain / 20)); if (Math.abs(next / k - 1) < 0.02) break; const had = now, was1 = k; k = next;
        const set = () => store.update('Level the sound', (d) => { for (const c of d.audio) c.volume = Math.round(before.get(c.id)! * k * 1000) / 1000; }, 'level'); set(); now = (await hear())!;
        if (gain > 0 && now.loud - had.loud < gain * 0.35) { if (now.loud <= had.loud) { k = was1; set(); now = had; } break; }
      }
      const short = want - now.loud, starts = spans(p), from = (c: (typeof p.audio)[number]) => ((c.sceneId ? starts[p.scenes.findIndex((s) => s.id === c.sceneId)]?.start ?? 0 : 0) + c.start) / p.fps;
      const loud = p.audio.filter((c) => c.source.type !== 'silent' && from(c) <= now.at + 0.05 && from(c) + c.duration / p.fps >= now.at).sort((x, y) => from(y) - from(x))[0];
      return json({ was: { loudness: round(was.loud), peak: round(was.peak) }, now: { loudness: round(now.loud), peak: round(now.peak) }, changed_by_db: k === 1 ? 0 : round(20 * Math.log10(k)), ...(cleared.length && { quieter_around: cleared }), ...(short > 2 && { note: `It stays ${round(short)} dB quieter, because the loudest moment at ${now.at} s leaves no room. ${loud && p.audio.length > 1 ? `Turn down "${loud.name}" (${loud.id}, now at ${loud.volume}), which peaks there, and level once more.` : ''}` }) });
    },
  }),
  tool({
    name: 'delete_sound', title: 'Delete a sound', destructive: true, description: 'Remove a line, effect or piece of music. Undo brings it back.', parameters: S.obj({ sound: S.str('Sound id') }, ['sound']),
    run: (a, { store }) => { const c = store.project.audio.find((x) => x.id === a.sound) ?? fail(`There is no sound "${a.sound}".`); store.update(`Delete ${c.name}`, (d) => { d.audio = d.audio.filter((x) => x.id !== c.id); }); return json({ deleted: c.name }); },
  }),
  tool({
    name: 'list_assets', title: 'List the material', readOnly: true, description: 'List imported, recorded and generated pictures, sounds and videos in this film, with where each came from.', parameters: S.obj({}),
    run: (_a, { store }) => json(store.project.assets.map((m) => ({ id: m.id, name: m.name, kind: m.kind, size: m.width ? [m.width, m.height] : undefined, seconds: m.seconds, details: m.details?.map((d) => d.name), origin: m.provenance.origin, prompt: m.provenance.prompt, model: m.provenance.model }))),
  }),
  tool({
    name: 'look', title: 'Look at the picture', readOnly: true, description: 'See the finished picture of a scene at one or more times (up to 6). Use it to check composition, overlaps and expressions after you change something.', parameters: S.obj({ scene: SCENE, at: S.list(S.num(undefined, 0), 'Seconds from the start of the scene', 1), width: S.int('Picture width in pixels. Several moments come at 640 at most', 160, 1280) }, ['scene', 'at']),
    run: async (a, host) => {
      const p = host.store.project, s = findScene(p, a.scene), index = p.scenes.indexOf(s);
      if (!host.renderFrame) return fail('Pictures cannot be drawn here.');
      const images: ToolImage[] = [];
      for (const at of a.at.slice(0, 6)) images.push(await host.renderFrame(index, clamp(Math.round(at * p.fps), 0, s.duration - 1), a.at.length > 1 ? Math.min(640, a.width ?? 512) : a.width ?? 512));
      return { text: `Scene "${s.name}" at ${a.at.slice(0, 6).map((x: number) => `${x}s`).join(', ')}`, images };
    },
  }),
  tool({
    name: 'check_film', title: 'Check the film for mistakes', readOnly: true, description: 'Find mistakes before export: empty scenes, characters outside the picture, lines that run past their scene, missing material, lines with no voice.', parameters: S.obj({}),
    run: (_a, { store }) => { const issues = checkFilm(store.project); return json(issues.length ? issues : { ok: 'No problems found.' }); },
  }),
  tool({
    name: 'review_film', title: 'Review the finished film', readOnly: true, description: 'Go through every frame and the whole sound as an audience will get them, before the film is delivered. Finds black gaps, pictures that jump or do not belong, frozen or flashing pictures, streaked edges, quiet, silent or crackling sound, and the mistakes of check_film. With look, you also get sheets of pictures from the whole film and the questions to answer about them. Takes a while on a long film: give a scene to review just that one.', parameters: S.obj({ scene: SCENE, look: S.bool('Also send pictures for you to look at. Leave out if you cannot see pictures.') }),
    run: async (a, host) => {
      const p = host.store.project; if (!host.review) return fail('The film cannot be reviewed here.'); if (!p.scenes.length) return fail('The film has no scenes yet.');
      const part = a.scene === undefined ? null : spans(p)[p.scenes.indexOf(findScene(p, a.scene))]; return host.review({ ...(part && { from: part.start, to: part.end }), look: !!a.look });
    },
  }),
  tool({
    name: 'undo', title: 'Undo the last change', description: 'Undo the last change to the film.', parameters: S.obj({}),
    run: (_a, { store }) => { if (store.grouping) fail('Undo is not available during a run. Change it back instead.'); const label = store.undo(); return label ? json({ undone: label }) : fail('There is nothing to undo.'); },
  }),
];

export function mediaLayer(p: Project, m: Project['assets'][number], a: { x?: number; y?: number; width?: number; height?: number; fill_picture?: boolean } = {}): Layer {
  const w = m.width || 640, h = m.height || 360, fit = a.fill_picture ? Math.max(p.width / w, p.height / h) : Math.min(1, (p.width * 0.8) / w, (p.height * 0.8) / h), k = a.width ? a.width / w : a.height ? a.height / h : fit;
  const size = { width: a.width ?? Math.round(w * k), height: a.height ?? Math.round(h * k) };
  return newLayer(m.name.slice(0, 40), m.kind === 'video' ? { type: 'video', assetId: m.id, ...size, offset: 0, loop: false } : { type: 'image', assetId: m.id, ...size }, a.x ?? p.width / 2, a.y ?? p.height / 2);
}
export function copyScene(s: Scene, name: string): Scene {
  const copy = structuredClone(s) as Scene;
  // Whoever holds something in the copy is the copy of the one who held it.
  const fresh = new Map(copy.layers.map((l) => [l.id, uid('lay')])); return { ...copy, id: uid('scn'), name, layers: copy.layers.map((l) => ({ ...l, id: fresh.get(l.id)!, ...(l.held && { held: { ...l.held, keys: l.held.keys.map((k) => ({ ...k, by: k.by && (fresh.get(k.by) ?? null) })) } }), ...(l.parent && { parent: fresh.get(l.parent) }), ...(l.mask && { mask: { ...l.mask, by: fresh.get(l.mask.by) ?? '' } }) })) };
}
export function removeScene(d: Draft<Project>, id: string) { d.scenes = d.scenes.filter((x) => x.id !== id); d.audio = d.audio.filter((c) => c.sceneId !== id); }

/** Change the frame rate and keep every moment where it was in time. */
export function changeFps(d: Draft<Project>, fps: number) {
  const k = fps / d.fps, f = (n: number) => Math.round(n * k), keys = (a: { keys: { frame: number }[] }) => { const seen = new Set<number>(); a.keys = a.keys.filter((x) => { x.frame = f(x.frame); return !seen.has(x.frame) && !!seen.add(x.frame); }) as never; };
  for (const s of d.scenes) {
    s.duration = Math.max(1, f(s.duration)); s.transition.frames = f(s.transition.frames);
    Object.values(s.camera).forEach(keys);
    for (const l of s.layers) {
      l.start = f(l.start); if (l.end !== null) l.end = Math.max(l.start + 1, f(l.end)); Object.values(l.transform).forEach(keys); for (const q of l.held?.keys ?? []) { q.frame = f(q.frame); q.over = f(q.over); }
      if (l.content.type === 'drawing') { const seen = new Set<number>(), gone: string[] = []; for (const c of l.content.cels) { c.frame = f(c.frame); if (seen.has(c.frame)) gone.push(c.id); else seen.add(c.frame); } if (gone.length) l.content.cels = without(l.content.cels as Cel[], gone) as Draft<Cel[]>; }
      if (l.content.type === 'drawing' && l.content.bend) keys(l.content.bend); for (const e of l.effects ?? []) { keys(e.amount); keys(e.size); } if (l.boil) l.boil.hold = Math.max(1, f(l.boil.hold));
      if (l.motion) { l.motion.enterFrames = Math.max(1, f(l.motion.enterFrames)); l.motion.exitFrames = Math.max(1, f(l.motion.exitFrames)); }
      if ('cues' in l.content) for (const c of l.content.cues) c.frame = f(c.frame);
      if (l.content.type === 'video' && l.content.time) keys(l.content.time);
      if (l.content.type === 'puppet') { for (const q of l.content.acts) q.frame = f(q.frame); for (const q of l.content.poses) q.frame = f(q.frame); for (const q of [...(l.content.looks ?? []), ...(l.content.turns ?? []), ...(l.content.wears ?? [])]) { q.frame = f(q.frame); q.over = f(q.over); } }
      if (l.content.type === 'image' && l.content.poses) for (const q of l.content.poses) { q.frame = f(q.frame); if (q.bend) q.bend.over = Math.max(1, f(q.bend.over)); }
      if (l.content.type === 'character') { for (const c of l.content.actions) c.frame = f(c.frame); for (const c of l.content.expressions) c.frame = f(c.frame); for (const q of l.content.looks ?? []) { q.frame = f(q.frame); q.over = f(q.over); } }
    }
  }
  for (const c of d.audio) { c.start = f(c.start); c.duration = Math.max(1, f(c.duration)); c.fadeIn = f(c.fadeIn); c.fadeOut = f(c.fadeOut); }
  d.fps = fps;
}

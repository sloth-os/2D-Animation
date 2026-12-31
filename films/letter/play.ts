import type { Director } from '../director.ts';
import { LINES } from './lines.ts';

export type Speak = (scene: string | number, key: string, at: number, who?: string) => Promise<number>;
type Any = Record<string, unknown>;
const CALM = { belt: false, headband: false, scarf: false, gloves: false, mask: false, cape: false, weapon: 'none' }, FUR = '#e0954c';
/** Who sits at the table. The cat stands on a stool that nobody sees. */
const PEOPLE = [{ name: 'Nora', at: [-0.62, 0.1], height: 1.52, heads: 5.2, sleeves: 'long', wears: 'shirt', ...CALM }, { name: 'Otto', at: [0.62, 0.05], height: 1.7, heads: 5.3, sleeves: 'long', wears: 'jacket', accent: '#8a3b34', ...CALM }, { name: 'Miso', at: [0.02, -0.16], height: 1.04, heads: 2.8, wears: 'shirt', sleeves: 'long', skin: FUR, top: FUR, bottom: FUR, shoes: FUR, ...CALM }];
const TABLE = [{ name: 'Table', kind: 'box', at: [0, 0.72], up: 0.72, size: [2.1, 0.06, 0.8], color: '#8a5a36', firm: true }, ...[-0.95, 0.95].flatMap((x, i) => [0.42, 1.02].map((z, j) => ({ name: `Leg ${i * 2 + j}`, kind: 'box', at: [x, z], size: [0.08, 0.72, 0.08], color: '#6e452a', firm: true })))];
const ENVELOPE = { name: 'Letter', kind: 'box', at: [-0.18, 0.62], up: 0.78, size: [0.26, 0.012, 0.16], turn: -12, color: '#f4ead2', firm: true }, OPENED = { name: 'Envelope', kind: 'box', at: [0.1, 0.8], up: 0.78, size: [0.26, 0.006, 0.16], turn: 24, color: '#efe3c6', firm: true }, PAGE = { name: 'Page', kind: 'box', at: [-0.6, 0.46], up: 0.93, size: [0.25, 0.33, 0.004], turn: 14, color: '#f6efdc', firm: true };
/** Places the camera looks from. */
const cam = (at: number, camera_at: number[], look_at: number[], lens: number, more: Any = {}) => ({ at: Math.max(0, Math.round(at * 100) / 100), view: 'free', camera_at, look_at, lens, stays: true, ...more });
const NORA = (at: number, more: Any = {}) => cam(at, [0.12, 1.42, 1.42], [-0.6, 1.45, 0.1], 72, { focus: { on: 'Nora', open: 2.8 }, ...more }), OTTO = (at: number, more: Any = {}) => cam(at, [-0.16, 1.56, 1.38], [0.6, 1.615, 0.05], 72, { focus: { on: 'Otto', open: 2.8 }, ...more }), MISO = (at: number, more: Any = {}) => cam(at, [0.02, 1.02, 1.35], [0.02, 1.06, -0.16], 70, { focus: { on: 'Miso', open: 2.8 }, ...more });

/** The film itself. */
export async function build(d: Director, speak: Speak, o: { value: (n: string) => string | undefined; has: (n: string) => boolean }) {
  const go = (n: string, a: Any) => d.do(n, a), only = o.value('scene'), from: Record<string, number> = {}; let before = 0;
  await go('add_character', { name: 'Nora', top: '#c8553d', bottom: '#3b4a6b', shoes: '#4a3728' }); await go('design_face', { who: 'Nora', like: 'girl', hair_style: 'ponytail', hair: '#7a3b22', skin: '#f3c9aa', eyes: '#3f7d58', freckles: true, eye_size: 1.05 });
  await go('add_character', { name: 'Otto', top: '#5d6b4a', bottom: '#4b4038', shoes: '#33291f' }); await go('design_face', { who: 'Otto', like: 'elder', hair: '#dcd7cf', skin: '#e8b996', eyes: '#5b7fa6' });
  await go('add_character', { name: 'Miso', species: 'cat', skin: FUR, top: FUR, bottom: FUR });
  await d.set('kitchen', '', undefined, true);
  /** A scene in the kitchen: who looks where at first, what lies on the table, then the lines, the cameras and the acting. */
  const kitchen = async (name: string, i: number, faces: number[], things: Any[], play: (say: (key: string, gap?: number) => Promise<number>, t: () => number) => Promise<{ seconds: number; camera: Any[]; acts: [string, Any[]][]; poses?: Any[]; /** Lines that are acted by hand alone. */ hand?: string[] }>) => {
    if (i) await go('add_scene', { name, seconds: 60 }); else await go('update_scene', { scene: 1, name, seconds: 60 }); let t = 0; const WHO: Record<string, string> = { n: 'Nora', o: 'Otto' };
    await go('stage_fight', { scene: name, name: 'Kitchen', fighters: PEOPLE.map((f, k) => ({ ...f, faces: faces[k] })), beats: PEOPLE.map((f, k) => ({ at: 0, who: f.name, does: 'stand', seconds: 60, faces: faces[k] })), camera: [cam(0, [0, 1.4, 3.4], [0, 1.2, 0], 30)], things: [...TABLE, ...things], style: { on_twos: 2, impact_frames: false, trails: 0, line: 3.2 }, sounds: false, end: 60, setting: { light_from: 12, light_up: 52, shadow_depth: 0.42 } });
    const said: string[] = [], made = await play(async (key, gap = 0.4) => { said.push(key); from[key] = before + t + gap; t = await speak(name, key, t + gap, WHO[key[0]]); return t; }, () => t);
    for (const key of said) if (!made.hand?.includes(key)) await go('play_line', { scene: name, line: LINES[key], strength: 0.95 }); for (const [who, cues] of made.acts) await go('act_face', { scene: name, layer: who, cues, replace: false }); for (const q of made.poses ?? []) await go('pose_fighter', { scene: name, ...q });
    await go('change_fight', { scene: name, remove: ['s1'], add_shots: made.camera }); await go('update_scene', { scene: name, seconds: made.seconds }); await go('enter_painting', { scene: name, picture: 'kitchen', horizon: 0.47, centre: 0.5, eye_height: 1.4, lens: 20, stands: 3.4, room: [0.265, 0.184, 0.742, 0.673], light: 0.42 }); from[name] = before; before += made.seconds;
  };
  const wants = (n: string) => !only || only === n;
  if (wants('1')) await kitchen('The envelope', 0, [30, -34, 0], [ENVELOPE], async (say, t) => {
    await say('n1', 4.2); const n1 = t(); await say('o1', 0.75); const o1 = t(); await say('n2', 0.6); const n2 = t(); await say('o2', 0.55); const o2 = t(); await say('n3', 0.3); const n3 = t(); await say('o3', 0.45); const o3 = t(), noise = o2 - 1.9;
    return { seconds: o3 + 1.5, camera: [
      cam(0, [0.05, 1.42, 3.2], [0, 1.24, 0], 29, { push: 0.24 }), NORA(3.3), OTTO(n1 + 0.45), NORA(o1 + 0.3, { push: 0.12 }), cam(n2 + 0.3, [-1.25, 1.62, -0.45], [0.63, 1.57, 0.234], 52, { focus: { on: 'Otto', open: 2.8 }, push: 0.06 }), NORA(o2 + 0.02), OTTO(n3 + 0.25), MISO(o3 + 0.12),
    ], acts: [
      ['Nora', [{ at: 0, mood: 'anxious', strength: 0.8, turn: 8, look_x: 0.25, look_y: 0.75, nod: 10 }, { at: 1.7, takes: 0.4, look_x: 0.6, look_y: 0.1, nod: 2, turn: 26 }, { at: 2.7, takes: 0.4, look_x: 0.2, look_y: 0.8, nod: 11, turn: 6 }, { at: 3.7, mood: 'worried', strength: 0.9, look_x: 0.15, look_y: 0.7, nod: 9, turn: 6, press_lips: 0.5 }, { at: n1 + 0.1, takes: 0.4, mood: 'anxious', look_x: 0.55, look_y: -0.1, nod: 0, turn: 30, bite_lip: 0.8 }]],
      ['Otto', [{ at: 0, mood: 'content', strength: 0.7, turn: -14, look_x: -0.3, look_y: 0.6, nod: 6 }, { at: 1.2, takes: 0.4, look_x: -0.7, look_y: 0.1, nod: 0, turn: -24 }, { at: noise - 0.1, takes: 0.4, mood: 'sly', strength: 0.9, one_brow: 0.7, turn: -24, look_x: -0.6 }]],
      ['Miso', [{ at: 0, mood: 'curious', look_x: -0.3, look_y: 0.5, nod: 6, turn: -8 }, { at: 2, look_x: 0.5, turn: 16, nod: 0, look_y: 0 }, { at: o3 - 0.5, takes: 0.3, mood: 'doubtful', look_x: 0.85, turn: 24, one_brow: 0.8 }, { at: o3 + 0.55, takes: 0.25, mood: 'bored', strength: 1.1, look_x: 0, turn: 0, lids: 0.45 }]],
    ] };
  });
  if (wants('2')) await kitchen('The page', only ? 0 : 1, [16, -40, 0], [OPENED, PAGE], async (say, t) => {
    // She reads line by line, and everything can be seen before a word is said.
    const read = (at: number, line: number, down: number): Any[] => [{ at, takes: 0.12, look_x: -0.72, look_y: down, flow: 0 }, { at: at + line * 0.34, takes: 0.1, look_x: -0.25, flow: 0 }, { at: at + line * 0.64, takes: 0.1, look_x: 0.22, flow: 0 }, { at: at + line * 0.92, takes: 0.1, look_x: 0.66, flow: 0 }];
    await say('n4', 5.1); const n4 = t(); await say('o4', 0.7); const o4 = t(); await say('n5', 1.0); const n5 = t(); await say('n6', 3.0); const n6 = t(); await say('o5', 0.35); const o5 = t(), wow = n6 - 1.5;
    return { seconds: o5 + 1.0, hand: ['n4', 'n5', 'n6', 'o5'], camera: [
      NORA(0, { camera_at: [-0.3, 1.4, 1.5], look_at: [-0.62, 1.37, 0.1], lens: 58, push: 0.2 }), OTTO(n4 + 0.35), NORA(o4 + 0.35, { camera_at: [-0.3, 1.4, 1.5], look_at: [-0.62, 1.41, 0.1], lens: 68, push: 0.14 }), OTTO(n6 + 0.1, { push: 0.1 }), MISO(o5 - 0.05),
    ], poses: [{ who: 'Nora', at: 0, blend: 0.01, hold: 60, left_hand: [-0.18, -0.42, 0.72], right_hand: [-0.18, -0.42, 0.72] }],
    acts: [
      ['Nora', [{ at: 0, mood: 'hopeful', strength: 0.7, nod: 17, turn: 2, look_y: 0.8, look_x: -0.6 }, ...read(0.6, 1.1, 0.8), ...read(1.8, 1.1, 0.88), { at: 2.95, takes: 0.12, look_x: -0.6, look_y: 0.95, flow: 0 }, { at: 3.35, takes: 0.5, mood: 'worried', strength: 1.1, nod: 18, look_x: -0.2, look_y: 0.95 }, { at: 4.4, takes: 0.7, mood: 'sad', strength: 1, nod: 19, look_x: 0, look_y: 0.95, tears: 0.2 }, { at: n4 + 0.6, takes: 0.6, mood: 'disappointed', strength: 1.1, turn: 6, nod: 20, look_y: 0.95, tears: 0.3, quiver: 0.5 }, { at: o4 + 0.7, takes: 0.45, turn: 9, nod: 5, look_x: 0.8, look_y: 0.05, mood: 'sad', strength: 0.9, smile: 0.12, tears: 0.42 },
        { at: n5 + 0.25, takes: 0.6, mood: 'sad', strength: 1, turn: 2, nod: 19, look_x: -0.5, look_y: 0.95, tears: 0.4 }, ...read(n5 + 0.8, 0.9, 0.95), { at: n5 + 1.95, takes: 0.12, mood: 'confused', strength: 0.8, nod: 18, turn: 2, look_x: -0.4, look_y: 0.95, tears: 0.3 }, { at: n5 + 2.35, takes: 0.22, mood: 'shocked', strength: 0.95, nod: 8, turn: 0, look_x: 0, look_y: 0.7, take: 0.6, tears: 0.25, hands: 'mouth' }, { at: n5 + 2.95, takes: 0.3, mood: 'amazed', strength: 0.9, turn: 12, nod: -2, look_x: 0.7, look_y: 0, tears: 0.3 }, { at: wow, takes: 0.25, mood: 'joyful', strength: 1.15, turn: 14, nod: -6, look_x: 0.5, tears: 0.3, take: 0.5, hands: 'fists' }]],
      ['Otto', [{ at: 0, mood: 'curious', strength: 0.6, turn: -20, look_x: -0.6 }, { at: n4 + 0.1, takes: 0.4, mood: 'worried', strength: 1, turn: -24, look_x: -0.6, nod: 4 }, { at: n6 + 0.02, takes: 0.25, mood: 'laughing', strength: 1.05, turn: -10, nod: -8, take: 0.6 }, { at: o5 + 0.3, takes: 0.5, mood: 'proud', turn: -20, look_x: -0.5, tears: 0.3, hands: 'heart' }]],
      ['Miso', [{ at: 0, mood: 'curious', turn: -16, look_x: -0.6 }, { at: o5 + 0.12, takes: 0.16, mood: 'shocked', strength: 1.2, turn: 12, look_x: 0.5, take: 0.9, sign: 'shock', hands: 'cheeks' }]],
    ] };
  });
  if (wants('3')) await kitchen('Onions', only ? 0 : 2, [34, -30, 0], [OPENED], async (say, t) => {
    await say('n7', 1.0); const n7 = t(); await say('o6', 0.75); const o6 = t(); await say('n8', 0.45); const n8 = t(); await say('o7', 0.95); const o7 = t(); await say('n9', 1.1); const n9 = t(), end = n9 + 10.2;
    return { seconds: end, camera: [
      cam(0, [-0.15, 1.46, 2.5], [0, 1.4, 0], 44, { focus: { on: 'Nora', open: 5.6 }, push: 0.1 }), OTTO(n7 + 0.05), cam(o6 + 0.2, [1.42, 1.78, 0.52], [-0.52, 1.43, 0.14], 50, { focus: { on: 'Nora', open: 2.8 } }), OTTO(n8 + 0.12, { push: 0.1 }), NORA(o7 + 0.45, { push: 0.14 }), OTTO(n9 + 0.25, { camera_at: [0.02, 1.57, 1.35], look_at: [0.62, 1.63, 0.05], lens: 80, push: 0.2 }),
    ], acts: [
      ['Nora', [{ at: 0, mood: 'joyful', strength: 0.9, turn: 20, look_x: 0.4 }, { at: 0.75, takes: 0.4, mood: 'curious', strength: 1, turn: 26, look_x: 0.6, smile: 0.25, lean: 5 }, { at: o6 + 0.3, takes: 0.35, mood: 'doubtful', strength: 1.1, turn: 24, look_x: 0.6, smile: 0.15, one_brow: 0.9 }, { at: n8 + 0.1, takes: 0.4, mood: 'amused', turn: 24, look_x: 0.6 }, { at: o7 + 0.55, takes: 0.7, mood: 'loving', strength: 1.1, turn: 24, look_x: 0.55, tears: 0.3, hands: 'heart' }]],
      ['Otto', [{ at: 0, mood: 'moved', strength: 1, turn: -22, look_x: -0.6, tears: 0.4 }, { at: n7 + 0.15, takes: 0.25, mood: 'embarrassed', strength: 1, turn: 24, look_x: 0.7, nod: 3, tears: 0.62, take: 0.3, hands: 'tear' }, { at: o6 - 1.2, takes: 0.35, mood: 'stubborn', strength: 0.8, turn: 14, look_x: -0.2, tears: 0.6 }, { at: n8 + 0.25, takes: 0.4, look_x: -0.8, turn: 4 }, { at: n8 + 0.8, takes: 0.3, mood: 'stubborn', strength: 0.9, look_x: 0.4, turn: 18, nod: -5, tears: 0.6 }, { at: o7 + 0.2, takes: 0.4, mood: 'embarrassed', strength: 0.7, turn: 10, tears: 0.55 },
        // The last picture has no words: he takes it in, fights it, and gives up.
        { at: n9 + 0.35, takes: 0.5, mood: 'surprised', strength: 0.45, turn: -14, look_x: -0.55, tears: 0.5 }, { at: n9 + 1.35, takes: 0.7, mood: 'moved', strength: 0.9, turn: -20, look_x: -0.55, tears: 0.6, quiver: 0.6, press_lips: 0.4 }, { at: n9 + 2.7, takes: 0.6, mood: 'crying', strength: 0.55, turn: -8, nod: 8, lids: 0.05, tears: 0.9, quiver: 0.7, smile: 0.2, hands: 'tear' }, { at: n9 + 4.2, takes: 0.9, mood: 'loving', strength: 1.1, turn: -20, nod: 2, look_x: -0.5, tears: 0.75, hands: 'heart' }]],
      ['Miso', [{ at: 0, mood: 'content', turn: 10, look_x: 0.4 }]],
    ] };
  });
  if (!only) {
    // The end: he stays in the picture while it goes dark, and the name of the film comes where nobody has to read it over a face.
    const last = d.h.store.project.scenes.at(-1)!, end = last.duration / 24; await go('add_shape', { scene: last.id, shape: 'rect', x: 960, y: 540, width: 1940, height: 1100, fill: '#0d0a12', name: 'Dark' }); await go('animate', { scene: last.id, layer: 'Dark', keys: [{ at: 0, opacity: 0 }, { at: end - 4.1, opacity: 0 }, { at: end - 2.7, opacity: 1 }] }); await go('add_text', { scene: last.id, text: 'The Letter', x: 960, y: 520, size: 92, color: '#f4e6c8', font: 'serif', name: 'Title' }); await go('animate', { scene: last.id, layer: 'Title', keys: [{ at: 0, opacity: 0 }, { at: end - 2.9, opacity: 0 }, { at: end - 2.1, opacity: 1 }] });
    await go('add_sound', { effect: 'rain', at: 0, seconds: before, volume: 0.16, loop: true, fade_in: 1, fade_out: 2 }); const id = (await d.h.add(new Uint8Array((await import('./score.ts')).score(from, before)), { name: 'The Letter', kind: 'audio', mime: 'audio/mpeg', provenance: { origin: 'rendered' } })).id; await go('add_sound', { asset: id, track: 'music', at: 0, volume: 0.62 });
    console.log(JSON.stringify(await go('level_sound', {})).slice(0, 400)); console.log(JSON.stringify(await go('check_film', {})).slice(0, 2500));
  }
  await d.h.flush();
  if (o.value('say')) console.log(JSON.stringify(from));
  const pic = o.value('sheet'); if (pic) {
    const { createCanvas, loadImage } = await import('@napi-rs/canvas'), { writeFileSync } = await import('node:fs'), p = d.h.store.project, all: [number, number][] = [], given = o.value('at')?.split(',').map(Number), every = Number(o.value('every') ?? 1); p.scenes.forEach((s, i) => { if (given) { if (!i) for (const t of given) all.push([0, Math.round(t * 24)]); } else for (let f = 0; f < s.duration; f += Math.round(every * 24)) all.push([i, f]); });
    const W = Number(o.value('wide') ?? 384), H = Math.round((W * 9) / 16), cols = Number(o.value('cols') ?? 5), c = createCanvas(W * cols, H * Math.ceil(all.length / cols)), g = c.getContext('2d'); for (const [i, [s, f]] of all.entries()) { const { data } = await d.h.renderFrame(s, f, W); g.drawImage(await loadImage(Buffer.from(data, 'base64')), (i % cols) * W, Math.floor(i / cols) * H); g.font = '15px sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; const t = `${s + 1}: ${(f / 24).toFixed(1)}`; g.strokeText(t, (i % cols) * W + 6, Math.floor(i / cols) * H + 17); g.fillText(t, (i % cols) * W + 6, Math.floor(i / cols) * H + 17); } writeFileSync(pic, c.toBuffer('image/jpeg', 86));
  }
  d.h.close();
}

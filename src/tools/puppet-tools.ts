import type { Draft } from 'immer';
import { sample, setKey, setValue } from '../engine/anim.ts';
import { cutOut } from '../engine/cutout.ts';

import { dist, JOINTS, LIMBS, tall, type Dab, type Joint, type Point, type Rig } from '../engine/rig/bones.ts';
import { LOOK_LIMITS, MOODS, PLAIN, type FaceKey, type Look, type Mood } from '../engine/rig/look.ts';
import { ACTS, type PoseKey } from '../engine/rig/move.ts';
import { BONES } from '../engine/rig/parts.ts';
import type { Puppet } from '../engine/rig/puppet.ts';
import { EASES, type Ease, type Layer, type Project } from '../engine/types.ts';
import { figures, hasBackdrop, isPlain, motionFrom, onlyFigure, rigOf, wholeOne, withFace } from '../pose/rigging.ts';
import { AT, fail, findCharacter, findLayer, findScene, inLayer, insert, json, mediaLayer, PLACE, SCENE, sec, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), camel = (s: string) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());
const LAYER = S.str('Layer name or id of the puppet'), ACT = `One of: ${ACTS.join(', ')}. Or the name or id of a copied movement`;
const material = (p: Project, ref: string) => p.assets.find((x) => x.id === ref) ?? p.assets.find((x) => x.name.toLowerCase() === ref.toLowerCase()) ?? fail(`There is no material "${ref}".`);
const puppetOf = (l: Layer): Puppet => (l.content.type === 'puppet' ? l.content : fail(`"${l.name}" is not a puppet. Make it one with rig_picture first.`));
const known = (p: Project, act: string) => ((ACTS as readonly string[]).includes(act) ? act : p.motions?.find((m) => m.id === act || m.name.toLowerCase() === act.toLowerCase())?.id ?? fail(`There is no act "${act}". There are: ${ACTS.join(', ')}${p.motions?.length ? `, and the copied movements ${p.motions.map((m) => `"${m.name}"`).join(', ')}` : ''}.`));
const put = <T extends { frame: number }>(list: T[], item: T) => { const i = list.findIndex((q) => q.frame >= item.frame); if (i < 0) list.push(item); else if (list[i].frame === item.frame) list[i] = item; else list.splice(i, 0, item); };
const says = (r: Rig) => ({ kind: r.kind, facing: r.facing, sure: r.sure, joints: Object.fromEntries((r.kind === 'thing' ? (['head', 'neck', 'hips'] as Joint[]) : JOINTS).map((j) => [snake(j), r.joints[j].map(Math.round)])), ...(r.still.length && r.kind === 'figure' && { not_moved: r.still.map(snake) }), behind_the_body: r.behind.map(snake), hanging_parts: r.tails.length, face: r.face ? { x: Math.round(r.face.at[0]), y: Math.round(r.face.at[1]), width: Math.round(r.face.size[0] * 2), height: Math.round(r.face.size[1] * 2), nose: r.face.nose.map(Math.round), eyes: r.eyes.map((e) => [...e.at, e.size].map(Math.round)), ...(r.mouth && { mouth: [...r.mouth.at, r.mouth.size].map(Math.round) }), use: 'act_face turns the head and changes the look' } : 'none found: adjust_rig can mark it, if both eyes can be seen',
  ...(r.kind === 'figure' && (r.sure ?? 1) < 0.3 && { next: 'The joints were hard to find. Look at the figure in an act such as cheer, and move wrong joints with adjust_rig. If only a head or a bust is drawn, rig it again with thing: true.' }), ...(r.kind === 'thing' && { next: 'No figure with arms and legs was found, so it bends as one piece: sway, float, hop, breathe, nod.' }) });

/** Looks for the face of a puppet in its picture, and keeps it. */
async function lookForFace(h: Parameters<Tool['run']>[1], scene: string, layer: Layer): Promise<Puppet> {
  const c = puppetOf(layer), rig = withFace(c.rig, await (h.rigging ?? fail('Pictures cannot be read here.')).pixels(c.assetId)); h.store.update(`Look for the face of ${layer.name}`, (d) => { const l = inLayer(d, scene, layer.id).content; if (l.type === 'puppet') l.rig = rig as Draft<Rig>; }); return puppetOf(findLayer(findScene(h.store.project, scene), layer.id));
}

/** The way a puppet walks: how far it gets in a second at its usual pace, in pixels of the film. */
export function pace(c: Puppet, act: string, scale: number) { const J = c.rig.joints, leg = (dist(J.leftHip, J.leftFoot) + dist(J.rightHip, J.rightFoot)) / 2, run = act === 'run', k = (c.width / c.rig.size[0]) * scale; return Math.max(20, Math.min(leg, tall(c.rig) * 0.5) * k * (run ? (0.62 * 1.45) / 0.4 : (0.42 * 0.95) / 0.6)); }

export const puppetTools: Tool[] = [
  tool({
    name: 'rig_picture', title: 'Bring a drawing to life', description: 'Turn one drawn figure into a puppet that moves: its joints are found, it is cut along its lines into body, arms, legs and tails, what they covered is filled in, and it bends by a skeleton. It costs nothing and works offline, so one generated drawing can play a whole shot. Give a picture layer to turn, or an asset to place. Best: one whole figure, arms a little away from the body, on a plain backdrop (it is cut out by itself). Its face is found too, when both eyes show: then its head turns up to 40 degrees, it looks about, blinks and changes its look with act_face. It cannot turn round to its other side: for that, use another drawing. Then use direct_puppet.',
    parameters: S.obj({ scene: SCENE, layer: S.str('A picture layer to turn into a puppet'), asset: S.str('Or: asset id or name of a picture to place'), act: S.str(`What it does first. ${ACT}. Default breathe`), figure: S.int('Which figure, from left to right, when the drawing holds several. Default: the one that seems to stand whole', 1, 50), thing: S.bool('It is a tree, a flag, a fish: no arms and legs, it only bends'), ...PLACE, width: S.num(undefined, 1, 20000), height: S.num(undefined, 1, 20000) }, ['scene']),
    run: async (a, h) => {
      const p = h.store.project, s = findScene(p, a.scene), old = a.layer ? findLayer(s, a.layer) : null, act = known(p, a.act ?? 'breathe'), rigging = h.rigging ?? fail('Pictures cannot be read here.'); if (old && old.content.type !== 'image') fail(`"${old.name}" is not a picture.`); if (!old && !a.asset) fail('Give a layer or an asset.');
      let m = material(p, old ? (old.content as { assetId: string }).assetId : a.asset); if (m.kind !== 'image') fail(`"${m.name}" is not a picture.`); const look = await rigging.pixels(m.id), painted = hasBackdrop(look);
      if (painted) { if (!isPlain(look)) fail(`"${m.name}" has a painted background, so the figure cannot be cut out of it. Use a drawing of the figure alone on a plain bright backdrop.`); cutOut(look); }
      const all = figures(look), pick = all.length > 1 ? all[(a.figure ?? wholeOne(all, look.width) + 1) - 1] ?? fail(`This drawing holds ${all.length} figures.`) : all[0] ?? fail('Nothing would be left of this picture without its backdrop.');
      let part = { x: 0, y: 0, width: look.width, height: look.height };
      if (painted || all.length > 1) { const made = await h.repaint!(m.id, `${m.name} ${all.length > 1 ? `figure ${all.indexOf(pick) + 1}` : 'cut out'}`, (q) => { if (painted) cutOut(q); return (part = onlyFigure(q, pick)); }); m = h.store.project.assets.find((x) => x.id === made.id) ?? m; }
      const several = all.length > 1 ? { figures_in_the_drawing: all.length, took: all.indexOf(pick) + 1 } : {}, rig = await rigOf(rigging, m.id, a.thing), base = { type: 'puppet' as const, assetId: m.id, rig, acts: [{ frame: 0, act, strength: 1, speed: 1 }], poses: [], life: 1, hold: 1 };
      if (old) {
        // The figure stays where it was in the picture.
        const c = old.content as { width: number; height: number }, kx = c.width / look.width, ky = c.height / look.height, dx = (part.x + part.width / 2 - look.width / 2) * kx, dy = (part.y + part.height / 2 - look.height / 2) * ky;
        h.store.update(`Bring ${old.name} to life`, (d) => { const l = inLayer(d, s.id, old.id); l.content = { ...base, width: Math.round(part.width * kx), height: Math.round(part.height * ky) } as Draft<Puppet>;
          for (const [axis, by, scale] of [['x', dx, l.transform.scaleX.value], ['y', dy, l.transform.scaleY.value]] as const) { l.transform[axis].value += by * scale; for (const k of l.transform[axis].keys) k.value += by * scale; }
        }); return json({ layer: old.name, id: old.id, ...several, ...says(rig) });
      }
      const pic = mediaLayer(h.store.project, m, a), size = pic.content as { width: number; height: number }, layer: Layer = { ...pic, content: { ...base, width: size.width, height: size.height } }, made = JSON.parse(insert(h.store, s.id, layer, a, `Bring ${m.name} to life`).text); return json({ ...made, ...several, ...says(rig) });
    },
  }),
  tool({
    name: 'direct_puppet', title: 'Direct a puppet', description: 'Say what a puppet does and when. It keeps doing an act until the next one. With move_to_x it goes there and turns to face the way it goes; walk and run take as long as its steps need, unless move_seconds is given. strength makes an act larger or smaller, speed faster or slower.',
    parameters: S.obj({ scene: SCENE, layer: LAYER, cues: S.list(S.obj({ at: AT, act: S.str(ACT), strength: S.num('1 is usual', 0, 3), speed: S.num('1 is usual', 0, 8), move_to_x: S.num('Pixels'), move_seconds: S.num(undefined, 0.05) }, ['at']), 'In time order'), replace: S.bool('Forget the earlier acts first. Default true'), life: S.num('Breathing, swaying and blinking by itself: 0 is none, 1 is usual', 0, 2), hold: S.int('Film frames that each drawing stays: 2 moves like drawn animation', 1, 12), speaks_for: S.str('Character whose spoken lines move its mouth. Needs a mouth: see adjust_rig') }, ['scene', 'layer']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer), fps = p.fps; puppetOf(layer); const cues = [...(a.cues ?? [])].sort((x: any, y: any) => x.at - y.at).map((q: any) => ({ ...q, act: q.act ? known(p, q.act) : undefined })), who = a.speaks_for ? findCharacter(p, a.speaks_for) : null, arrives: number[] = [];
      store.update(`Direct ${layer.name}`, (d) => {
        const l = inLayer(d, s.id, layer.id), c = l.content; if (c.type !== 'puppet') return; if (a.life != null) c.life = a.life; if (a.hold != null) c.hold = a.hold; if (who) c.characterId = who.id; if (!cues.length) return;
        if (a.replace !== false) { c.acts = cues[0].at * fps <= l.start ? [] : c.acts.slice(0, 1); if (cues.some((q) => q.move_to_x != null)) l.transform.x = { value: sample(l.transform.x, l.start), keys: [] }; }
        for (const q of cues) {
          const frame = Math.round(q.at * fps), own = Math.max(0, frame - l.start), act = q.act ?? (q.move_to_x != null ? 'walk' : undefined); let speed = q.speed ?? 1;
          if (q.move_to_x != null) {
            const from = sample(l.transform.x, frame), far = Math.abs(q.move_to_x - from), scale = Math.abs(sample(l.transform.scaleX, frame)), usual = pace(c as Puppet, act!, scale) * speed, frames = Math.max(1, Math.round((q.move_seconds ?? far / usual) * fps)); if (q.move_seconds != null && q.speed == null && (act === 'walk' || act === 'run')) speed = Math.max(0.4, Math.min(2.5, far / q.move_seconds / usual));
            // Constant speed keeps the feet in step with the ground.
            setKey(l.transform.x, frame, from, 'linear'); setKey(l.transform.x, frame + frames, q.move_to_x, 'linear'); arrives.push(sec(frame + frames, fps));
            const drawn = c.rig.facing === 'front' ? 0 : c.rig.facing === 'right' ? 1 : -1, way = Math.sign(q.move_to_x - from), now = sample(l.transform.scaleX, frame); if (drawn && way && way * drawn !== Math.sign(now)) { if (frame <= l.start) setValue(l.transform.scaleX, frame, -now, false); else { setKey(l.transform.scaleX, Math.max(0, frame - 1), now, 'hold'); setKey(l.transform.scaleX, frame, -now, 'hold'); } }
            if (act) put(c.acts, { frame: own, act, strength: q.strength ?? 1, speed: Math.round(speed * 100) / 100 }); const next = cues[cues.indexOf(q) + 1]; if (frame + frames < s.duration && (!next || next.at * fps > frame + frames)) put(c.acts, { frame: own + frames, act: 'breathe', strength: 1, speed: 1 });
          } else if (act) put(c.acts, { frame: own, act, strength: q.strength ?? 1, speed });
        }
        if (c.acts[0]?.frame) c.acts.unshift({ frame: 0, act: 'breathe', strength: 1, speed: 1 });
      });
      const late = cues.find((q) => q.at * fps >= s.duration); return json({ ok: true, ...(arrives.length && { arrives_at: arrives }), ...(late && { warnings: [`The cue at ${late.at}s is after the scene ends (${sec(s.duration, fps)}s).`] }) });
    },
  }),
  tool({
    name: 'pose_puppet', title: 'Pose a puppet by hand', description: `Set poses of your own at moments, on top of what the puppet does. Between two poses it moves smoothly. Each bone turns by degrees from how it is drawn or acted: a positive turn swings a hanging arm or leg towards the right of the picture, and tips the head or trunk to its left. Bones: ${BONES.map(snake).join(', ')}. A forearm turns with its arm, and what is given for it is the bend on top. Use the act "still" when only the poses should count.`,
    parameters: S.obj({ scene: SCENE, layer: LAYER, poses: S.list(S.obj({ at: AT, ease: S.one(EASES, 'How it moves on to the next pose. Default inOut'), turns: S.obj(Object.fromEntries(BONES.map((b) => [snake(b), S.num('Degrees', -360, 360)]))), shift: S.list(S.num(), 'Moves the hips [right, down] in hundredths of the figure’s height. The feet stay where they stand') }, ['at'])), replace: S.bool('Forget the earlier poses first. Default true') }, ['scene', 'layer', 'poses']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer); puppetOf(layer);
      const keys: PoseKey[] = a.poses.map((q: any) => ({ frame: Math.max(0, Math.round(q.at * p.fps) - layer.start), ease: (q.ease ?? 'inOut') as Ease, turns: Object.fromEntries(Object.entries(q.turns ?? {}).map(([b, v]) => [camel(b), Math.round((((v as number) * Math.PI) / 180) * 1e4) / 1e4])), ...(q.shift && { hips: [(q.shift[0] ?? 0) / 100, (q.shift[1] ?? 0) / 100] as Point }) }));
      store.update(`Pose ${layer.name}`, (d) => { const c = inLayer(d, s.id, layer.id).content; if (c.type !== 'puppet') return; if (a.replace !== false) c.poses = []; for (const k of keys) put(c.poses, k as Draft<PoseKey>); }); return json({ poses: keys.length });
    },
  }),
  tool({
    name: 'act_face', title: 'Act with a face', description: `Turn the head of a puppet, move its eyes and change its look, on top of what its act does with them. Each cue begins at its time, takes \`takes\` seconds and then stays until the next. What a cue leaves out stays as it was; a mood sets the whole look and keeps the turn of the head. The eyes arrive before the head by themselves, and a large turn blinks. It replaces new drawings for looks, talks and quiet reactions. Moods: ${Object.keys(MOODS).join(', ')}.`,
    parameters: S.obj({ scene: SCENE, layer: LAYER, cues: S.list(S.obj({ at: AT, takes: S.num('Seconds. Default 0.35', 0, 60), mood: S.one(Object.keys(MOODS)), turn: S.num('Degrees that the head turns towards the right of the film, below 0 towards the left. As drawn is 0', ...LOOK_LIMITS.turn), nod: S.num('Degrees down, below 0 up', ...LOOK_LIMITS.nod), look_x: S.num('Eyes: -1 left, 1 right', -1, 1), look_y: S.num('Eyes: -1 up, 1 down', -1, 1), lids: S.num('0 shut, 1 as drawn, 1.5 wide', ...LOOK_LIMITS.lids), brows: S.num('-1 low, 1 raised', -1, 1), frown: S.num('1 angry, -1 sorrowful', -1, 1), smile: S.num('-1 to 1', -1, 1), mouth_open: S.num(undefined, 0, 1), joy: S.num('With shut lids: 1 shuts them upwards, laughing', 0, 1) }, ['at']), 'In time order', 1), replace: S.bool('Forget the earlier cues first. Default true') }, ['scene', 'layer', 'cues']),
    run: async (a, h) => {
      const { store } = h, p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer); let c = puppetOf(layer);
      // Figures from before faces were known have not been looked at yet.
      if (c.rig.face === undefined && h.rigging) c = await lookForFace(h, s.id, layer); if (!c.rig.face) fail(`No face is known on "${layer.name}". Mark it with adjust_rig: face, eyes and mouth.`);
      const kept = a.replace === false ? c.looks ?? [] : []; let now: Look = kept.at(-1)?.look ?? PLAIN; const keys: FaceKey[] = [...a.cues].sort((x: any, y: any) => x.at - y.at).map((q: any) => {
        const side = sample(layer.transform.scaleX, Math.round(q.at * p.fps)) < 0 ? -1 : 1, own: Partial<Look> = { turn: q.turn == null ? undefined : q.turn * side, nod: q.nod, x: q.look_x == null ? undefined : q.look_x * side, y: q.look_y, lids: q.lids, brows: q.brows, frown: q.frown, smile: q.smile, open: q.mouth_open, joy: q.joy }, given = Object.fromEntries(Object.entries(own).filter(([, v]) => v != null)); now = { ...(q.mood ? { ...PLAIN, turn: now.turn, nod: now.nod, x: now.x, y: now.y, ...MOODS[q.mood as Mood] } : now), ...given }; return { frame: Math.max(0, Math.round(q.at * p.fps) - layer.start), over: Math.round((q.takes ?? 0.35) * p.fps), ease: 'inOut' as Ease, look: now };
      });
      store.update(`Act with the face of ${layer.name}`, (d) => { const l = inLayer(d, s.id, layer.id).content; if (l.type !== 'puppet') return; l.looks = structuredClone(kept) as Draft<FaceKey[]>; for (const k of keys) put(l.looks, k as Draft<FaceKey>); }); return json({ cues: keys.length });
    },
  }),
  tool({
    name: 'paint_weights', title: 'Paint weights', description: `Correct how a puppet bends, as with a weight brush: places near a stroke follow a bone more or less, or bend more evenly. Use it after looking at a wide gesture, where cloth sticks to an arm or a cheek stays behind. Places are in pixels of its picture as drawn. Bones: ${BONES.map(snake).join(', ')}, and tail0, tail1… for hanging parts. Parts: body, left_arm, right_arm, left_leg, right_leg, tail0…`,
    parameters: S.obj({ scene: SCENE, layer: LAYER, strokes: S.list(S.obj({ way: S.one(['more', 'less', 'even'], 'more: follow the bone. less: let go of it. even: smooth what is there'), bone: S.str('Not needed for even'), points: S.list(S.list(S.num(), '[x, y]'), 'Along the stroke', 1), size: S.num('From its middle to its rim, in pixels', 0.5), strength: S.num('Default 0.6', 0, 1), part: S.str('Only this part. Default: all') }, ['way', 'points', 'size'])), replace: S.bool('Forget the earlier strokes first. Default false') }, ['scene', 'layer', 'strokes']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer), c = puppetOf(layer), bones = [...BONES.map(String), ...c.rig.tails.map((_, i) => `tail${i}`)], parts = ['body', ...LIMBS.map(String), ...c.rig.tails.map((_, i) => `tail${i}`)], one = (v: string | undefined, of: string[], what: string) => { const k = camel(v ?? ''); return of.includes(k) ? k : fail(`There is no ${what} "${v ?? ''}". There are: ${of.map(snake).join(', ')}.`); };
      const dabs: Dab[] = a.strokes.map((q: any) => ({ bone: q.way === 'even' && !q.bone ? 'hips' : one(q.bone, bones, 'bone'), ...(q.part && { part: one(q.part, parts, 'part') }), way: q.way, points: q.points.map((v: number[]) => (v.length === 2 ? [v[0], v[1]] : fail('A point needs [x, y].')) as Point), size: q.size, strength: q.strength ?? 0.6 }));
      store.update(`Paint weights of ${layer.name}`, (d) => { const l = inLayer(d, s.id, layer.id).content; if (l.type === 'puppet') l.rig.dabs = [...(a.replace ? [] : l.rig.dabs ?? []), ...dabs] as Draft<Dab[]>; }); return json({ strokes: (puppetOf(findLayer(findScene(store.project, s.id), layer.id)).rig.dabs ?? []).length });
    },
  }),
  tool({
    name: 'adjust_rig', title: 'Correct a skeleton', description: 'Put joints of a puppet right after looking at it, and say what lies in front, which way it faces, and where its eyes and mouth are. Places are in pixels of its picture, from the top left; rig_picture and get_scene tell the picture’s size and joints. With eyes it blinks, with a mouth and speaks_for it speaks, and with a face its head turns.',
    parameters: S.obj({ scene: SCENE, layer: LAYER, joints: S.obj(Object.fromEntries(JOINTS.map((j) => [snake(j), S.list(S.num(), '[x, y]')]))), find_face: S.bool('Look for the face, eyes and mouth in the picture again'), facing: S.one(['left', 'right', 'front']), behind: S.list(S.one(LIMBS.map(snake)), 'Limbs that lie behind the body. All others lie in front'), not_moved: S.list(S.one(LIMBS.map(snake)), 'Limbs to leave as part of the body'), eyes: S.list(S.obj({ x: S.num(), y: S.num(), size: S.num('From the middle to the rim, in pixels', 0.5) }, ['x', 'y', 'size']), 'Empty for none'), mouth: S.obj({ x: S.num(), y: S.num(), size: S.num('Width in pixels. 0 for none', 0) }, ['x', 'y', 'size']), face: S.obj({ x: S.num('Middle of the head'), y: S.num(), width: S.num('Of the head with its cheeks and hat, without ears. 0 for no face', 0), height: S.num(undefined, 0), nose_x: S.num('Tip of the nose'), nose_y: S.num() }, ['x', 'y', 'width', 'height', 'nose_x', 'nose_y']), tails: S.list(S.obj({ from: S.list(S.num(), '[x, y] where it hangs on'), to: S.list(S.num(), '[x, y] of its tip'), loose: S.num('0 is stiff, 1 swings freely', 0, 2) }, ['from', 'to']), 'Tails, ears, ribbons that swing. Replaces the ones that were found') }, ['scene', 'layer']),
    run: async (a, host) => {
      const { store } = host, p = store.project, s = findScene(p, a.scene), layer = findLayer(s, a.layer), [w, h] = puppetOf(layer).rig.size, spot = (v: number[], what: string): Point => { if (v.length !== 2) fail(`${what} needs [x, y].`); if (v[0] < 0 || v[1] < 0 || v[0] > w || v[1] > h) fail(`${what} lies outside the picture, which is ${w} by ${h}.`); return [v[0], v[1]]; };
      if (a.find_face) await lookForFace(host, s.id, layer); if (Object.keys(a).every((k) => ['scene', 'layer', 'find_face'].includes(k) || a[k] == null) && a.find_face) return json(says(puppetOf(findLayer(findScene(store.project, s.id), layer.id)).rig));
      store.update(`Adjust ${layer.name}`, (d) => {
        const c = inLayer(d, s.id, layer.id).content; if (c.type !== 'puppet') return; const r = c.rig;
        for (const [j, v] of Object.entries(a.joints ?? {})) if (v) { r.joints[camel(j) as Joint] = spot(v as number[], j); if (r.kind === 'thing' && !['head', 'neck', 'hips'].includes(j)) { r.kind = 'figure'; r.still = []; } }
        if (a.facing) r.facing = a.facing; if (a.behind) r.behind = a.behind.map(camel); if (a.not_moved) r.still = a.not_moved.map(camel); if (a.eyes) r.eyes = a.eyes.map((e: any) => ({ at: spot([e.x, e.y], 'An eye'), size: e.size })); if (a.mouth) r.mouth = a.mouth.size ? { at: spot([a.mouth.x, a.mouth.y], 'The mouth'), size: a.mouth.size } : null; if (a.face) r.face = a.face.width && a.face.height ? { at: spot([a.face.x, a.face.y], 'The face'), size: [a.face.width / 2, a.face.height / 2], nose: spot([a.face.nose_x, a.face.nose_y], 'The nose') } : null; if (a.tails) r.tails = a.tails.map((t: any) => ({ base: spot(t.from, 'A tail'), tip: spot(t.to, 'A tail'), loose: t.loose ?? 0.6 })); r.sure = 1;
      }); return json(says(puppetOf(findLayer(findScene(store.project, s.id), layer.id)).rig));
    },
  }),
  tool({
    name: 'copy_motion', title: 'Copy a movement from a video', description: 'Watch one person in a video of the film’s material, or look at one picture, and keep how they move as a movement that every puppet can do. The video is read on this device and is not sent anywhere. Best: one whole person from head to feet, filling much of the picture, camera still. It copies up to 30 seconds. Then give its name to direct_puppet as an act.',
    parameters: S.obj({ asset: S.str('Asset id or name of a video, or of a picture for a single pose'), name: S.str('Name of the movement'), from: S.num('Seconds into the video', 0), to: S.num('Seconds into the video', 0), loop: S.bool('Find a stretch that begins again smoothly, as for a walk or a dance') }, ['asset']),
    run: async (a, h) => {
      const m = material(h.store.project, a.asset); if (m.kind === 'audio') fail('That is a sound.'); if (a.to != null && a.to <= (a.from ?? 0)) fail('to must be after from.');
      const made = await motionFrom(h.rigging ?? fail('Videos cannot be read here.'), m, { name: a.name, from: a.from, to: a.to, loop: a.loop, signal: h.signal }).catch((e: Error) => { if (h.signal?.aborted) throw e; return fail(e.message); });
      h.store.update(`Copy ${made.name}`, (d) => { (d.motions ??= []).push(made as Draft<typeof made>); }); return json({ movement: made.id, name: made.name, seconds: Math.round((made.frames.length / made.fps) * 100) / 100, loops: made.loop, faces: made.facing });
    },
  }),
];

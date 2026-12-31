import { FACE_FPS, facesIn } from './face/where.ts';
import { picturesOf } from './space/painting.ts';
import { sample } from './anim.ts';
import { spans } from './film.ts';
import { upright } from './animal.ts';
import { seatHeight } from './character.ts';
import { canHold, holderOf, shortArms } from './hold.ts';
import { blockProblem, cueProblem } from './motion/block.ts';
import { isCued } from './motion/cues.ts';
import { PROPS } from './props.ts';
import { isShown, layerCorners, layerMatrix } from './render.ts';
import { ACTS } from './rig/move.ts';
import type { Layer, Project, Scene } from './types.ts';

/** Things that need something under them, or a hand. */
const STANDS = new Set(['book', 'gift', 'mug', 'table', 'chair', 'bed', 'rock', 'campfire', 'candy_cane', 'lantern', 'umbrella', 'fence', 'car', 'basket']);
/** Things that a viewer knows again. */
/** Small things that go along with somebody, and the words for them. */
const CARRIED: Record<string, RegExp> = { letter: /\bletter\b/i, lantern: /\blantern\b/i, basket: /\bbasket\b/i, gift: /\b(gift|present)\b/i, mug: /\b(mug|cup)\b/i, umbrella: /\bumbrella\b/i, candy_cane: /\bcandy cane\b/i };
const SAME = ['gift', 'lantern', 'lighthouse', 'open_boat', 'house', 'castle', 'car', 'umbrella', 'book', 'chair', 'table', 'bed', 'rocket', 'mug', 'calendar', 'letter', 'basket'];
export interface Issue { level: 'problem' | 'note'; scene?: string; text: string }

/** Where in the picture the point lies that a layer stands on. */
function layerMatrixPoint(project: Project, scene: Scene, layer: Layer, frame: number): [number, number] | null {
  const m = layerMatrix(project, scene, layer, frame); return [m[4], m[5]];
}
/** Faces that do nothing while words are spoken: a line said without any feeling, and a listener who stares through a long talk. */
export function stillFace(project: Project, scene: Scene, clip: Project['audio'][number]): string[] {
  const secs = clip.duration / project.fps, out: string[] = []; if (secs < 1.6 || !clip.text.trim()) return out;
  for (const f of facesIn(project, scene)) {
    if (f.plain || f.speaks !== clip.characterId || !isShown(f.layer, clip.start)) continue; const c = f.layer.content, rate = f.kind === 'figure' ? FACE_FPS : project.fps, from = ((clip.start - f.layer.start) / project.fps - 0.6) * rate, to = ((clip.start + clip.duration - f.layer.start) / project.fps) * rate, moves = [...(f.looks ?? []), ...(c.type === 'character' ? c.expressions.slice(1) : [])].some((k) => k.frame >= from && k.frame <= to);
    if (!moves) out.push(`${f.name} says "${clip.text.slice(0, 30)}" with a face that feels nothing. play_line acts it, and act_face does it by hand.`); if (f.kind !== 'figure') { const far = [...(f.looks ?? [])].reverse().find((k) => k.frame <= (from + to) / 2)?.look.turn ?? 0; if (Math.abs(far) > 75) out.push(`${f.name} speaks "${clip.text.slice(0, 30)}" turned so far away that the mouth can hardly be seen.`); }
  }
  if (clip.mouth.length && !clip.mouth.some((m) => m.s) && facesIn(project, scene).some((f) => !f.plain && f.speaks === clip.characterId)) out.push(`The mouth for "${clip.text.slice(0, 30)}" only opens and shuts. fit_speech gives it the sounds of the words.`);
  return out;
}
/** The camera looks over the edge of the set: past the sky, the wall, the sea or the ground, which go from side to side. */
export function pastTheSet(project: Project, scene: Scene): string | null {
  const step = Math.max(1, Math.round(project.fps / 4)); let first = -1, last = -1, worst = 0, where = '';
  scene.layers.forEach((l, i) => {
    const c = l.content; if (!l.visible || l.pinned) return;
    // Drawn scenery, or a painting that lies behind everything.
    if (c.type === 'image' ? i !== 0 || c.width * sample(l.transform.scaleX, l.start) < project.width - 4 : c.type !== 'prop' || PROPS[c.kind]?.group !== 'scenery' || PROPS[c.kind].size[0] < 1600 || c.width < project.width) return;
    for (let f = 0; f < scene.duration; f += step) {
      const q = isShown(l, f) ? layerCorners(project, scene, l, f) : null; if (!q) continue;
      // How far each side lies inside the picture. Only what stands behind everything has to reach up and down too.
      const gaps = { left: Math.max(q[0][0], q[3][0]), right: project.width - Math.min(q[1][0], q[2][0]), ...(i === 0 && { top: Math.max(q[0][1], q[1][1]), bottom: project.height - Math.min(q[2][1], q[3][1]) }) };
      for (const [side, gap] of Object.entries(gaps)) if (gap > 4) { first = first < 0 ? f : Math.min(first, f); last = Math.max(last, f); if (gap > worst) { worst = gap; where = `${side} edge of "${l.name}"`; } }
    }
  });
  return first < 0 ? null : `The camera looks past the ${where} between ${(first / project.fps).toFixed(1)}s and ${(last / project.fps).toFixed(1)}s, by up to ${Math.round(worst)} px. Keep its x and y nearer to the middle there.`;
}

/** What a careful assistant editor would point out before the film is exported. */
/** The moments at which a value has become another one. */
const changes = (v: { keys: { frame: number; value: number }[] }) => v.keys.flatMap((k, i) => (i && Math.abs(k.value - v.keys[i - 1].value) > 1e-3 ? [k.frame] : []));
export function checkFilm(project: Project): Issue[] {
  const out: Issue[] = [], fps = project.fps, at = (f: number) => `${(f / fps).toFixed(1)}s`;
  const all = spans(project), has = new Set(project.assets.map((a) => a.id));
  project.scenes.forEach((scene, index) => {
    const add = (level: Issue['level'], text: string) => out.push({ level, scene: `${index + 1}. ${scene.name}`, text });
    if (!scene.layers.length) add('problem', 'The scene is empty.');
    if (scene.duration < fps * 0.5) add('note', `The scene lasts only ${at(scene.duration)}.`);
    for (const layer of scene.layers) {
      const c = layer.content;
      if (layer.start >= scene.duration) add('problem', `"${layer.name}" starts after the scene ends.`);
      if ((c.type === 'image' || c.type === 'video' || c.type === 'puppet') && !has.has(c.assetId)) add('problem', `"${layer.name}" has no material.`);
      if (c.type === 'space') for (const f of c.fighters) if (f.model && !has.has(f.model)) add('problem', `The character that ${f.name} looks like is not in this film.`); if (c.type === 'space' && c.set && !has.has(c.set.model)) add('problem', 'The set that the action happens in is not in this film.'); if (c.type === 'space' && picturesOf(c.painting).some((id) => !has.has(id))) add('problem', `The painting that "${layer.name}" happens in is not in this film.`);
      if (c.type === 'image') for (const q of c.poses ?? []) if (!has.has(q.assetId)) { add('problem', `"${layer.name}" misses a drawing at ${at(layer.start + q.frame)}.`); break; }
      if (c.type === 'puppet' && c.set) { const set = project.sets?.find((q) => q.id === c.set); if (!set) add('problem', `The character set of "${layer.name}" is not in this film.`); else if ([...set.views, ...set.pieces].some((q) => !has.has(q.assetId))) add('problem', `The set of "${layer.name}" misses a drawing.`); }
      if (c.type === 'puppet') for (const a of c.acts) { if (!(ACTS as readonly string[]).includes(a.act) && !project.motions?.some((m) => m.id === a.act)) add('problem', `"${layer.name}" has lost the movement it had at ${at(layer.start + a.frame)}.`); if (layer.start + a.frame >= scene.duration) { add('note', `"${layer.name}" has a movement at ${at(layer.start + a.frame)}, after the scene ends.`); break; } }
      if (layer.held) { for (const k of layer.held.keys) if (k.by && !scene.layers.some((l) => l.id === k.by && canHold(l))) { add('problem', `Nobody holds "${layer.name}" at ${at(k.frame)}: the figure that did is gone.`); break; } const late = layer.held.keys.find((k) => k.frame >= scene.duration); if (late) add('note', `"${layer.name}" changes hands at ${at(late.frame)}, after the scene ends.`); for (const q of shortArms(project, scene, layer).slice(0, 3)) add('note', `At ${at(q.frame)} the hand of "${q.who}" is ${q.by} pixels short of "${layer.name}".`); }
      if (c.type === 'character' && !project.characters.some((x) => x.id === c.characterId)) add('problem', `"${layer.name}" has no character.`);
      if (c.type === 'drawing' && !c.cels.some((x) => x.strokes.length)) add('note', `Drawing layer "${layer.name}" is blank.`);
      if (c.type === 'character') {
        for (const cue of c.actions) if (cue.frame >= scene.duration) { add('note', `"${layer.name}" has an action at ${at(cue.frame)}, after the scene ends.`); break; }
      }
      const wrong = blockProblem(c); if (wrong) add('problem', `"${layer.name}": ${wrong}.`);
      if (c.type === 'formula') for (const tex of [c.tex, ...c.cues.map((q) => q.text)]) if (tex && !c.set[tex]) add('problem', `"${layer.name}" has a formula that is not typeset yet. Open it, or set it again.`);
      if (isCued(c)) {
        for (const q of c.cues) { const why = cueProblem(c, q); if (why) add('problem', `"${layer.name}" at ${at(layer.start + q.frame)}: ${why}.`); }
        const late = c.cues.find((q) => layer.start + q.frame >= (layer.end ?? scene.duration)); if (late) add('note', `"${layer.name}" has a cue at ${at(layer.start + late.frame)}, after it is gone.`);
      }
      if (c.type === 'drawing' || c.type === 'prop' || c.type === 'shape') continue;
      const end = Math.min(layer.end ?? scene.duration, scene.duration), from = layer.start;
      let seen = false, sampled = false;
      for (let f = from; f < end; f += Math.max(1, Math.floor((end - from) / 12))) {
        if (!isShown(layer, f)) continue;
        const q = layerCorners(project, scene, layer, f);
        if (!q) continue;
        sampled = true;
        const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
        if (Math.max(...xs) > 0 && Math.min(...xs) < project.width && Math.max(...ys) > 0 && Math.min(...ys) < project.height) { seen = true; break; }
      }
      if (sampled && !seen) add('problem', `"${layer.name}" is never inside the picture.`);
      // What falls may leave the picture.
      else if (!layer.rides && c.type !== 'character' && c.type !== 'image' && c.type !== 'video' && c.type !== 'screen') {
        // Words that run off the edge once the layer has arrived.
        const f = Math.min(end - 1, Math.round((from + end) / 2)), q = scene.camera.zoom.keys.length || sample(scene.camera.zoom, f) > 1.02 ? null : layerCorners(project, scene, layer, f), spill = q && Math.max(-Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[0])) - project.width, -Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[1])) - project.height);
        if (spill && spill > project.width * 0.03) add('note', `"${layer.name}" reaches about ${Math.round(spill)} px outside the picture.`);
      }
    }
    const past = pastTheSet(project, scene); if (past) add('note', past);
    for (const l of scene.layers) {
      const c = l.content; if (!l.visible) continue;
      // Things lie on something, hang on a wall or are held.
      if (c.type === 'prop' && STANDS.has(c.kind) && l.depth < 0.9) {
        const feet = Math.max(...scene.layers.flatMap((o) => (o.content.type === 'character' && o.visible && Math.abs(o.depth) < 0.3 ? [sample(o.transform.y, Math.max(o.start, scene.duration >> 1))] : []))), end = Math.min(l.end ?? scene.duration, scene.duration);
        for (let n = l.start; n < end && Number.isFinite(feet); n += Math.max(1, Math.round(fps / 2))) {
          if (!isShown(l, n) || sample(l.transform.opacity, n) < 0.3 || (l.held && holderOf(scene, l, n))) continue; const q = layerCorners(project, scene, l, n, true)!, xs = q.map((v) => v[0]), foot = Math.max(...q.map((v) => v[1])), mid = (Math.min(...xs) + Math.max(...xs)) / 2; if (foot > feet - 95) break;
          const lies = scene.layers.some((o) => { if (o === l || !o.visible || !['prop', 'shape', 'drawing', 'image'].includes(o.content.type) || (o.content.type === 'prop' && ((PROPS[o.content.kind]?.size[0] ?? 0) >= 1600 || ['lamp', 'street_lamp', 'floor_lamp', 'tree', 'pine', 'balloon', 'cloud'].includes(o.content.kind)))) return false; const b = layerCorners(project, scene, o, n, true); if (!b) return false; const bx = b.map((v) => v[0]), by = b.map((v) => v[1]); return mid > Math.min(...bx) && mid < Math.max(...bx) && Math.min(...by) < foot + 30 && Math.max(...by) > foot + 5; }); if (lies) break;
          add('note', `"${l.name}" hangs in the air at ${at(n)}. Let somebody hold it, put it on a table or on the floor (its foot at y ${Math.round(feet)}), or take it away.`); break;
        }
      }
      // The dark comes with the click of the lamp, not seconds before it.
      if ((c.type === 'shape' || c.type === 'drawing') && l.transform.opacity.keys.length > 1) {
        const lamp = scene.layers.find((o) => o.visible && o.content.type === 'prop' && o.content.light?.some((k) => !k.on && k.frame > fps)), off = lamp && lamp.start + (lamp.content as { light: { frame: number; on: boolean }[] }).light.find((k) => !k.on && k.frame > fps)!.frame, q = off && layerCorners(project, scene, l, off, true), o = l.transform.opacity;
        if (lamp && off && q && Math.min(...q.map((v) => v[0])) < 10 && Math.max(...q.map((v) => v[0])) > project.width - 10 && sample(o, off + 2) - sample(o, l.start) > 0.3 && sample(o, Math.max(l.start, off - Math.round(fps * 0.4))) - sample(o, l.start) > 0.2) add('note', `"${l.name}" makes the picture dark long before "${lamp.name}" goes out at ${at(off)}. Keep its opacity at ${sample(o, l.start).toFixed(1)} until ${at(off - 1)}, and at ${sample(o, off + 2).toFixed(1)} from ${at(off + 2)} on.`);
      }
      // What hangs from a hand does not go through the floor.
      if (l.held?.keys.length && c.type === 'prop') for (const k of l.held.keys) {
        const n = Math.min(scene.duration - 1, k.frame + Math.round(fps / 2)), by = scene.layers.find((o) => o.id === k.by), q = by && layerCorners(project, scene, l, n, true), feet = by && sample(by.transform.y, n); if (!q || !feet || by.content.type !== 'character') continue;
        const low = Math.max(...q.map((v) => v[1])) - feet, tall = Math.max(...q.map((v) => v[1])) - Math.min(...q.map((v) => v[1])); if (low > 25) { add('note', `"${l.name}" reaches ${Math.round(low)} px below the feet of "${by.name}" at ${at(n)}, into the floor. Make it about ${Math.round(Math.max(0.3, (tall - low - 15) / tall) * 100)}% of its size now, or hold it with way front.`); break; }
      }
      // Legs that walk while the place stands still.
      if (c.type === 'character') for (const [i, a] of c.actions.entries()) {
        if (a.action !== 'walk' && a.action !== 'run') continue; const from = Math.max(l.start, a.frame), to = Math.min(scene.duration, l.end ?? scene.duration, c.actions[i + 1] ? c.actions[i + 1].frame : Infinity), quick = (n: number) => Math.abs(sample(l.transform.x, n + 4) - sample(l.transform.x, n)) + Math.abs(sample(l.transform.y, n + 4) - sample(l.transform.y, n)) + scene.layers.reduce((v, o) => Math.max(v, o !== l && ['prop', 'image', 'video', 'drawing'].includes(o.content.type) && !o.held?.keys.length ? Math.abs(sample(o.transform.x, n + 4) - sample(o.transform.x, n)) : 0), 0);
        let still = 0, begun = from; for (let n = from; n + 4 < to; n += 4) { if (quick(n) >= 1.5) { still = 0; begun = n + 4; } else still += 4; if (still > fps * 1.2) break; }
        if (still > fps * 1.2) { add('note', `"${l.name}" walks on the spot from ${at(begun)} on. Let the way last as long as the steps: move_to_x further on, with move_seconds ${((to - from) / fps).toFixed(1)}, or let the figure stand.`); break; }
      }
      // A lamp has a glow and a beam of its own. A second one, drawn beside it, never turns with it.
      if ((c.type === 'drawing' || c.type === 'shape') && /\b(beam|beams|ray|rays|glow|light|lamplight)\b/i.test(l.name.replaceAll('_', ' '))) {
        const lamp = scene.layers.find((o) => o.visible && o.content.type === 'prop' && PROPS[o.content.kind]?.light && (o.content.kind === 'lighthouse' || layerCorners(project, scene, o, Math.min(l.start, scene.duration - 1), true)!.some((v) => Math.hypot(v[0] - sample(l.transform.x, l.start), v[1] - sample(l.transform.y, l.start)) < 260)));
        if (lamp) add('note', `"${l.name}" draws a second light beside "${lamp.name}", which shines by itself. Delete "${l.name}".`);
      }
      // The moment a light comes on is what everybody waits for.
      if (c.type === 'prop' && c.light) for (const k of c.light) if (k.on && k.frame > 0 && l.start + k.frame < scene.duration) {
        const f = Math.min(scene.duration - 1, l.start + k.frame + Math.round(fps / 2)), q = layerCorners(project, scene, l, f); if (!q) continue;
        const down = c.kind === 'campfire' ? 0.6 : c.kind === 'lantern' ? 0.5 : 0.13, x = (q[0][0] + q[1][0]) / 2 + ((q[3][0] + q[2][0]) - (q[0][0] + q[1][0])) / 2 * down, y = (q[0][1] + q[1][1]) / 2 + ((q[3][1] + q[2][1]) - (q[0][1] + q[1][1])) / 2 * down;
        if (x < 0 || y < 12 || x > project.width || y > project.height) { add('note', `"${l.name}" lights up at ${at(l.start + k.frame)} while its lamp is outside the picture. Frame it so that the light can be seen.`); break; }
      }
      if (c.type === 'prop' && c.light && l.transform.opacity.keys.length > 1 && l.transform.opacity.keys.at(-1)!.value < 0.5 && PROPS[c.kind]?.size[1] > 200) add('note', `"${l.name}" fades away with its light. Only the light goes out: set its opacity to 1 and leave the rest to light.`);
      // A building needs ground under it, not open water.
      if (c.type === 'prop' && ['lighthouse', 'house', 'castle', 'tree', 'pine'].includes(c.kind) && l.transform.opacity.value > 0.7 && scene.layers.some((o) => o.visible && o.content.type === 'prop' && o.content.kind === 'sea') && !scene.layers.some((o) => o.visible && ((o.content.type === 'prop' && ['ground', 'beach', 'hills', 'rock', 'snowfield', 'desert', 'forest', 'mountains'].includes(o.content.kind)) || o.content.type === 'image' || o.content.type === 'shape' || o.content.type === 'drawing'))) add('note', `"${l.name}" stands in open water. Add ground in front of its foot, with top a little above that foot.`);
      if (l.held?.keys.length && c.type === 'prop' && !['umbrella', 'kite', 'balloon'].includes(c.kind)) for (const k of l.held.keys) {
        const by = scene.layers.find((o) => o.id === k.by), tall = (o: typeof l) => { const q = layerCorners(project, scene, o, Math.min(k.frame, scene.duration - 1), true); return q ? Math.max(...q.map((v) => v[1])) - Math.min(...q.map((v) => v[1])) : 0; }; if (!by) continue;
        const size = tall(l), whole = tall(by); if (whole && size > whole * 0.8) { add('note', `"${l.name}" is too big for "${by.name}" to carry: ${Math.round(size)} px against ${Math.round(whole)}. Make it about ${Math.round((0.4 * whole / size) * 100)}% of its size now.`); break; }
      }
      if (c.type === 'character' && l.transform.rotation.keys.length) {
        let from = -1; for (let f = l.start; f < Math.min(l.end ?? scene.duration, scene.duration); f++) { const turn = Math.abs(((sample(l.transform.rotation, f) + 180) % 360 + 360) % 360 - 180); if (turn < 60) { from = -1; continue; } if (from < 0) from = f; if (f - from > fps * 0.3) { add('note', `"${l.name}" is turned over by ${Math.round(turn)} degrees at ${at(f)}. Unless a tumble is meant, keep rotation within 10 degrees: facing turns a figure round.`); break; } }
      }
      if (c.type === 'character') {
        // Ground that lies deeper than the feet slides away under them when the camera moves.
        const floor = scene.layers.findLast((o) => o.visible && o.content.type === 'prop' && ['ground', 'beach', 'snowfield', 'desert'].includes(o.content.kind)), moves = (['x', 'y', 'zoom'] as const).some((k) => { const v = scene.camera[k].keys.map((q) => q.value); return v.length > 1 && Math.max(...v) - Math.min(...v) > (k === 'zoom' ? 0.15 : 60); });
        if (floor && moves && Math.abs(l.depth) < 0.3 && Math.abs(floor.depth - l.depth) > 0.25) add('note', `"${l.name}" walks at depth ${l.depth} on "${floor.name}" at depth ${floor.depth}, so the camera’s move lifts the feet off it. Give "${floor.name}" depth ${l.depth}.`);
        const stay = Math.min(scene.duration - 1, Math.max(l.start, 0) + fps * 3), feet = layerMatrixPoint(project, scene, l, stay); if (feet && feet[0] > 0 && feet[0] < project.width && sample(scene.camera.zoom, stay) < 1.6 && isShown(l, stay) && feet[1] > project.height + 6 && c.actions.some((q) => q.action === 'sit' || q.action === 'kneel') ) add('note', `The feet of "${l.name}" are ${Math.round(feet[1] - project.height)} px below the picture at ${at(stay)}. Move the figure and its seat up, or let the camera stay further away.`);
      }
      const who = c.type === 'character' ? project.characters.find((x) => x.id === c.characterId) : null; if (c.type !== 'character' || !who || !upright(who.look)) continue;
      const f = (n: number) => Math.min(scene.duration - 1, Math.max(l.start, n)), near = (n: number, kinds: (o: typeof l) => boolean, wide: number) => scene.layers.some((o) => { if (o === l || !o.visible || !kinds(o)) return false; const q = layerCorners(project, scene, o, n, true), x = sample(l.transform.x, n), y = sample(l.transform.y, n); return !!q && x > Math.min(...q.map((v) => v[0])) - wide && x < Math.max(...q.map((v) => v[0])) + wide && y > Math.min(...q.map((v) => v[1])) && y < Math.max(...q.map((v) => v[1])) + 60; });
      if (near(f(0), (o) => o.content.type === 'prop' && o.content.kind === 'boat', -20)) add('note', `"${l.name}" stands on a sailing boat that is too small for people. Take open_boat, and put the figure behind it.`);
      const begin = f(0), here = { x: sample(l.transform.x, begin), y: sample(l.transform.y, begin) }, things = (kind: string) => scene.layers.flatMap((o, i) => { if (!o.visible || o.content.type !== 'prop' || o.content.kind !== kind) return []; const q = layerCorners(project, scene, o, begin, true)!, xs = q.map((v) => v[0]), ys = q.map((v) => v[1]); return [{ o, i, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), foot: Math.max(...ys) }]; });
      const boat = things('open_boat').find((b) => here.x > b.left && here.x < b.right && here.y > b.top - 20 && here.y < b.foot + 40); const deck = boat && Math.round(boat.top + (boat.foot - boat.top) * 0.69);
      const now = c.actions.findLast((a) => a.frame <= begin)?.action ?? 'idle', stool = ['sit', 'kneel', 'lie'].includes(now) ? undefined : things('chair').find((b) => here.x > b.left + 5 && here.x < b.right - 5 && here.y < b.foot - 14 && here.y > b.top + (b.foot - b.top) * 0.4);
      if (stool) add('note', `"${l.name}" stands inside "${stool.o.name}", with the feet above the floor. Let it sit there (action sit at 0), or stand beside it: x ${Math.round(stool.right + 60)}, y ${Math.round(stool.foot)}.`);
      if (boat && scene.layers.indexOf(l) > boat.i) add('note', `"${l.name}" stands in front of "${boat.o.name}" and not in it. Set behind to "${boat.o.name}" and y to about ${deck}.`);
      else if (boat) for (let n = begin; n < Math.min(l.end ?? scene.duration, scene.duration); n += Math.round(fps / 4)) {
        const y = sample(l.transform.y, n), q = layerCorners(project, scene, boat.o, n, true)!, middle = q.reduce((a, v) => a + v[1], 0) / 4; if (y >= middle + 5) continue;
        add('note', `The feet of "${l.name}" show above the side of "${boat.o.name}" at ${at(n)}. Keep them lower: y about ${deck}, and move both up and down together.`); break;
      }
      const seat = c.actions.find((a) => a.action === 'sit' && a.frame < scene.duration), chair = seat && things('chair').find((b) => here.x > b.left - 40 && here.x < b.right + 40), right = chair && Math.round(chair.top + (chair.foot - chair.top) * 0.52 + seatHeight(who.look) * Math.abs(sample(l.transform.scaleY, begin))); if (chair && right && Math.abs(here.y - right) > 18) add('note', `"${l.name}" does not sit on "${chair.o.name}": set y to ${right} and x to ${Math.round((chair.left + chair.right) / 2)}.`);
      // Whoever gets up from a chair comes down to the floor, or hangs in the air.
      const up = chair && right && chair.foot - right > 18 ? c.actions.find((a) => a.frame > seat!.frame && a.action !== 'sit' && a.frame < scene.duration - fps / 2) : undefined, landed = up && Math.min(scene.duration - 1, up.frame + Math.round(fps * 0.8));
      if (chair && up && landed && chair.foot - sample(l.transform.y, landed) > 18) add('note', `"${l.name}" gets up at ${at(up.frame)} but stays as high as the seat, above the floor. Give that cue move_to_y ${Math.round(chair.foot)}, with move_seconds 0.3.`);
      if (seat && !near(f(seat.frame), (o) => !(o.content.type === 'prop' && (PROPS[o.content.kind]?.size[0] ?? 0) >= 1600) && o.content.type !== 'character' && !o.held?.keys.length && !('width' in o.content && o.content.width > project.width * 0.6), 40) && !scene.layers.some((o) => o.content.type === 'video')) add('note', `"${l.name}" sits on nothing from ${at(seat.frame)} on. Put a chair, a rock or a bed there, or use kneel.${scene.layers.some((o) => o.content.type === 'image') ? ' A seat that is painted there already is fine.' : ''}`);
      const stone = seat && !chair ? things('rock').find((b) => here.x > b.left - 50 && here.x < b.right + 50) : undefined, low = stone && Math.round(stone.top + (stone.foot - stone.top) * 0.2 + seatHeight(who.look) * Math.abs(sample(l.transform.scaleY, begin))); if (stone && low && (Math.abs(here.y - low) > 25 || here.x < stone.left || here.x > stone.right)) add('note', `"${l.name}" does not sit on "${stone.o.name}": set y to ${low} and x to ${Math.round((stone.left + stone.right) / 2)}.`);
    }
    // Somebody comes in, but the picture stays empty for long before that.
    const cast = scene.layers.filter((l) => l.visible && l.content.type === 'character'); if (cast.length && cast.length === scene.layers.filter((l) => ['character', 'puppet', 'video', 'text'].includes(l.content.type)).length) {
      let first = 0; const seen = (f: number) => cast.some((l) => { const q = isShown(l, f) && layerCorners(project, scene, l, f); if (!q) return false; const xs = q.map((v) => v[0]); return Math.min(...xs) < project.width - 30 && Math.max(...xs) > 30; }); while (first < scene.duration && !seen(first)) first += Math.max(1, Math.round(fps / 4));
      if (first > fps * 2.5 && first < scene.duration) add('note', `Nobody is in the picture until ${at(first)}. Let them start nearer to its edge, or make the scene shorter.`);
    }
    // A scene that goes on long after its last event.
    const rest = scene.layers.some((l) => l.visible && l.content.type === 'character') && !scene.layers.some((l) => l.visible && !['character', 'prop', 'image', 'shape', 'text'].includes(l.content.type)) ? Math.max(0, ...scene.layers.flatMap((l) => [l.start, l.end ?? 0, ...Object.values(l.transform).flatMap((v) => changes(v)), ...(l.held?.keys.map((k) => k.frame) ?? []), ...(l.content.type === 'prop' ? l.content.light?.map((k) => l.start + k.frame) ?? [] : []), ...(l.content.type === 'character' ? l.content.actions.map((a) => a.frame) : [])]), ...(['x', 'y', 'zoom'] as const).flatMap((k) => changes(scene.camera[k])), ...project.audio.filter((a) => a.sceneId === scene.id && a.track !== 'music' && !a.loop).map((a) => a.start + a.duration)) : scene.duration;
    if (rest > 0 && scene.duration - rest > fps * 6) add('note', `Nothing happens from ${at(rest)} to the end of the scene at ${at(scene.duration)}. Make the scene ${Math.ceil(rest / fps + 2)} seconds long, or give somebody something to do.`);
    // People whose heads cover each other for a while. For an embrace that is meant, so it is only a note.
    const people = scene.layers.flatMap((l) => { const who = l.content.type === 'character' ? project.characters.find((x) => x.id === (l.content as { characterId: string }).characterId) : null; return who && upright(who.look) ? [l] : []; });
    people.forEach((a, i) => { for (const b of people.slice(i + 1)) {
      const step = Math.max(1, Math.round(fps / 4)); let from = -1, long = 0, first = -1, least = 0;
      for (let f = 0; f < scene.duration; f += step) {
        const v = (l: typeof a, k: 'x' | 'y' | 'scaleY') => sample(l.transform[k], f), size = (Math.abs(v(a, 'scaleY')) + Math.abs(v(b, 'scaleY'))) / 2, broad = [a, b].some((l) => project.characters.find((x) => x.id === (l.content as { characterId?: string }).characterId)?.drawn) ? 150 : 115, near = isShown(a, f) && isShown(b, f) && Math.abs(v(a, 'x') - v(b, 'x')) < broad * size && Math.abs(v(a, 'y') - v(b, 'y')) < 90 * size;
        if (!near) { from = -1; continue; } if (from < 0) from = f; if (f - from > long) { long = f - from; first = from; least = Math.ceil((broad * 1.4 * size) / 10) * 10; }
      }
      if (long >= fps * 1.5) add('note', `"${a.name}" and "${b.name}" stand in front of each other from ${at(first)} on, so their faces overlap. Keep about ${least} px between their x.`);
    } });
    for (const prop of ['x', 'y', 'zoom'] as const) if (scene.camera[prop].keys.some((k) => k.frame > scene.duration)) { add('note', 'The camera has keys after the scene ends.'); break; }
  });
  const lines = project.audio.filter((c) => c.track === 'dialogue');
  // Whoever speaks is seen, or at least about to be.
  for (const c of lines) { const index = project.scenes.findIndex((s) => s.id === c.sceneId), scene = project.scenes[index], l = c.characterId && scene?.layers.find((o) => o.visible && o.content.type === 'character' && o.content.characterId === c.characterId); if (!l) continue; const n = Math.min(scene.duration - 1, c.start + Math.round(c.duration * 0.3)), q = layerCorners(project, scene, l, n), x = q ? (q[0][0] + q[1][0]) / 2 : 0; if (!isShown(l, n) || x < 0 || x > project.width) out.push({ level: 'note', scene: `${index + 1}. ${scene.name}`, text: `"${l.name}" speaks at ${at(c.start)} from outside the picture. Let the figure be there by then, or let the camera show it.` }); }
  // The same thing looks the same in every scene.
  const looks = new Map<string, { scene: number; name: string; colors: string[] }>();
  project.scenes.forEach((scene, index) => { for (const kind of SAME) {
    const all = scene.layers.filter((l) => l.visible && l.content.type === 'prop' && l.content.kind === kind); if (!all.length) continue; const c = all[0].content as { colors: string[] }, colors = PROPS[kind].colors.map((v, i) => c.colors[i] || v), was = looks.get(kind);
    const rgb = (v: string) => /^#[0-9a-f]{6}/i.test(v) ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : null, other = was && colors.slice(0, 2).some((v, i) => { const a = rgb(v), b = rgb(was.colors[i]); return a && b && Math.max(...a.map((x, j) => Math.abs(x - b[j]))) > 90; });
    if (was && other) out.push({ level: 'note', scene: `${index + 1}. ${scene.name}`, text: `"${all[0].name}" has other colours than "${was.name}" in scene ${was.scene}. If it is the same thing, set its colors to ${JSON.stringify(was.colors)}.` }); else looks.set(kind, { scene: index + 1, name: all[0].name, colors });
  } });
  // What a note speaks of and other scenes show is easily forgotten, and so is the night.
  const has2 = (scene: Scene, kind: string, word: RegExp) => scene.layers.some((l) => l.visible && ((l.content.type === 'prop' && l.content.kind === kind) || word.test(l.name))), dark = (scene: Scene) => scene.layers.find((l) => l.visible && l.content.type === 'shape' && l.blend === 'multiply' && l.content.width > project.width * 0.9 && !l.transform.opacity.keys.length && l.transform.opacity.value > 0.5), painted = (scene: Scene) => scene.layers.flatMap((l) => (l.content.type === 'image' && l.content.width * sample(l.transform.scaleX, 0) >= project.width - 4 ? [l.content.assetId] : []))[0];
  project.scenes.forEach((scene, index) => {
    const add = (text: string) => out.push({ level: 'note', scene: `${index + 1}. ${scene.name}`, text });
    for (const [kind, word] of Object.entries(CARRIED)) { if (!word.test(scene.note) || has2(scene, kind, word)) continue; const other = project.scenes.findIndex((s) => has2(s, kind, word)); if (other >= 0) add(`The note speaks of a ${PROPS[kind].label.toLowerCase()}, and there is none in this scene. Add the one of scene ${other + 1} (add_prop ${kind}, same colors and scale), and let whoever has it hold it with hold_object.`); }
    const before = project.scenes[index - 1], place = painted(scene); if (before && place && place === painted(before) && dark(before) && !scene.layers.some((l) => l.visible && l.content.type === 'shape' && l.blend === 'multiply') && !/\b(day|morning|bright|light|sun)/i.test(scene.note)) add(`It is night in this place in scene ${index}, and day again here. Put the same dark shape over the painting, or take the set over with copy_set.`);
  });
  for (const clip of project.audio) {
    const index = project.scenes.findIndex((s) => s.id === clip.sceneId), scene = index >= 0 ? `${index + 1}. ${project.scenes[index].name}` : undefined;
    if (clip.sceneId && index < 0) out.push({ level: 'problem', text: `Sound "${clip.name}" belongs to a scene that is gone.` });
    if (clip.source.type === 'asset' && !has.has(clip.source.assetId)) out.push({ level: 'problem', scene, text: `Sound "${clip.name}" has no recording.` });
    if (index >= 0 && clip.track === 'dialogue' && clip.start + clip.duration > project.scenes[index].duration) out.push({ level: 'problem', scene, text: `The line "${clip.text.slice(0, 40)}" runs ${at(clip.start + clip.duration - project.scenes[index].duration)} past the end of the scene.` });
    if (index >= 0 && clip.track === 'dialogue') out.push(...stillFace(project, project.scenes[index], clip).map((text): Issue => ({ level: 'note', scene, text })));
    if (clip.track === 'dialogue') for (const other of lines) if (other !== clip && other.id > clip.id && other.sceneId === clip.sceneId && clip.start < other.start + other.duration && other.start < clip.start + clip.duration) out.push({ level: 'note', scene, text: `Two lines overlap: "${clip.text.slice(0, 30)}" and "${other.text.slice(0, 30)}".` });
  }
  const silent = lines.filter((c) => c.source.type === 'silent').length;
  if (silent) out.push({ level: 'note', text: `${silent} ${silent === 1 ? 'line has' : 'lines have'} no voice yet: record ${silent === 1 ? 'it' : 'them'}, or generate ${silent === 1 ? 'it' : 'them'} with mm-gateway.${project.captions ? '' : ' Captions are off, so nobody can follow what is said.'}` });
  if (!project.audio.length) out.push({ level: 'note', text: 'The film has no sound.' });
  if (all.length && all[all.length - 1].end / fps > 900) out.push({ level: 'note', text: 'The film is over 15 minutes long. Exporting it in one go needs a lot of memory.' });
  return out;
}

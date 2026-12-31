import type { Draft } from 'immer';
import { removeKey, sample, setKey, setValue } from '../engine/anim.ts';
import { newClip, newDrawing, newLayer, newScene, uid } from '../engine/defaults.ts';
import { mouthFromText, speechSeconds } from '../engine/lipsync.ts';
import { cleared, laid, shows, taken, without, type Strip } from '../engine/cels.ts';
import { erased, strokeAt, within } from '../engine/lines.ts';
import { pour, poured, under } from '../engine/pour.ts';
import { celAt, sourceOf, strokesOf, widthOf } from '../engine/strokes.ts';
import type { AudioClip, CameraProp, Cel, Layer, Scene, Stroke, TransformProp } from '../engine/types.ts';
import { fitted } from '../engine/trace.ts';
import { removeScene } from '../tools/film-tools.ts';
import { grouped, hang, leave } from '../engine/belong.ts';

import { allTools, runTool } from '../tools/registry.ts';
import { studio } from './common.tsx';

/** The editor's own changes to the film. Agents and MCP use the tools; both end in the same store. */
export const editScene = (label: string, fn: (s: Draft<Scene>) => void, merge?: string, id = studio.scene.id) => studio.store.update(label, (d) => { const s = d.scenes.find((x) => x.id === id); if (s) fn(s); }, merge && `${merge}:${id}`);
export const editLayer = (id: string, label: string, fn: (l: Draft<Layer>) => void, merge?: string) => editScene(label, (s) => { const l = s.layers.find((x) => x.id === id); if (l) fn(l); }, merge && `${merge}:${id}`);
export const editClip = (id: string, label: string, fn: (c: Draft<AudioClip>) => void, merge?: string) => studio.store.update(label, (d) => { const c = d.audio.find((x) => x.id === id); if (c) fn(c); }, merge && `${merge}:${id}`);

export const setProp = (layer: Layer, prop: TransformProp, value: number) => editLayer(layer.id, `Change ${prop}`, (l) => setValue(l.transform[prop], studio.ui.frame, value, studio.ui.autoKey), `prop-${prop}`);
export const toggleKey = (layer: Layer, props: TransformProp[], has: boolean) => editLayer(layer.id, has ? 'Remove key' : 'Set key', (l) => { for (const p of props) { const a = l.transform[p], f = studio.ui.frame, v = sample(a, f); if (has) removeKey(a, f, v); else setKey(a, f, v); } });
export const setCamera = (prop: CameraProp, value: number) => editScene('Move camera', (s) => setValue(s.camera[prop], studio.ui.frame, value, studio.ui.autoKey), `cam-${prop}`);
export const toggleCameraKey = (prop: CameraProp, has: boolean) => editScene(has ? 'Remove camera key' : 'Set camera key', (s) => { const a = s.camera[prop], f = studio.ui.frame, v = sample(a, f); if (has) removeKey(a, f, v); else setKey(a, f, v); });

/** Run a shared tool from a button, on the scene in view. */
export async function tool(name: string, args: Record<string, unknown>) {
  const r = await runTool(allTools, name, args, studio);
  if (r.isError) { studio.note(r.text, 'error'); return null; }
  try { return JSON.parse(r.text); } catch { return r.text; }
}
export async function add(name: string, args: Record<string, unknown>) { const r = await tool(name, { scene: studio.scene.id, ...args }); if (r?.id) studio.select(r.id); return r; }

export function addScene() {
  const s = newScene(studio.project, { name: `Scene ${studio.project.scenes.length + 1}`, background: studio.scene.background }), at = studio.sceneIndex + 1;
  studio.store.update('Add scene', (d) => { d.scenes.splice(at, 0, s as Draft<Scene>); }); studio.goScene(s.id);
}
export function duplicateScene(id: string) { void tool('duplicate_scene', { scene: id }).then((r) => r?.id && studio.goScene(r.id)); }
export function deleteScene(id: string) {
  if (studio.project.scenes.length === 1) { studio.note('A film needs at least one scene.'); return; }
  studio.store.update('Delete scene', (d) => removeScene(d, id)); studio.note('Scene deleted.', 'info', { label: 'Undo', run: () => studio.store.undo() });
}
export function moveScene(id: string, to: number) { studio.store.update('Move scene', (d) => { const i = d.scenes.findIndex((s) => s.id === id); if (i >= 0) d.scenes.splice(Math.max(0, Math.min(to, d.scenes.length - 1)), 0, d.scenes.splice(i, 1)[0]); }); }
export function deleteSelected() {
  const { layerId, clipId } = studio.ui; if (deletePicked()) return;
  if (studio.ui.sel && studio.ui.sel.layer === layerId) { const { from, to } = studio.ui.sel; editCels('Clear frames', (c, v) => cleared(c, from, to, v.end)); return; }
  if (layerId) { const l = studio.layer!; if (l.locked) { studio.note(`"${l.name}" is locked.`); return; } editScene(`Delete ${l.name}`, (s) => { leave(studio.project, studio.scene, s, layerId, studio.ui.frame); }); }
  else if (clipId) studio.store.update('Delete sound', (d) => { d.audio = d.audio.filter((c) => c.id !== clipId); });
}
export function duplicateLayer() {
  const l = studio.layer; if (!l) return;
  const copy: Layer = { ...structuredClone(l), id: uid('lay'), name: `${l.name} copy` }; delete copy.held;
  if (!copy.transform.x.keys.length) copy.transform.x.value += 30;
  editScene(`Copy ${l.name}`, (s) => { s.layers.splice(s.layers.findIndex((x) => x.id === l.id) + 1, 0, copy as Draft<Layer>); }); studio.select(copy.id);
}
/** Hangs a layer on another one, or on nothing, without moving it. */
export function goWith(id: string, to: string | null) { let why: string | null = null; const { project, scene } = studio; editScene('Go along', (s) => { why = hang(project, scene, s, id, to, studio.ui.frame); }); if (why) studio.note(why, 'error'); }
/** Puts the layers in hand into a group of their own. */
export function group() { const { layerId, more } = studio.ui, ids = [layerId, ...more].filter((x): x is string => !!x); if (!ids.length) return; let id: string | null = null; const { project, scene } = studio, n = scene.layers.filter((l) => l.content.type === 'group').length + 1; editScene('Group', (s) => { id = grouped(project, scene, s, ids, `Group ${n}`, studio.ui.frame); }); if (id) studio.select(id); }
export function reorder(id: string, by: number) { editScene('Reorder layers', (s) => { const i = s.layers.findIndex((l) => l.id === id), to = Math.max(0, Math.min(s.layers.length - 1, i + by)); s.layers.splice(to, 0, s.layers.splice(i, 1)[0]); }); }

/** The drawing layer in hand, or a new one. */
export function drawingLayer(): Layer {
  const now = studio.layer;
  if (now?.content.type === 'drawing' && !now.locked) return now;
  const p = studio.project, layer = newLayer(`Drawing ${studio.scene.layers.filter((l) => l.content.type === 'drawing').length + 1}`, newDrawing(), p.width / 2, p.height / 2);
  editScene('Add drawing layer', (s) => { s.layers.push(layer as Draft<Layer>); }); studio.select(layer.id);
  return layer;
}
/** The drawing in view: its layer, the cel that is up, the cel whose strokes it shows, and where on the layer the playhead stands. */
export function inView(layer: Layer | null = studio.layer) {
  const c = layer?.content; if (!layer || c?.type !== 'drawing') return null; const own = Math.max(0, studio.ui.frame - layer.start), cel = celAt(c.cels, own), source = cel && sourceOf(c.cels, cel);
  return { layer, cels: c.cels, own, cel, source, strokes: source?.strokes ?? [], end: (layer.end ?? studio.scene.duration) - layer.start };
}
export function editCels(label: string, fn: (cels: Cel[], v: NonNullable<ReturnType<typeof inView>>) => Cel[], merge?: string) {
  const v = inView(); if (!v || v.layer.locked) { if (v) studio.note(`"${v.layer.name}" is locked.`); return; } const next = fn(v.cels, v); if (next === v.cels) return;
  editLayer(v.layer.id, label, (l) => { if (l.content.type === 'drawing') l.content.cels = next as Draft<Cel[]>; }, merge);
}
/** Changes the strokes of the drawing in view. When its lines change, what was poured between them is poured again. */
export function editStrokes(label: string, fn: (strokes: Stroke[]) => Stroke[], merge?: string, pour = true) {
  editCels(label, (cels, v) => { if (!v.source) return cels; const next = fn(v.source.strokes); return next === v.source.strokes ? cels : cels.map((c) => (c.id === v.source!.id ? { ...c, strokes: pour ? poured(next) : next, ...(c.role === 'between' && { role: 'breakdown' as const }) } : c)); }, merge);
}
/** The strokes in hand, as long as their drawing is the one in view. */
export function picked(): number[] { const v = inView(), p = studio.ui.picked; return v?.source && p?.cel === v.source.id ? p.list.filter((i) => i < v.strokes.length) : []; }
export const pick = (list: number[]) => { const v = inView(); studio.set({ picked: v?.source && list.length ? { cel: v.source.id, list: [...new Set(list)].sort((a, b) => a - b) } : null }); };
export function addStroke(layerId: string, stroke: Stroke) {
  const erase = stroke.tool === 'eraser', half = widthOf(stroke) / 2; studio.set({ picked: null });
  const put = (all: Stroke[]): Stroke[] => {
    if (!erase || !studio.ui.cuts) return stroke.tool === 'fill' ? under(all, stroke) : [...all, stroke];
    // Lines are cut, so that they stay clean lines. Paint is rubbed out under them.
    const r = erased(all, stroke.points, half); return r.paint ? under(r.strokes, stroke) : r.strokes;
  };
  editLayer(layerId, erase ? 'Erase' : 'Draw', (l) => {
    if (l.content.type !== 'drawing') return; const was = studio.scene.layers.find((x) => x.id === layerId)?.content, cels = was?.type === 'drawing' ? was.cels : [], frame = Math.max(0, studio.ui.frame - l.start), up = celAt(cels, frame), cel = up && sourceOf(cels, up);
    if (cel) { const to = l.content.cels.find((c) => c.id === cel.id)!, next = put(cel.strokes); to.strokes = (stroke.tool === 'fill' ? next : poured(next)) as Draft<Stroke[]>; if (to.role === 'between') to.role = 'breakdown'; }
    else if (!erase) { l.content.cels.push({ id: uid('cel'), frame, strokes: [stroke] } as Draft<Cel>); l.content.cels.sort((a, b) => a.frame - b.frame); }
  });
}
/** Start another drawing at the current frame: empty, or a copy of the one on show. */
export function newCel(copy: boolean) {
  const layer = drawingLayer(); studio.set({ picked: null });
  editLayer(layer.id, copy ? 'Copy drawing' : 'New drawing', (l) => {
    if (l.content.type !== 'drawing') return; const was = studio.scene.layers.find((x) => x.id === layer.id)?.content, cels = was?.type === 'drawing' ? was.cels : [];
    const frame = Math.max(0, studio.ui.frame - l.start), now = celAt(cels, frame), at = l.content.cels.find((c) => c.frame === frame);
    // Where a drawing is shown again, a new one takes its place there and nowhere else.
    if (at) { if (at.like) { const strokes = strokesOf(cels, now); delete at.like; at.strokes = (copy ? strokes : []) as Draft<Stroke[]>; } else if (!copy) l.content.cels = without(cels, [at.id]).concat({ id: uid('cel'), frame, strokes: [] }).sort((a, b) => a.frame - b.frame) as Draft<Cel[]>; return; }
    l.content.cels.push({ id: uid('cel'), frame, strokes: copy ? strokesOf(cels, now) : [] } as Draft<Cel>); l.content.cels.sort((a, b) => a.frame - b.frame);
  });
}
/** To the drawing before or after the one in view. */
export function step(way: 1 | -1) {
  const v = inView(); if (!v) { studio.seek(studio.ui.frame + way); return; } const at = way > 0 ? v.cels.find((c) => c.frame > v.own) : [...v.cels].reverse().find((c) => c.frame < v.own); if (at) studio.seek(at.frame + v.layer.start);
}
/** Pours the colour in hand into the area at a point of the drawing. */
export function pourAt(x: number, y: number) {
  const v = inView(); if (!v?.source) { studio.note('Paint needs lines around it. Draw some first.'); return; } const { color, gap, grain } = studio.ui, lines = v.source.strokes, r = pour(lines, x, y, gap);
  if (r === 'line') { const hit = strokeAt(lines, x, y, 2); if (hit) editStrokes('Colour a line', (s) => s.map((q, i) => (i === hit.index ? { ...q, color } : q)), undefined, false); return; }
  if (r === 'open') { const at = strokeAt(lines, x, y, 0); if (at && lines[at.index].tool === 'fill') { editStrokes('Paint', (s) => s.map((q, i) => (i === at.index ? { ...q, color } : q)), undefined, false); return; } studio.note(`Nothing holds the paint here. Close the lines, or let it close gaps wider than ${gap}.`); return; }
  // Paint that was poured here before gives way.
  const old = lines.findIndex((s) => s.seed && within(s, x, y)); const paint: Stroke = { tool: 'fill', color, size: 1, points: r.points, seed: [Math.round(x * 10) / 10, Math.round(y * 10) / 10], gap, ...(r.cuts.length && { cuts: r.cuts }), ...(grain && { grain }) };
  editStrokes('Paint', (s) => under(old >= 0 && pour(lines, ...lines[old].seed!, lines[old].gap ?? gap) !== 'open' && same(lines[old], r.points) ? s.filter((_, i) => i !== old) : s, paint), undefined, false);
}
const same = (s: Stroke, points: number[]) => { const box = (p: number[]) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.min(b, p[i + 1]); c = Math.max(c, p[i]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; }, x = box(s.points), y = box(points); return x.every((v, i) => Math.abs(v - y[i]) < 4); };

/** What was copied last: lines of a drawing, a stretch of the sheet, or keys. */
export let clipboard: { kind: 'lines'; strokes: Stroke[] } | { kind: 'strip'; strip: Strip } | null = null;
export function copy(cutIt = false) {
  const { sel } = studio.ui, list = picked(), v = inView();
  if (studio.ui.tool === 'line' && list.length && v) { clipboard = { kind: 'lines', strokes: list.map((i) => v.strokes[i]) }; if (cutIt) deletePicked(); studio.note(`${list.length} ${list.length === 1 ? 'line' : 'lines'} ${cutIt ? 'cut' : 'copied'}.`); return true; }
  if (!v) return false; const from = sel && sel.layer === v.layer.id ? sel.from : v.cel ? v.cel.frame : v.own, to = sel && sel.layer === v.layer.id ? sel.to : shows(v.cels, v.end).find((s) => s.cel.id === v.cel?.id)?.to ?? from + 1; clipboard = { kind: 'strip', strip: taken(v.cels, from, to, v.end) };
  if (cutIt) editCels('Cut drawings', (c) => cleared(c, from, to, v.end)); studio.note(`${clipboard.strip.cels.length} ${clipboard.strip.cels.length === 1 ? 'drawing' : 'drawings'} ${cutIt ? 'cut' : 'copied'}.`); return true;
}
export function paste(insert = false) {
  if (!clipboard) return false;
  if (clipboard.kind === 'lines') { const { strokes } = clipboard; drawingLayer(); const v = inView(); if (!v?.source) { newCel(false); } const n = inView()?.strokes.length ?? 0; editStrokes('Paste lines', (s) => [...s, ...strokes]); studio.set({ tool: 'line' }); pick(strokes.map((_, i) => n + i)); return true; }
  const { strip } = clipboard; drawingLayer(); editCels('Paste drawings', (c, v) => laid(c, studio.ui.sel && studio.ui.sel.layer === v.layer.id ? studio.ui.sel.from : v.own, strip, v.end, { insert })); return true;
}
export function deletePicked() { const list = new Set(picked()); if (!list.size) return false; editStrokes('Delete lines', (s) => s.filter((_, i) => !list.has(i))); studio.set({ picked: null }); return true; }
export function addLine(characterId: string | null, text = 'Hello!') {
  const p = studio.project, seconds = speechSeconds(text), who = p.characters.find((c) => c.id === characterId);
  const clip = newClip({ name: `${who?.name ?? 'Narrator'}: ${text.slice(0, 30)}`, track: 'dialogue', sceneId: studio.scene.id, start: studio.ui.frame, duration: Math.round(seconds * p.fps), source: { type: 'silent' }, text, characterId, mouth: mouthFromText(text, seconds, undefined, p.language) });
  studio.store.update('Add a line', (d) => { d.audio.push(clip); }); studio.set({ clipId: clip.id, layerId: null, camera: false, right: 'inspect' });
}
export function setLineText(clip: AudioClip, text: string) {
  editClip(clip.id, 'Change line', (c) => {
    c.text = text; c.name = `${studio.project.characters.find((x) => x.id === c.characterId)?.name ?? 'Narrator'}: ${text.slice(0, 30)}`;
    if (c.source.type === 'silent') { const s = speechSeconds(text); c.duration = Math.max(1, Math.round(s * studio.project.fps)); c.mouth = mouthFromText(text, s, undefined, studio.project.language); }
  }, 'line');
}

/** Scans of drawings on paper, one after the other, become drawings of the layer in hand, or of a new one. */
export async function scans(files: File[], clean: number) {
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), p = studio.project, made: Cel[] = [], every = 2, scene = studio.scene.id, into = studio.layer?.content.type === 'drawing' && !studio.layer.locked ? studio.layer.id : null, at = studio.ui.frame;
  for (const [i, f] of list.entries()) { studio.note(`Reading ${i + 1} of ${list.length}…`); let img: ImageBitmap; try { img = await createImageBitmap(f); } catch { studio.note(`"${f.name}" is not a picture that can be read here.`, 'error'); continue; } const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); img.close(); const strokes = fitted(x.getImageData(0, 0, c.width, c.height), (p.height * c.width) / c.height, { clean }); if (strokes.length) made.push({ id: uid('cel'), frame: made.length * every, strokes, name: f.name.replace(/\.[^.]+$/, '').slice(0, 24) }); await new Promise((r) => setTimeout(r)); }
  if (!made.length) { studio.note('No lines were found in these pictures.', 'error'); return; } let id = into; editScene('Bring in scans', (s) => { let l = s.layers.find((q) => q.id === into); if (!l) { const n = newLayer('Scans', { type: 'drawing', cels: [] }, p.width / 2, p.height / 2); s.layers.push(n as Draft<Layer>); l = s.layers.at(-1)!; id = l.id; } if (l.content.type !== 'drawing') return; const from = Math.max(0, at - l.start), end = from + made.length * every; l.content.cels = [...l.content.cels.filter((c) => c.frame < from || c.frame >= end), ...made.map((c) => ({ ...c, frame: from + c.frame }))].sort((a, b) => a.frame - b.frame) as Draft<Cel[]>; if (l.start + end > s.duration) s.duration = l.start + end; }, undefined, scene);
  studio.select(id); studio.note(`${made.length} ${made.length === 1 ? 'drawing' : 'drawings'} read, ${made.reduce((n, c) => n + c.strokes.length, 0)} lines.`);
}

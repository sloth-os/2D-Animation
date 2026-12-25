import type { Draft } from 'immer';
import { removeKey, sample, setKey, setValue } from '../engine/anim.ts';
import { newClip, newDrawing, newLayer, newScene, uid } from '../engine/defaults.ts';
import { mouthFromText, speechSeconds } from '../engine/lipsync.ts';
import { celAt } from '../engine/strokes.ts';
import type { AudioClip, CameraProp, Layer, Scene, Stroke, TransformProp } from '../engine/types.ts';
import { removeScene } from '../tools/film-tools.ts';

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
  const { layerId, clipId } = studio.ui;
  if (layerId) { const l = studio.layer!; if (l.locked) { studio.note(`"${l.name}" is locked.`); return; } editScene(`Delete ${l.name}`, (s) => { s.layers = s.layers.filter((x) => x.id !== layerId); }); }
  else if (clipId) studio.store.update('Delete sound', (d) => { d.audio = d.audio.filter((c) => c.id !== clipId); });
}
export function duplicateLayer() {
  const l = studio.layer; if (!l) return;
  const copy: Layer = { ...structuredClone(l), id: uid('lay'), name: `${l.name} copy` }; delete copy.held;
  if (!copy.transform.x.keys.length) copy.transform.x.value += 30;
  editScene(`Copy ${l.name}`, (s) => { s.layers.splice(s.layers.findIndex((x) => x.id === l.id) + 1, 0, copy as Draft<Layer>); }); studio.select(copy.id);
}
export function reorder(id: string, by: number) { editScene('Reorder layers', (s) => { const i = s.layers.findIndex((l) => l.id === id), to = Math.max(0, Math.min(s.layers.length - 1, i + by)); s.layers.splice(to, 0, s.layers.splice(i, 1)[0]); }); }

/** The drawing layer in hand, or a new one. */
export function drawingLayer(): Layer {
  const now = studio.layer;
  if (now?.content.type === 'drawing' && !now.locked) return now;
  const p = studio.project, layer = newLayer(`Drawing ${studio.scene.layers.filter((l) => l.content.type === 'drawing').length + 1}`, newDrawing(), p.width / 2, p.height / 2);
  editScene('Add drawing layer', (s) => { s.layers.push(layer as Draft<Layer>); }); studio.select(layer.id);
  return layer;
}
export function addStroke(layerId: string, stroke: Stroke) {
  editLayer(layerId, stroke.tool === 'eraser' ? 'Erase' : 'Draw', (l) => {
    if (l.content.type !== 'drawing') return;
    const frame = Math.max(0, studio.ui.frame - l.start), cel = celAt(l.content.cels as never, frame);
    if (cel) (cel as Draft<typeof cel>).strokes.push(stroke);
    else { l.content.cels.push({ id: uid('cel'), frame, strokes: [stroke] }); l.content.cels.sort((a, b) => a.frame - b.frame); }
  });
}
/** Start another drawing at the current frame: empty, or a copy of the one on show. */
export function newCel(copy: boolean) {
  const layer = drawingLayer();
  editLayer(layer.id, copy ? 'Copy drawing' : 'New drawing', (l) => {
    if (l.content.type !== 'drawing') return;
    const frame = Math.max(0, studio.ui.frame - l.start), now = celAt(l.content.cels as never, frame);
    if (now?.frame === frame) { if (!copy) (now as Draft<typeof now>).strokes = []; return; }
    l.content.cels.push({ id: uid('cel'), frame, strokes: copy && now ? now.strokes.map((s) => ({ ...s, points: [...s.points] })) : [] }); l.content.cels.sort((a, b) => a.frame - b.frame);
  });
}
export function addLine(characterId: string | null, text = 'Hello!') {
  const p = studio.project, seconds = speechSeconds(text), who = p.characters.find((c) => c.id === characterId);
  const clip = newClip({ name: `${who?.name ?? 'Narrator'}: ${text.slice(0, 30)}`, track: 'dialogue', sceneId: studio.scene.id, start: studio.ui.frame, duration: Math.round(seconds * p.fps), source: { type: 'silent' }, text, characterId, mouth: mouthFromText(text, seconds) });
  studio.store.update('Add a line', (d) => { d.audio.push(clip); }); studio.set({ clipId: clip.id, layerId: null, camera: false, right: 'inspect' });
}
export function setLineText(clip: AudioClip, text: string) {
  editClip(clip.id, 'Change line', (c) => {
    c.text = text; c.name = `${studio.project.characters.find((x) => x.id === c.characterId)?.name ?? 'Narrator'}: ${text.slice(0, 30)}`;
    if (c.source.type === 'silent') { const s = speechSeconds(text); c.duration = Math.max(1, Math.round(s * studio.project.fps)); c.mouth = mouthFromText(text, s); }
  }, 'line');
}

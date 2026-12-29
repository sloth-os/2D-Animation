import type { Draft } from 'immer';
import { useState } from 'preact/hooks';
import { removeKey, sample, setKey, setValue } from '../engine/anim.ts';
import { pieceOf } from '../engine/pieces.ts';
import { stanceOf, strike } from '../engine/stances.ts';
import { newEffect } from '../engine/defaults.ts';
import { EFFECT_NAMES } from '../engine/effects.ts';
import { followers } from '../engine/render.ts';
import { EFFECTS, type Effect, type EffectKind, type Layer, type RigPose } from '../engine/types.ts';
import { AnimNum, Button, Check, Color, Icon, Num, Select, studio, useStudio } from './common.tsx';
import { editLayer, editScene, goWith, group } from './edit.ts';

/** What a layer goes along with, what cuts it, and the group it is in. */
export function BelongPanel({ layer }: { layer: Layer }) {
  const s = useStudio(), scene = s.scene, mine = new Set(followers(scene, layer.id).map((l) => l.id)), others = scene.layers.filter((l) => l.id !== layer.id && !mine.has(l.id)).reverse(), name = (l: Layer) => (l.content.type === 'group' ? `${l.name} (group)` : l.name), kids = scene.layers.filter((l) => l.parent === layer.id);
  return <section><h3>Goes with</h3>
    <div class="two"><Select label="Moves along with" value={layer.parent ?? ''} options={[{ id: '', name: 'Nothing' }, ...others.map((l) => ({ id: l.id, name: name(l) }))]} onChange={(id) => goWith(layer.id, id || null)} />
      <Select label="Is cut by" value={layer.mask?.by ?? ''} options={[{ id: '', name: 'Nothing' }, ...scene.layers.filter((l) => l.id !== layer.id).reverse().map((l) => ({ id: l.id, name: name(l) }))]} onChange={(by) => editLayer(layer.id, 'Cut by another layer', (l) => { if (by) l.mask = { by, way: l.mask?.way ?? 'in' }; else delete l.mask; })} /></div>
    {layer.mask && <Select label="Of it is seen" value={layer.mask.way} options={{ in: 'Only what lies inside', out: 'Only what lies outside' }} onChange={(way) => editLayer(layer.id, 'Cut by another layer', (l) => { if (l.mask) l.mask.way = way; })} />}
    <div class="row-buttons"><Button icon="turn" on={s.ui.pivoting} tip="Then drag the round point on the picture to where the joint is, such as a shoulder" onClick={() => s.set({ pivoting: !s.ui.pivoting, tool: 'select' })}>Set the joint</Button><Button icon="group" tip="A new group with the layers in hand. Hold Shift and click to take several (Ctrl+G)" onClick={group}>{s.ui.more.length ? `Group these ${s.ui.more.length + 1}` : 'Put in a group'}</Button><Button icon="copy" tip="It lies in the Library from now on, with all that hangs on it" onClick={() => void s.keepPiece(pieceOf(s.project, scene, [layer.id, ...s.ui.more], layer.name)).then((x) => s.note(`${x.name} is kept for every film. You find it in the Library.`)).catch((e) => s.note(e instanceof Error ? e.message : String(e), 'error'))}>Keep for other films</Button></div>
    {kids.length > 0 && <p class="hint">{kids.length === 1 ? `"${kids[0].name}" goes` : `${kids.length} layers go`} along with it.</p>}
    {layer.parent && <p class="hint">Hold Ctrl and drag its end on the picture, and what it hangs on turns to follow, as an arm follows a hand.</p>}
  </section>;
}

/** Poses that are kept for the whole film, and taken on by any figure that is built alike. */
export function StancePanel({ layer }: { layer: Layer }) {
  const s = useStudio(), kids = followers(s.scene, layer.id), all = s.project.stances ?? [], [amount, setAmount] = useState(100), [mirror, setMirror] = useState(false); if (!kids.length) return null;
  const keep = () => { const made = stanceOf(s.scene, layer, s.ui.frame, `Pose ${all.length + 1}`); s.store.update('Keep a pose', (d) => { (d.stances ??= []).push(made as Draft<RigPose>); }); s.note(`${made.name} is kept, with ${made.parts.length} parts.`); };
  const take = (q: RigPose) => { let r!: ReturnType<typeof strike>; editScene(`Take on ${q.name}`, (d) => { r = strike(s.scene, d, layer, q, s.ui.frame, { amount: amount / 100, mirror }); }); if (r.missing.length) s.note(`${r.set} parts took it on. Not found here: ${r.missing.slice(0, 4).join(', ')}.`); };
  const edit = (id: string, fn: (q: Draft<RigPose>) => void, merge?: string) => s.store.update('Name a pose', (d) => { const q = d.stances?.find((x) => x.id === id); if (q) fn(q); }, merge);
  return <section><h3>Poses <small>of {layer.name} and what hangs on it</small></h3>{all.length > 0 && <><ul class="pots">{all.map((q) => <li key={q.id}><button type="button" class="mini" title={`Take on ${q.name} at the playhead`} aria-label={`Take on ${q.name}`} onClick={() => take(q)}><Icon name="play" size={13} /></button><input aria-label="Name of the pose" value={q.name} onInput={(e) => { const name = e.currentTarget.value.slice(0, 60); edit(q.id, (x) => { x.name = name; }, `stance-${q.id}`); }} /><button type="button" class="mini" title="Remove this pose" aria-label={`Remove ${q.name}`} onClick={() => s.store.update('Remove a pose', (d) => { d.stances = d.stances?.filter((x) => x.id !== q.id); if (!d.stances?.length) delete d.stances; })}><Icon name="trash" size={13} /></button></li>)}</ul>
      <div class="two"><Num label="How far" value={amount} min={-50} max={150} step={5} suffix="%" onChange={setAmount} /><Check label="Mirrored" value={mirror} onChange={setMirror} /></div></>}
    <div class="row-buttons"><Button icon="plus" tip="Keep how it stands now. Any figure whose layers have the same names can take it on" onClick={keep}>Keep this pose</Button></div></section>;
}

/** Which numbers each effect has, and what they mean. */
const DIALS: Record<EffectKind, { amount?: [string, number, number, number]; size?: [string, number, number, number]; color?: string; angle?: string; soft?: [string, number, number] }> = {
  blur: { size: ['How soft', 0, 300, 1] }, glow: { amount: ['How strong', 0, 2, 0.05], size: ['How wide', 0, 300, 1], color: 'Light' }, shade: { amount: ['How dark', 0, 1, 0.05], size: ['How deep', 0, 400, 1], color: 'Shadow', angle: 'Light from the other side of', soft: ['Soft edge', 0, 100] }, rim: { amount: ['How bright', 0, 1, 0.05], size: ['How wide', 0, 200, 1], color: 'Light', angle: 'Light from', soft: ['Soft edge', 0, 100] },
  outline: { amount: ['How solid', 0, 1, 0.05], size: ['How thick', 0, 100, 0.5], color: 'Colour' }, tint: { amount: ['How much', 0, 1, 0.05], color: 'Colour' }, color: { amount: ['Colourful', 0, 3, 0.05], size: ['Bright', 0, 3, 0.05], angle: 'Turn the hue' }, wave: { amount: ['How far', 0, 200, 1], size: ['Length', 4, 1000, 1], soft: ['Speed', 0, 10] },
};
export function EffectsPanel({ layer }: { layer: Layer }) {
  const s = useStudio(), all = layer.effects ?? [], f = s.ui.frame, edit = (label: string, fn: (d: Draft<Effect>[]) => void, merge?: string) => editLayer(layer.id, label, (l) => { fn((l.effects ??= [])); if (!l.effects.length) delete l.effects; }, merge && `fx-${merge}`), one = (id: string, label: string, fn: (e: Draft<Effect>) => void, merge?: string) => edit(label, (d) => { const e = d.find((x) => x.id === id); if (e) fn(e); }, merge && `${id}-${merge}`);
  const key = (e: Effect, k: 'amount' | 'size') => (has: boolean) => one(e.id, has ? 'Remove key' : 'Set key', (d) => { const v = sample(e[k], f); if (has) removeKey(d[k], f, v); else setKey(d[k], f, v); });
  return <section><h3>Effects</h3>
    {all.map((e, i) => { const d = DIALS[e.kind]; return <div key={e.id} class={`effect ${e.off ? 'dim' : ''}`}><div class="line"><b>{EFFECT_NAMES[e.kind]}</b><button type="button" class="mini" title="Earlier" aria-label="Earlier" disabled={!i} onClick={() => edit('Order effects', (x) => { x.splice(i - 1, 0, x.splice(i, 1)[0]); })}><Icon name="up" size={13} /></button><button type="button" class="mini" title={e.off ? 'Switch on' : 'Switch off'} aria-label={e.off ? 'Switch on' : 'Switch off'} onClick={() => one(e.id, 'Switch an effect', (x) => { if (x.off) delete x.off; else x.off = true; })}><Icon name={e.off ? 'eyeOff' : 'eye'} size={14} /></button><button type="button" class="mini" title="Remove" aria-label={`Remove ${EFFECT_NAMES[e.kind]}`} onClick={() => edit('Remove an effect', (x) => { x.splice(i, 1); })}><Icon name="close" size={12} /></button></div>
      {!e.off && <><div class="two">{(['amount', 'size'] as const).map((k) => d[k] && <AnimNum key={k} label={d[k]![0]} anim={e[k]} frame={f} min={d[k]![1]} max={d[k]![2]} step={d[k]![3]} digits={d[k]![3] < 1 ? 2 : 0} onChange={(v) => one(e.id, 'Change an effect', (x) => setValue(x[k], studio.ui.frame, v, studio.ui.autoKey), k)} onKey={key(e, k)} />)}{d.color && <Color label={d.color} value={e.color || '#ffffff'} onChange={(v) => one(e.id, 'Change an effect', (x) => { x.color = v; }, 'color')} />}{d.angle && <Num label={d.angle} suffix="°" value={e.angle} step={5} onChange={(v) => one(e.id, 'Change an effect', (x) => { x.angle = v; }, 'angle')} />}{d.soft && <Num label={d.soft[0]} value={e.soft} min={d.soft[1]} max={d.soft[2]} step={0.5} digits={1} onChange={(v) => one(e.id, 'Change an effect', (x) => { x.soft = v; }, 'soft')} />}</div>{e.kind === 'glow' && e.color && <button type="button" class="link" onClick={() => one(e.id, 'Change an effect', (x) => { x.color = ''; })}>In its own colours</button>}</>}</div>; })}
    <div class="chips">{EFFECTS.map((k) => <button type="button" key={k} onClick={() => edit(`Add ${EFFECT_NAMES[k].toLowerCase()}`, (d) => { d.push(newEffect(k) as Draft<Effect>); })}>{EFFECT_NAMES[k]}</button>)}</div>
  </section>;
}
/** The spine of a drawing: whether it has one, and its poses. */
export function SpinePanel({ layer }: { layer: Layer }) {
  const s = useStudio(), c = layer.content; if (c.type !== 'drawing' || !c.cels.length) return null; const b = c.bend, f = s.ui.frame, here = b?.keys.find((k) => k.frame === f);
  return <section><h3>Bending</h3>{!b ? <><p class="hint">Give the drawing a spine, and it bends like an arm or a tail without being drawn again.</p><Button icon="bend" onClick={() => s.set({ tool: 'bend', spine: 'pose' })}>Give it a spine</Button></> : <>
    <div class="row-buttons"><Button icon="bend" on={s.ui.tool === 'bend'} onClick={() => s.set({ tool: s.ui.tool === 'bend' ? 'select' : 'bend', spine: 'pose' })}>Bend it</Button>{here ? <Button tip="Take the pose at this frame away" onClick={() => editLayer(layer.id, 'Remove a pose', (l) => { if (l.content.type === 'drawing' && l.content.bend) l.content.bend.keys = l.content.bend.keys.filter((k) => k.frame !== f); })}>Remove this pose</Button> : <Button tip="As it was drawn, from here on" onClick={() => editLayer(layer.id, 'As drawn', (l) => { if (l.content.type === 'drawing' && l.content.bend) { l.content.bend.keys.push({ frame: f, ease: 'inOut', to: [...b.rest] }); l.content.bend.keys.sort((x, y) => x.frame - y.frame); } })}>As drawn here</Button>}<Button onClick={() => editLayer(layer.id, 'Take the spine out', (l) => { if (l.content.type === 'drawing') delete l.content.bend; })}>Take it out</Button></div>
    <p class="hint">{b.keys.length ? `${b.keys.length} ${b.keys.length === 1 ? 'pose' : 'poses'}. Go to another moment and bend it again to animate it.` : 'Pull a point on the picture. Then go to another moment and bend it again.'}</p></>}</section>;
}

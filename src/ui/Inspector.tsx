import { canHaveHead } from '../engine/face/clean.ts';
import { facesIn } from '../engine/face/where.ts';
import { FaceDesk, SoundsPanel } from './Face.tsx';
import { PhysicsPanel } from './Physics.tsx';
import { FightPanel } from './Fight.tsx';
import type { Draft } from 'immer';
import { useEffect, useRef, useState } from 'preact/hooks';
import { sample } from '../engine/anim.ts';
import { checkFilm } from '../engine/check.ts';
import { CLOSENESS, type Closeness } from '../engine/follow.ts';
import { canHold } from '../engine/hold.ts';
import { lightAt, PROPS } from '../engine/props.ts';
import { drawnThing } from '../engine/things.ts';
import { ACTIONS, EXPRESSIONS, TRANSFORM_PROPS, TRANSITIONS, type AudioClip, type Content, type Ease, type Key, type Layer } from '../engine/types.ts';
import { download, fileName } from '../export/other.ts';
import { BlockPanel, isBlock, MotionSection, ThemeSection } from './Blocks.tsx';
import { DrawingsPanel } from './Between.tsx';
import { DetailsPanel } from './Details.tsx';
import { HoldPanel } from './Hold.tsx';
import { CurveBox } from './Curves.tsx';
import { DrawingPanel } from './Draw.tsx';
import { BelongPanel, StancePanel, EffectsPanel, SpinePanel } from './Rigging.tsx';
import { BringToLife, PuppetPanel } from './Puppet.tsx';
import { AnimNum, Button, Check, Color, Icon, nice, Num, Select, studio, Text, useStudio, lettersOf } from './common.tsx';
import { deleteSelected, duplicateLayer, editClip, editLayer, editScene, goWith, setCamera, setLineText, setProp, toggleCameraKey, toggleKey, tool } from './edit.ts';

export function Inspector() {
  const s = useStudio(), clip = s.project.audio.find((c) => c.id === s.ui.clipId);
  return clip ? <ClipPanel key={clip.id} clip={clip} /> : s.ui.camera ? <CameraPanel /> : s.layer ? <LayerPanel key={s.layer.id} layer={s.layer} /> : <ScenePanel />;
}

function ScenePanel() {
  const s = useStudio(), p = s.project, scene = s.scene, fps = p.fps, issues = checkFilm(p);
  return <>
    <section><h3>Scene {s.sceneIndex + 1}</h3>
      <Text label="Name" value={scene.name} onChange={(v) => editScene('Rename scene', (d) => { d.name = v; }, 'sname')} />
      <Text label="What happens" area rows={3} value={scene.note} onChange={(v) => editScene('Change note', (d) => { d.note = v; }, 'snote')} placeholder="Mina runs to the window and gasps" />
      <div class="two"><Num label="Length" value={scene.duration / fps} step={0.5} min={0.1} digits={2} suffix="s" onChange={(v) => editScene('Change length', (d) => { d.duration = Math.max(1, Math.round(v * fps)); }, 'slen')} /><Color label="Paper" value={scene.background} onChange={(v) => editScene('Change paper', (d) => { d.background = v; }, 'sbg')} /></div>
      {s.sceneIndex > 0 && <div class="two"><Select label="Comes in with" value={scene.transition.type} options={TRANSITIONS} onChange={(v) => editScene('Change transition', (d) => { d.transition = { type: v, frames: v === 'cut' ? 0 : d.transition.frames || Math.round(fps / 2) }; })} />{scene.transition.type !== 'cut' && <Num label="For" suffix="s" digits={2} step={0.1} min={0.05} value={scene.transition.frames / fps} onChange={(v) => editScene('Change transition', (d) => { d.transition.frames = Math.round(v * fps); }, 'strans')} />}</div>}
    </section>
    <section><h3>Film</h3>
      <div class="two"><Select label="Picture" value={`${p.width}x${p.height}`} options={sizes(p.width, p.height)} onChange={(v) => { const [width, height] = v.split('x').map(Number); void tool('update_film', { width, height }); }} /><Select label="Frame rate" value={String(fps)} options={[...new Set([12, 15, 24, 25, 30, 60, fps])].sort((a, b) => a - b).map((n) => ({ id: String(n), name: `${n} a second` }))} onChange={(v) => void tool('update_film', { fps: Number(v) })} /></div>
      <Check label="Captions" hint="Show the spoken lines in the picture" value={p.captions} onChange={(v) => void tool('update_film', { captions: v })} />
    </section>
    <ThemeSection />
    <section><h3>Check</h3>{issues.length === 0 ? <p class="hint">No problems found.</p> : <ul class="issues">{issues.slice(0, 12).map((i, n) => <li key={n} class={i.level}>{i.scene && <b>{i.scene}</b>} {i.text}</li>)}{issues.length > 12 && <li>and {issues.length - 12} more</li>}</ul>}</section>
  </>;
}
const sizes = (w: number, h: number) => {
  const list = [['1280x720', 'Wide 720p'], ['1920x1080', 'Wide 1080p'], ['1080x1080', 'Square'], ['1080x1920', 'Tall'], ['1440x1080', 'Classic 4:3'], ['2048x858', 'Cinema']].map(([id, name]) => ({ id, name }));
  return list.some((x) => x.id === `${w}x${h}`) ? list : [...list, { id: `${w}x${h}`, name: `${w} × ${h}` }];
};

function CameraPanel() {
  const s = useStudio(), c = s.scene.camera, f = s.ui.frame, row = (prop: 'x' | 'y' | 'zoom' | 'rotation' | 'shake', label: string, extra = {}) => <AnimNum label={label} anim={c[prop]} frame={f} onChange={(v) => setCamera(prop, v)} onKey={(has) => toggleCameraKey(prop, has)} {...extra} />;
  return <section><h3>Camera</h3>
    <Check label="Show the camera’s frame" hint="See the whole set, and drag the frame to aim it" value={s.ui.showCamera} onChange={(v) => s.set({ showCamera: v })} />
    <div class="two">{row('x', 'Looks at x')}{row('y', 'Looks at y')}</div><div class="two">{row('zoom', 'Zoom', { step: 0.05, min: 0.05, max: 20, digits: 2 })}{row('rotation', 'Tilt', { suffix: '°' })}</div><div class="two">{row('shake', 'Shake', { min: 0, max: 400 })}</div>
    <FollowRow />
    <EaseRow keys={(['x', 'y', 'zoom', 'rotation', 'shake'] as const).flatMap((k) => c[k].keys)} onChange={(ease, curve, merge) => editScene('Change how it moves', (d) => { for (const k of ['x', 'y', 'zoom', 'rotation', 'shake'] as const) eased(d.camera[k].keys, f, ease, curve); }, merge ? 'camease' : undefined)} />
    <div class="row-buttons"><Button onClick={() => void tool('animate', { scene: s.scene.id, layer: 'camera', keys: [{ at: 0, zoom: 1 }, { at: s.scene.duration / s.project.fps, zoom: 1.2 }] })}>Slow push in</Button><Button onClick={() => { const p = s.project; void tool('animate', { scene: s.scene.id, layer: 'camera', keys: [{ at: 0, x: p.width * 0.44, zoom: 1.12 }, { at: s.scene.duration / p.fps, x: p.width * 0.56, zoom: 1.12 }] }); }}>Pan across</Button><Button onClick={() => editScene('Reset camera', (d) => { const p = s.project; d.camera = { x: { value: p.width / 2, keys: [] }, y: { value: p.height / 2, keys: [] }, zoom: { value: 1, keys: [] }, rotation: { value: 0, keys: [] }, shake: { value: 0, keys: [] } }; })}>Reset</Button></div>
  </section>;
}
const NEAR: Record<Closeness, string> = { wide: 'Far', medium: 'Middle', close: 'Close' };
/** The camera follows whoever does something, or one figure. Pressing it again works it out anew. */
function FollowRow() {
  const s = useStudio(), [who, setWho] = useState(''), [cuts, setCuts] = useState(false), [details, setDetails] = useState(true), all = s.scene.layers.filter(canHold); if (!all.length) return null; const one = all.find((l) => l.id === who);
  return <div class="follow"><Select label="Follow" value={one?.id ?? ''} options={[{ id: '', name: 'Whoever does something' }, ...all.map((l) => ({ id: l.id, name: l.name }))]} onChange={setWho} />
    <Select label="From one view to the next" value={cuts ? 'cut' : 'move'} options={[{ id: 'move', name: 'It moves there' }, { id: 'cut', name: 'It cuts, as in a film with talk' }]} onChange={(v) => setCuts(v === 'cut')} />
    {cuts && <Check label="Show what the lines speak of" value={details} onChange={setDetails} hint="An object, or a detail that a picture names" />}
    <div class="row-buttons">{CLOSENESS.map((c) => <Button key={c} onClick={() => void tool('follow_with_camera', { scene: s.scene.id, close: c, cuts, ...(cuts && { details }), ...(one && { who: [one.id] }) })}>{NEAR[c]}</Button>)}</div>
    <p class="hint">Sets the camera for the whole scene. When somebody walks elsewhere later, press it again.</p></div>;
}
function EaseRow({ keys, onChange }: { keys: Key[]; onChange: (e: Ease, curve?: [number, number, number, number], merge?: boolean) => void }) {
  const here = keys.find((k) => k.frame === studio.ui.frame), after = keys.some((k) => k.frame > studio.ui.frame);
  return here ? after ? <div class="ways"><h4>From this key on</h4><CurveBox value={here} onChange={onChange} /></div> : <p class="hint">This is the last key. Nothing moves after it.</p> : keys.length ? <p class="hint">Go to a key to choose how it moves from there.</p> : null;
}
/** Gives keys their way of moving. */
const eased = (keys: Draft<Key>[], frame: number, ease: Ease, curve?: [number, number, number, number]) => { for (const q of keys) if (q.frame === frame) { q.ease = ease; if (ease === 'curve' && curve) q.curve = curve; else delete q.curve; } };

function LayerPanel({ layer }: { layer: Layer }) {
  const s = useStudio(), f = s.ui.frame, fps = s.project.fps, t = layer.transform, set = (label: string, fn: (l: Draft<Layer>) => void, merge?: string) => editLayer(layer.id, label, fn, merge);
  const num = (prop: (typeof TRANSFORM_PROPS)[number], label: string, extra = {}) => <AnimNum label={label} anim={t[prop]} frame={f} onChange={(v) => setProp(layer, prop, v)} onKey={(has) => toggleKey(layer, [prop], has)} {...extra} />;
  const same = Math.abs(sample(t.scaleX, f)) === Math.abs(sample(t.scaleY, f));
  return <>
    <section><div class="title"><Text label="Layer" value={layer.name} onChange={(v) => set('Rename layer', (l) => { l.name = v; }, 'lname')} /><Button icon="copy" tip="Copy layer (Ctrl+D)" onClick={duplicateLayer} /><Button icon="trash" tip="Delete layer (Delete)" onClick={deleteSelected} /></div></section>
    {isBlock(layer.content) ? <BlockPanel layer={layer} /> : <ContentPanel layer={layer} set={set} />}
    {layer.content.type === 'drawing' && <SpinePanel layer={layer} />}
    <BelongPanel layer={layer} /><StancePanel layer={layer} />
    <EffectsPanel layer={layer} />
    {layer.content.type !== 'group' && <HoldPanel layer={layer} />}
    {layer.content.type !== 'character' && <MotionSection layer={layer} />}
    <section><h3>Place</h3>
      <div class="two">{num('x', 'X')}{num('y', 'Y')}</div>
      <div class="two"><AnimNum label={same ? 'Size' : 'Width'} anim={{ value: Math.abs(t.scaleX.value), keys: t.scaleX.keys.map((k) => ({ ...k, value: Math.abs(k.value) })) }} frame={f} step={0.05} min={0.01} digits={2} onChange={(v) => { setProp(layer, 'scaleX', v * Math.sign(sample(t.scaleX, f) || 1)); if (same) setProp(layer, 'scaleY', v * Math.sign(sample(t.scaleY, f) || 1)); }} onKey={(has) => toggleKey(layer, ['scaleX', 'scaleY'], has)} />{num('rotation', 'Turn', { suffix: '°' })}</div>
      <div class="two">{num('opacity', 'Opacity', { step: 0.05, min: 0, max: 1, digits: 2 })}<Num label="Distance" value={layer.depth} step={0.1} min={-2} max={1} digits={2} onChange={(v) => set('Change distance', (l) => { l.depth = v; }, 'depth')} /></div>
      <EaseRow keys={TRANSFORM_PROPS.flatMap((k) => t[k].keys)} onChange={(ease, curve, merge) => set('Change how it moves', (l) => { for (const k of TRANSFORM_PROPS) eased(l.transform[k].keys, f, ease, curve); }, merge ? 'ease' : undefined)} />
      <div class="row-buttons"><Button icon="flip" onClick={() => set('Flip', (l) => { const a = l.transform.scaleX; a.value *= -1; for (const k of a.keys) k.value *= -1; })}>Flip</Button><Select label="Blend" value={layer.blend} options={['normal', 'multiply', 'screen', 'overlay', 'lighter'] as const} onChange={(v) => set('Change blend', (l) => { l.blend = v; })} /></div>
      <Num label="Motion blur" value={layer.shutter ?? 0} step={0.25} min={0} max={4} digits={2} onChange={(v) => set('Motion blur', (l) => { if (v) l.shutter = v; else delete l.shutter; }, 'shutter')} />
      <Check label="Ignore the camera" hint="For titles and frames" value={layer.pinned} onChange={(v) => set('Pin', (l) => { l.pinned = v; })} />
    </section>
    <section><h3>Move it</h3><div class="chips">{MOVES.map(([label, keys]) => <button type="button" key={label} onClick={() => { const now = (k: 'x' | 'y') => sample(t[k], f), size = Math.abs(sample(t.scaleX, f)); void tool('animate', { scene: s.scene.id, layer: layer.id, replace: false, keys: keys(f / fps, now('x'), now('y'), size, s.project) }); }}>{label}</button>)}</div>
      <p class="hint">Starts at the playhead.</p></section>
    <section><h3>On show</h3><div class="two"><Num label="From" suffix="s" digits={2} step={0.1} min={0} value={layer.start / fps} onChange={(v) => set('Change timing', (l) => { l.start = Math.round(v * fps); }, 'lstart')} /><Num label="Until" suffix="s" digits={2} step={0.1} min={0} value={(layer.end ?? s.scene.duration) / fps} onChange={(v) => set('Change timing', (l) => { const e = Math.round(v * fps); l.end = e >= s.scene.duration ? null : Math.max(l.start + 1, e); }, 'lend')} /></div></section>
  </>;
}
type K = { at: number; x?: number; y?: number; scale?: number; rotation?: number; opacity?: number; ease?: Ease };
const MOVES: [string, (t: number, x: number, y: number, k: number, p: { width: number }) => K[]][] = [
  ['Fade in', (t) => [{ at: t, opacity: 0 }, { at: t + 0.6, opacity: 1 }]], ['Fade out', (t) => [{ at: t, opacity: 1 }, { at: t + 0.6, opacity: 0 }]],
  ['Enter left', (t, x) => [{ at: t, x: -300, ease: 'out' }, { at: t + 1, x }]], ['Enter right', (t, x, _y, _k, p) => [{ at: t, x: p.width + 300, ease: 'out' }, { at: t + 1, x }]],
  ['Drop in', (t, _x, y) => [{ at: t, y: -300, ease: 'bounce' }, { at: t + 0.9, y }]], ['Pop', (t, _x, _y, k) => [{ at: t, scale: 0.01, ease: 'back' }, { at: t + 0.45, scale: k }]],
  ['Float', (t, _x, y) => [0, 1, 2, 3, 4].map((i) => ({ at: t + i, y: i % 2 ? y - 16 : y }))], ['Shake', (t, x) => [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: t + i * 0.06, x: i === 6 ? x : x + (i % 2 ? 9 : -9), ease: 'linear' as const }))],
  ['Spin', (t) => [{ at: t, rotation: 0, ease: 'linear' }, { at: t + 2, rotation: 360 }]],
];

function ContentPanel({ layer, set }: { layer: Layer; set: (label: string, fn: (l: Draft<Layer>) => void, merge?: string) => void }) {
  const s = useStudio(), p = s.project, c = layer.content, f = s.ui.frame, [busy, setBusy] = useState(false);
  const edit = <T extends Content['type']>(type: T, label: string, fn: (c: Draft<Extract<Content, { type: T }>>) => void, merge?: string) => set(label, (l) => { if (l.content.type === type) fn(l.content as never); }, merge);
  switch (c.type) {
    case 'character': {
      const who = p.characters.find((x) => x.id === c.characterId), action = [...c.actions].reverse().find((a) => a.frame <= f)?.action ?? 'idle', mood = [...c.expressions].reverse().find((a) => a.frame <= f)?.expression ?? 'neutral';
      const spot = facesIn(p, s.scene).find((x) => x.layer.id === layer.id);
      const put = <L extends { frame: number }>(list: L[], item: L) => { const i = list.findIndex((x) => x.frame >= item.frame); if (i < 0) list.push(item); else if (list[i].frame === item.frame) list[i] = item; else list.splice(i, 0, item); };
      return <section><h3>Acting <small>from the playhead on</small></h3>
        <div class="chips pick">{ACTIONS.map((a) => <button type="button" key={a} class={a === action ? 'on' : ''} aria-pressed={a === action} onClick={() => edit('character', `Act: ${a}`, (x) => put(x.actions, { frame: f, action: a }))}>{nice(a)}</button>)}</div>
        {spot && !spot.plain ? <FaceDesk spot={spot} /> : <><h3>Feeling</h3><div class="chips pick">{EXPRESSIONS.map((a) => <button type="button" key={a} class={a === mood ? 'on' : ''} aria-pressed={a === mood} onClick={() => edit('character', `Feel: ${a}`, (x) => put(x.expressions, { frame: f, expression: a }))}>{nice(a)}</button>)}</div>{who && !who.drawn && canHaveHead(who.look) && <Button icon="spark" tip="A head that turns to every side, with 53 feelings and a mouth for every sound" onClick={() => void tool('design_face', { who: who.id })}>Give {who.name} a full face</Button>}</>}
        <div class="row-buttons"><Button onClick={() => { const x = sample(layer.transform.x, f), to = x < p.width / 2 ? p.width * 0.75 : p.width * 0.25; void tool('direct_character', { scene: s.scene.id, character: layer.id, replace: false, cues: [{ at: f / p.fps, action: 'walk', move_to_x: Math.round(to), move_seconds: Math.max(0.5, Math.abs(to - x) / 230) }, { at: f / p.fps + Math.max(0.5, Math.abs(to - x) / 230), action: 'idle' }] }); }}>Walk across</Button><Button onClick={() => edit('character', 'Turn round', (x) => { x.facing = x.facing === 'left' ? 'right' : 'left'; })}>Turn round</Button>{(c.actions.length > 1 || c.expressions.length > 1) && <Button onClick={() => edit('character', 'Clear acting', (x) => { x.actions = x.actions.slice(0, 1); x.expressions = x.expressions.slice(0, 1); })}>Clear cues</Button>}{who && <Button icon="pencil" onClick={() => s.set({ dialog: { character: who.id } })}>Change look</Button>}</div>
      </section>;
    }
    case 'text': return <section><h3>Text</h3>
      <Text label="Words" area rows={2} value={c.text} onChange={(v) => edit('text', 'Change text', (x) => { x.text = v; }, 'text')} />
      <div class="two"><Select label="Letters" value={c.font} options={lettersOf(studio.project)} onChange={(v) => edit('text', 'Change font', (x) => { x.font = v; })} /><Num label="Size" value={c.size} min={4} onChange={(v) => edit('text', 'Change size', (x) => { x.size = v; }, 'tsize')} /></div>
      <div class="two"><Color label="Colour" value={c.color} onChange={(v) => edit('text', 'Change colour', (x) => { x.color = v; }, 'tcol')} /><Select label="Appears" value={c.effect} options={{ none: 'At once', typewriter: 'Typed', rise: 'Rising', pop: 'With a pop', words: 'Word by word', letters: 'Letter by letter', wave: 'In a wave', scramble: 'Out of a scramble' }} onChange={(v) => edit('text', 'Change effect', (x) => { x.effect = v; })} /></div>
      <div class="two"><Num label="Weight" value={c.weight} step={100} min={100} max={900} onChange={(v) => edit('text', 'Change weight', (x) => { x.weight = Math.round(v); }, 'tweight')} /><Num label="Wrap at" value={c.width} min={0} step={10} onChange={(v) => edit('text', 'Change width', (x) => { x.width = v; }, 'twidth')} /></div>
      <div class="two"><Check label="Colour *these* words" value={!!c.accent} onChange={(v) => edit('text', 'Accent', (x) => { if (v) x.accent = '@accent'; else delete x.accent; })} />{c.accent && <Color label="In" value={c.accent} onChange={(v) => edit('text', 'Accent', (x) => { x.accent = v; }, 'tacc')} />}</div>
      <div class="two"><Check label="Outline" value={!!c.outline} onChange={(v) => edit('text', 'Change outline', (x) => { x.outline = v ? '#ffffff' : ''; })} />{c.outline && <Color label="Outline" value={c.outline} onChange={(v) => edit('text', 'Change outline', (x) => { x.outline = v; }, 'tout')} />}</div></section>;
    case 'shape': return <section><h3>{nice(c.kind)}</h3><div class="two"><Num label="Width" value={c.width} min={1} onChange={(v) => edit('shape', 'Change width', (x) => { x.width = v; }, 'sw')} /><Num label="Height" value={c.height} min={1} onChange={(v) => edit('shape', 'Change height', (x) => { x.height = v; }, 'sh')} /></div>
      <div class="two"><Color label="Fill" value={c.fill} onChange={(v) => edit('shape', 'Change fill', (x) => { x.fill = v; }, 'sf')} /><Color label="Line" value={c.stroke || '#2a2433'} onChange={(v) => edit('shape', 'Change line', (x) => { x.stroke = v; x.strokeWidth ||= 6; }, 'ss')} /></div>
      <div class="two"><Num label="Line width" value={c.strokeWidth} min={0} onChange={(v) => edit('shape', 'Change line', (x) => { x.strokeWidth = v; }, 'sl')} />{c.kind === 'rect' ? <Num label="Corners" value={c.radius} min={0} onChange={(v) => edit('shape', 'Change corners', (x) => { x.radius = v; }, 'sr')} /> : (c.kind === 'star' || c.kind === 'polygon') && <Num label="Points" value={c.sides} min={3} max={64} onChange={(v) => edit('shape', 'Change points', (x) => { x.sides = Math.round(v); }, 'sp')} />}</div>
      <div class="two"><Check label="Two colours" value={!!c.fill2} onChange={(v) => edit('shape', 'Gradient', (x) => { if (v) { x.fill2 = '@accent2'; x.angle = 45; } else { delete x.fill2; delete x.angle; } })} />{c.fill2 && <Color label="To" value={c.fill2} onChange={(v) => edit('shape', 'Gradient', (x) => { x.fill2 = v; }, 'sf2')} />}</div></section>;
    case 'prop': { const d = PROPS[c.kind], drawn = drawnThing(s.project, c); return <section><h3>{d?.label}</h3>{drawn && <><p class="hint">This film has a drawing of it, which shows its own colours everywhere.</p><div class="row-buttons"><Button onClick={() => s.store.update('Built-in look', (p) => { p.things = p.things?.filter((t) => t.look.assetId !== drawn.look.assetId); })}>Use the built-in look</Button></div></>}<div class="colors">{d?.parts.map((part, i) => <Color key={i} label={nice(part)} value={c.colors[i] || d.colors[i]} onChange={(v) => edit('prop', 'Change colour', (x) => { while (x.colors.length <= i) x.colors.push(''); x.colors[i] = v; }, `pc${i}`)} />)}</div>
      <div class="two"><Num label="Own movement" value={c.speed} step={0.25} min={0} max={20} digits={2} onChange={(v) => edit('prop', 'Change speed', (x) => { x.speed = v; }, 'ps')} /><Button onClick={() => edit('prop', 'Rearrange', (x) => { x.seed += 1; })}>Rearrange</Button></div>
      {d?.light && <Check label="The light is on" hint="From the playhead on" value={lightAt(c.light, f, 0) > 0.5} onChange={(on) => edit('prop', on ? 'Light it' : 'Put it out', (x) => { const keys = (x.light ?? [{ frame: 0, on: true }]).filter((k) => k.frame !== f); keys.push({ frame: f, on }); keys.sort((q, w) => q.frame - w.frame); x.light = keys.filter((k, i) => !i || keys[i - 1].on !== k.on); if (x.light.length === 1 && x.light[0].on && !x.light[0].frame) delete x.light; })} />}</section>; }
    case 'drawing': return <DrawingPanel layer={layer} />;
    case 'space': return <FightPanel layer={layer} c={c} />;
    case 'physics': return <PhysicsPanel layer={layer} c={c} />;
    case 'group': { const kids = s.scene.layers.filter((l) => l.parent === layer.id); return <section><h3>Group</h3>{kids.length ? <><p class="hint">These move, fade and are cut as one.</p><ul class="kids">{[...kids].reverse().map((l) => <li key={l.id}><button type="button" class="link" onClick={() => s.select(l.id)}>{l.name}</button><button type="button" class="mini" title="Take it out of the group" aria-label={`Take ${l.name} out of the group`} onClick={() => goWith(l.id, layer.parent ?? null)}><Icon name="close" size={12} /></button></li>)}</ul><Button onClick={() => { for (const l of kids) goWith(l.id, layer.parent ?? null); deleteSelected(); }}>Take the group apart</Button></> : <p class="hint">It is empty. Choose a layer, and let it go along with this group.</p>}</section>; }
    case 'puppet': return <PuppetPanel layer={layer} c={c} />;
    case 'image': case 'video': { const a = p.assets.find((x) => x.id === c.assetId); return <section><h3>{c.type === 'video' ? 'Video' : 'Picture'}</h3><p class="hint">{a ? `${a.name}${a.provenance.origin === 'gateway' ? ', made by mm-gateway' : ''}` : 'The material is missing.'}</p>{c.type === 'image' && a && <div class="row-buttons"><BringToLife layer={layer} /><Button onClick={() => void tool('cut_out', { asset: a.id }).then((r) => { const made = r as { asset: string; size: [number, number] } | null; if (made) edit('image', 'Cut out', (x) => { x.width = Math.round((x.width * made.size[0]) / (a.width ?? made.size[0])); x.height = Math.round((x.height * made.size[1]) / (a.height ?? made.size[1])); x.assetId = made.asset; }); })}>Cut out the backdrop</Button>{a.mime === 'image/svg+xml' ? <Button icon="export" onClick={() => void studio.media.url(a.id).then(async (url) => { if (url) download(await (await fetch(url)).blob(), fileName(a.name, '.svg')); })}>Save as SVG</Button> : <Button disabled={busy} onClick={() => { setBusy(true); void (async () => { for (const id of new Set([a.id, ...((c.type === 'image' && c.poses) || []).map((q) => q.assetId)])) if (p.assets.some((y) => y.id === id && y.mime !== 'image/svg+xml')) await tool('vectorize', { asset: id, replace: true }); })().finally(() => setBusy(false)); }}>{busy ? 'Drawing outlines…' : 'Turn into vectors'}</Button>}{a.mime !== 'image/svg+xml' && <Button icon="line" tip="For a scan or a rough drawing: lines that can be shaped, painted and gone between" onClick={() => void tool('trace_drawings', { scene: s.scene.id, pictures: [a.id], over: layer.id }).then((r) => { if (r?.id) { s.select(r.id); s.set({ tool: 'line' }); s.note(`${r.lines[0]} lines. The picture is hidden under them.`); } })}>Turn into drawn lines</Button>}</div>}{c.type === 'image' && a && <DrawingsPanel layer={layer} c={c} />}{c.type === 'image' && a && <DetailsPanel key={a.id} asset={a} />}{c.type === 'video' && <div class="two"><Num label="Skip" suffix="s" digits={2} step={0.1} min={0} value={c.offset} onChange={(v) => edit('video', 'Trim video', (x) => { x.offset = v; }, 'vo')} /><Check label="Loop" value={c.loop} onChange={(v) => edit('video', 'Loop video', (x) => { x.loop = v; })} /></div>}{c.type === 'video' && <Num label="Film frames per picture" value={c.hold ?? 1} min={1} max={12} onChange={(v) => edit('video', 'Hold pictures', (x) => { if (v > 1) x.hold = Math.round(v); else delete x.hold; }, 'vh')} />}{c.type === 'video' && c.time && <><p class="hint">This shot has its own timing, with slow motion or freezes.</p><Button onClick={() => edit('video', 'Play normally', (x) => { delete x.time; })}>Play it normally</Button></>}</section>; }
  }
}

function ClipPanel({ clip }: { clip: AudioClip }) {
  const s = useStudio(), p = s.project, fps = p.fps, talk = clip.track === 'dialogue', asset = clip.source.type === 'asset' ? p.assets.find((a) => a.id === (clip.source as { assetId: string }).assetId) : null;
  return <><section><div class="title"><h3>{talk ? 'Spoken line' : clip.track === 'music' ? 'Music' : 'Sound'}</h3><Button icon="trash" tip="Delete (Delete)" onClick={deleteSelected} /></div>
    {talk && <>{clip.source.type === 'silent' ? <Text label="Words" area rows={3} value={clip.text} onChange={(v) => setLineText(clip, v)} /> : <blockquote>{clip.text || clip.name}</blockquote>}
      <Select label="Who says it" value={clip.characterId ?? ''} options={[{ id: '', name: 'Narrator' }, ...p.characters.map((c) => ({ id: c.id, name: c.name }))]} onChange={(v) => editClip(clip.id, 'Change speaker', (c) => { c.characterId = v || null; })} />
      <Recorder clip={clip} />
      <SoundsPanel clip={clip} />
      <div class="row-buttons"><Button icon="spark" disabled={!s.gateway() || clip.source.type !== 'silent' && !clip.text} tip={s.gateway() ? undefined : 'Connect mm-gateway in Settings first'} onClick={() => void tool('generate_speech', { line: clip.id, wait_seconds: 0 })}>Voice with mm-gateway</Button>{clip.source.type !== 'silent' && <Button onClick={() => editClip(clip.id, 'Remove voice', (c) => { c.source = { type: 'silent' }; })}>Remove voice</Button>}</div></>}
    {!talk && <p class="hint">{clip.source.type === 'asset' ? asset?.name ?? 'The recording is missing.' : `${clip.name}, made on this device`}</p>}
    {!talk && clip.source.type === 'asset' && asset && <Button onClick={() => editClip(clip.id, 'Make it a line', (c) => { c.track = 'dialogue'; c.mouth = s.mouthFor(asset.id); c.text = ''; })}>Use as a character’s voice</Button>}
    {clip.source.type !== 'silent' && clip.source.type !== 'asset' && <Button onClick={() => editClip(clip.id, 'Another take', (c) => { if (c.source.type === 'sfx' || c.source.type === 'music') c.source.seed += 1; })}>Another take</Button>}
  </section>
  <section><div class="two"><Num label="Starts" suffix="s" digits={2} step={0.1} min={0} value={clip.start / fps} onChange={(v) => editClip(clip.id, 'Move sound', (c) => { c.start = Math.round(v * fps); }, 'cs')} /><Num label="Lasts" suffix="s" digits={2} step={0.1} min={0.05} value={clip.duration / fps} onChange={(v) => editClip(clip.id, 'Trim sound', (c) => { c.duration = Math.max(1, Math.round(v * fps)); }, 'cd')} /></div>
    <label class="field"><span>Volume</span><input type="range" min="0" max="1.5" step="0.05" value={clip.volume} onInput={(e) => editClip(clip.id, 'Change volume', (c) => { c.volume = Number(e.currentTarget.value); }, 'cv')} /></label>
    <div class="two"><Num label="Fade in" suffix="s" digits={2} step={0.1} min={0} value={clip.fadeIn / fps} onChange={(v) => editClip(clip.id, 'Fade in', (c) => { c.fadeIn = Math.round(v * fps); }, 'ci')} /><Num label="Fade out" suffix="s" digits={2} step={0.1} min={0} value={clip.fadeOut / fps} onChange={(v) => editClip(clip.id, 'Fade out', (c) => { c.fadeOut = Math.round(v * fps); }, 'co')} /></div>
    <Check label="Repeat to fill its length" value={clip.loop} onChange={(v) => editClip(clip.id, 'Loop', (c) => { c.loop = v; })} />
    <Check label="Play over the whole film" hint="Not tied to this scene" value={!clip.sceneId} onChange={(v) => editClip(clip.id, 'Change scope', (c) => { c.sceneId = v ? null : s.scene.id; c.start = 0; })} />
  </section></>;
}
function Recorder({ clip }: { clip: AudioClip }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null), [seconds, setSeconds] = useState(0), current = useRef<MediaRecorder | null>(null);
  useEffect(() => { if (!rec) return; const t = setInterval(() => setSeconds((n) => n + 1), 1000); return () => clearInterval(t); }, [rec]);
  useEffect(() => () => { if (current.current?.state === 'recording') current.current.stop(); }, []);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true } }), r = new MediaRecorder(stream), parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = async () => { stream.getTracks().forEach((t) => t.stop()); setRec(null); current.current = null; try { await studio.recordLine(clip.id, new Blob(parts, { type: r.mimeType.split(';')[0] })); } catch { studio.note('The recording could not be read. Try again.', 'error'); } };
      setSeconds(0); r.start(); current.current = r; setRec(r);
    } catch { studio.note('The microphone is not available. Allow it for this page, or import a recording.', 'error'); }
  };
  return <Button icon={rec ? 'stop' : 'mic'} kind={rec ? 'danger' : 'primary'} class="full" onClick={() => (rec ? rec.stop() : void start())}>{rec ? `Stop recording (${seconds}s)` : clip.source.type === 'silent' ? 'Record this line' : 'Record it again'}</Button>;
}

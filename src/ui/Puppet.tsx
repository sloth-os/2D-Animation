import type { Draft } from 'immer';
import { useState } from 'preact/hooks';
import { sample } from '../engine/anim.ts';
import { figureAt, isBusy } from '../engine/hold.ts';
import { apply, invert, type Matrix } from '../engine/render.ts';
import { along, JOINTS, LIMB_JOINTS, LIMBS, mid, tall, type Joint, type Limb, type Point } from '../engine/rig/bones.ts';
import { LOOK_KEYS, LOOK_LIMITS, lookAt, MOODS, PLAIN, setLook, type FaceKey, type Look, type Mood } from '../engine/rig/look.ts';
import { ACTS } from '../engine/rig/move.ts';
import { boneNamed, BONES } from '../engine/rig/parts.ts';
import { GRIPS, jointOn, reachFor } from '../engine/rig/pose.ts';
import { moved } from '../engine/rig/move.ts';
import { bonesFor, under, type Puppet } from '../engine/rig/puppet.ts';
import { turnFrom, wearAt, wearFrom, yawAt, type CastSet, type WearKey } from '../engine/rig/set.ts';
import type { Layer, Project } from '../engine/types.ts';
import { Button, Check, drag, nice, Num, Select, studio, useStudio } from './common.tsx';
import { editLayer, tool } from './edit.ts';

const LABELS: Record<string, string> = { no: 'Shake head', look: 'Look round', shiver: 'Shiver' };
/** What a movement of a puppet is called. */
export const actName = (p: Project, act: string) => p.motions?.find((m) => m.id === act)?.name ?? LABELS[act] ?? nice(act);
const edit = (layer: Layer, label: string, fn: (c: Draft<Puppet>) => void, merge?: string) => editLayer(layer.id, label, (l) => { if (l.content.type === 'puppet') fn(l.content); }, merge);
const put = <T extends { frame: number }>(list: T[], item: T) => { const i = list.findIndex((x) => x.frame >= item.frame); if (i < 0) list.push(item); else if (list[i].frame === item.frame) list[i] = item; else list.splice(i, 0, item); };
const wordy = (l: Limb) => nice(l.replace(/([A-Z])/, ' $1').toLowerCase());

/** Sets part of the look so that it has arrived at the playhead. */
const face = (layer: Layer, change: Partial<Look>, label = 'Act with the face') => edit(layer, label, (c) => setLook((c.looks ??= []) as FaceKey[], Math.max(0, studio.ui.frame - layer.start), studio.project.fps, change), 'face');
const tidy = (v: number, by = 100) => Math.round(v * by) / by;

/** A square to steer two things at once, as with a joystick. */
function Pad({ label, x, y, onChange }: { label: string; x: number; y: number; onChange: (x: number, y: number) => void }) {
  const held = (v: number) => Math.max(-1, Math.min(1, v)), take = (el: SVGSVGElement, e: { clientX: number; clientY: number }) => { const b = el.getBoundingClientRect(); onChange(held(((e.clientX - b.left) / b.width) * 2.3 - 1.15), held(((e.clientY - b.top) / b.height) * 2.3 - 1.15)); };
  return <div class="pad"><span>{label}</span><svg viewBox="-1.15 -1.15 2.3 2.3" tabindex={0} role="application" aria-label={`${label}: drag, or use the arrow keys`} onDblClick={() => onChange(0, 0)} onPointerDown={(e) => { const el = e.currentTarget; el.focus(); take(el, e); drag(e, (_x, _y, m) => take(el, m)); }}
    onKeyDown={(e) => { const [a, b] = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key] ?? []; if (a === undefined) return; e.preventDefault(); e.stopPropagation(); onChange(held(tidy(x + a)), held(tidy(y + b!))); }}>
    <rect x="-1.1" y="-1.1" width="2.2" height="2.2" rx="0.25" /><path d="M-1 0h2M0 -1v2" /><circle cx={x} cy={y} r="0.17" /></svg></div>;
}
const Slide = ({ label, k, l, layer, min, max }: { label: string; k: keyof Look; l: Look; layer: Layer; min?: number; max?: number }) => <label class="field slide"><span>{label}</span><input type="range" min={min ?? LOOK_LIMITS[k][0]} max={max ?? LOOK_LIMITS[k][1]} step="0.05" value={l[k]} onInput={(e) => face(layer, { [k]: Number(e.currentTarget.value) })} /></label>;

function FacePanel({ layer, c, own }: { layer: Layer; c: Puppet; own: number }) {
  // On a figure that is mirrored, right is still right.
  const s = studio, l = lookAt(c.looks ?? [], own, false), side = sample(layer.transform.scaleX, s.ui.frame) < 0 ? -1 : 1;
  const mark = () => { edit(layer, 'Mark the face', (x) => { const J = x.rig.joints, m = mid(J.neck, J.head, 0.5), d = tall(x.rig) * 0.045, high = Math.max(8, Math.hypot(J.head[0] - J.neck[0], J.head[1] - J.neck[1]) * 0.55); x.rig.face = { at: [...m] as Point, size: [high, high], nose: [m[0], m[1] + high * 0.25] }; if (!x.rig.eyes.length) x.rig.eyes = [{ at: [m[0] - d, m[1]], size: d * 0.6 }, { at: [m[0] + d, m[1]], size: d * 0.6 }]; if (!x.rig.mouth) x.rig.mouth = { at: [m[0], m[1] + high * 0.55], size: high * 0.6 }; }); s.set({ fixing: layer.id, weights: null }); };
  // Figures from before faces were known have not been looked at yet.
  const seek = async () => { const r = await tool('adjust_rig', { scene: s.scene.id, layer: layer.id, find_face: true }); if (r && typeof r.face !== 'string') s.note('Its face was found. Steer the head and the eyes with the two squares.'); else if (r) s.note('No face was found. If both eyes can be seen, mark them.'); };
  if (!c.rig.face) return <section><h3>Face</h3>{c.rig.face === undefined ? <><p class="hint">If both eyes can be seen, the head can turn and the face can act.</p><Button onClick={() => void seek()}>Find the face</Button></> : <><p class="hint">No face was found. If both eyes can be seen, mark them, and the head can turn.</p><Button onClick={mark}>Mark the face</Button></>}</section>;
  const mood = (m: Mood) => face(layer, { ...PLAIN, turn: l.turn, nod: l.nod, x: l.x, y: l.y, ...MOODS[m] }, `Look: ${m}`), is = (m: Mood) => LOOK_KEYS.every((k) => ['turn', 'nod', 'x', 'y'].includes(k) || Math.abs(l[k] - ((MOODS[m] as Partial<Look>)[k] ?? PLAIN[k])) < 0.02);
  return <section><h3>Face <small>as it is at the playhead</small></h3>
    <div class="two pads"><Pad label="Turn the head" x={(l.turn / 40) * side} y={l.nod / 30} onChange={(x, y) => face(layer, { turn: Math.round(x * 40 * side), nod: Math.round(y * 30) })} /><Pad label="Eyes" x={l.x * side} y={l.y} onChange={(x, y) => face(layer, { x: tidy(x * side), y: tidy(y) })} /></div>
    <div class="chips pick">{(Object.keys(MOODS) as Mood[]).map((m) => <button type="button" key={m} class={is(m) ? 'on' : ''} aria-pressed={is(m)} onClick={() => mood(m)}>{nice(m)}</button>)}</div>
    <div class="two"><Slide label="Lids" k="lids" l={l} layer={layer} /><Slide label="Brows" k="brows" l={l} layer={layer} /><Slide label="Sorrow to anger" k="frown" l={l} layer={layer} /><Slide label="Smile" k="smile" l={l} layer={layer} /><Slide label="Mouth" k="open" l={l} layer={layer} /></div>
    {!!c.looks?.length && <div class="row-buttons"><Button onClick={() => edit(layer, 'Clear the face', (x) => { delete x.looks; })}>Clear the face</Button></div>}
  </section>;
}

const TAIL = 'Hanging part ', boneName = (b: string) => (b.startsWith('tail') ? TAIL + (Number(b.slice(4)) + 1) : nice(b.replace(/([A-Z])/, ' $1').toLowerCase()));
function WeightsPanel({ layer, c }: { layer: Layer; c: Puppet }) {
  const s = studio, w = s.ui.weights, bones = [...BONES.filter((b) => c.rig.kind === 'figure' || BONES.indexOf(b) < 3), ...c.rig.tails.map((_, i) => `tail${i}`)], set = (o: Partial<NonNullable<typeof w>>) => s.set({ weights: { ...w!, ...o } });
  return <section><h3>Weights</h3>
    <Check label="Paint weights" hint="Warm places follow the bone, cold ones do not. Go to a moment where it bends badly, and paint there" value={!!w} onChange={(v) => s.set({ weights: v ? { bone: 'head', way: 'more', size: Math.round(tall(c.rig) * 0.06), strength: 0.5 } : null, fixing: null })} />
    {w && <><Select label="Bone" value={boneNamed(w.bone) < 0 ? 'head' : w.bone} options={bones.map((b) => ({ id: b as string, name: boneName(b) }))} onChange={(v) => set({ bone: v })} />
      <div class="chips">{([['more', 'Follow more'], ['less', 'Follow less'], ['even', 'Smooth']] as const).map(([id, name]) => <button type="button" key={id} class={w.way === id ? 'on' : ''} aria-pressed={w.way === id} onClick={() => set({ way: id })}>{name}</button>)}</div>
      <div class="two"><Num label="Brush size" value={w.size} min={1} max={4000} step={5} onChange={(v) => set({ size: v })} /><Num label="Strength" value={w.strength} min={0.05} max={1} step={0.05} digits={2} onChange={(v) => set({ strength: v })} /></div></>}
    {!!c.rig.dabs?.length && <div class="row-buttons"><Button onClick={() => edit(layer, 'Clear weights', (x) => { delete x.rig.dabs; })}>Forget the painting</Button></div>}
  </section>;
}

const FACES: [number, string][] = [[0, 'Front'], [-45, 'Half left'], [-90, 'Left'], [-135, 'Half away, left'], [180, 'Away'], [135, 'Half away, right'], [90, 'Right'], [45, 'Half right']];
/** What a figure from a character set shows of itself from the playhead on. */
function SetPanel({ layer, c, set, own }: { layer: Layer; c: Puppet; set: CastSet; own: number }) {
  const yaw = Math.round(yawAt(c.turns ?? [], own)), now = wearAt(c.wears ?? [], own), fps = studio.project.fps, names = (kind: 'head' | 'hand') => [...new Set(set.pieces.filter((q) => q.for === kind).map((q) => q.name))], poses = [...new Set(set.views.flatMap((v) => v.pose ?? []))];
  const turn = (to: number, over: number, merge?: string) => edit(layer, 'Turn round', (x) => turnFrom(x, own, to, over), merge), wear = (label: string, change: Partial<WearKey>, over = 0, merge?: string) => edit(layer, label, (x) => wearFrom(x, own, change, over), merge), pick = (all: string[], drawn = false) => [{ id: '', name: 'The act picks' }, ...(drawn ? [{ id: 'drawn', name: 'As drawn' }] : []), ...all.map((n) => ({ id: n, name: nice(n) }))];
  return <section><h3>How it is seen <small>from the playhead on</small></h3>
    <div class="chips pick">{FACES.map(([to, name]) => <button type="button" key={to} class={yaw === to ? 'on' : ''} aria-pressed={yaw === to} onClick={() => turn(to, Math.round(fps * 0.35))}>{name}</button>)}</div>
    <label class="field slide"><span>Turn it by hand</span><input type="range" min={-180} max={180} step={5} value={yaw} onInput={(e) => turn(Number(e.currentTarget.value), 0, 'set-turn')} /></label>
    {poses.length > 0 && <div class="chips">{[null, ...poses].map((q) => <button type="button" key={q} class={now.pose === q ? 'on' : ''} aria-pressed={now.pose === q} onClick={() => wear('Change the pose', { pose: q })}>{q ? nice(q) : 'Standing'}</button>)}</div>}
    {names('head').length > 0 && <div class="two"><Select label="Head" value={now.head ?? ''} options={pick(names('head'))} onChange={(v) => wear('Change the head', { head: v || null })} /><label class="field slide"><span>Head against the body</span><input type="range" min={-90} max={90} step={5} value={Math.round(now.turn)} onInput={(e) => wear('Turn the head', { turn: Number(e.currentTarget.value) }, 0, 'set-head')} /></label></div>}
    {names('hand').length > 0 && <div class="two"><Select label="Its left hand" value={now.left ?? ''} options={pick(names('hand'), true)} onChange={(v) => wear('Change a hand', { left: v || null })} /><Select label="Its right hand" value={now.right ?? ''} options={pick(names('hand'), true)} onChange={(v) => wear('Change a hand', { right: v || null })} /></div>}
    {((c.turns?.length ?? 0) > 1 || (c.wears?.length ?? 0) > 1) && <div class="row-buttons"><Button onClick={() => edit(layer, 'Clear turns and heads', (x) => { x.turns = x.turns?.slice(0, 1); x.wears = x.wears?.slice(0, 1).filter((w) => w.frame === 0); })}>Clear turns, heads and hands</Button></div>}
  </section>;
}

/** Turns a picture into a puppet. */
export function BringToLife({ layer }: { layer: Layer }) {
  const [busy, setBusy] = useState(false);
  const go = async (figure?: number) => {
    setBusy(true); const r = await tool('rig_picture', { scene: studio.scene.id, layer: layer.id, ...(figure && { figure }) }); setBusy(false); if (!r) return; const all: number = r.figures_in_the_drawing ?? 1;
    const said = r.kind === 'thing' ? 'No arms and legs were found, so it bends as one piece.' : r.sure < 0.3 ? 'It moves. The joints were hard to find, so look them over with “Fix the skeleton”.' : r.face?.x === undefined ? 'It moves. Pick what it does on the right, or drag its hands.' : 'It moves, and its face was found. Pick what it does on the right, or drag its hands and its nose.';
    // A sheet with several figures: one was taken, and the next is one press away.
    studio.note(all > 1 ? `${said} The drawing holds ${all} figures, and this is number ${r.took}.` : said, 'info', all > 1 ? { label: 'Take the next one', run: () => { editLayer(layer.id, 'Back to the sheet', (l) => { l.content = structuredClone(layer.content) as Draft<Layer>['content']; l.transform = structuredClone(layer.transform); }); void go((r.took % all) + 1); } } : { label: 'Undo', run: () => studio.store.undo() });
  };
  return <Button icon="crew" kind="primary" disabled={busy} tip="Find the skeleton of the drawn figure, so that it can move" onClick={() => void go()}>{busy ? 'Finding the joints…' : 'Bring to life'}</Button>;
}

export function PuppetPanel({ layer, c }: { layer: Layer; c: Puppet }) {
  const s = useStudio(), p = s.project, f = s.ui.frame, own = Math.max(0, f - layer.start), at = [...c.acts].reverse().find((a) => a.frame <= own) ?? c.acts[0], [from, setFrom] = useState(''), [busy, setBusy] = useState(false), [span, setSpan] = useState<[number, number]>([0, 0]), fixing = s.ui.fixing === layer.id, set = c.set ? p.sets?.find((q) => q.id === c.set) : undefined;
  const act = (id: string) => edit(layer, `Act: ${actName(p, id)}`, (x) => put(x.acts, { frame: own, act: id, strength: 1, speed: 1 })), tune = (key: 'strength' | 'speed', v: number) => edit(layer, `Change ${key}`, (x) => { const a = [...x.acts].reverse().find((q) => q.frame <= own); if (a) a[key] = v; }, `pup-${key}`);
  const sources = p.assets.filter((a) => a.kind !== 'audio' && a.id !== c.assetId), chosen = sources.find((a) => a.id === from) ?? sources.find((a) => a.kind === 'video') ?? sources[0], acts = c.rig.kind === 'thing' ? (['still', 'breathe', 'sway', 'float', 'hop', 'shiver', 'nod', 'bow', 'dance'] as const) : ACTS;
  // Up to 30 seconds are read, from the moment that is set.
  const long = chosen?.seconds ?? 0, first = Math.min(span[0], Math.max(0, long - 0.3)), last = Math.min(long, first + 30, span[1] > first ? span[1] : Infinity);
  const copy = async () => { if (!chosen) return; setBusy(true); const r = await tool('copy_motion', { asset: chosen.id, ...(chosen.kind === 'video' && { from: first, to: last }) }); setBusy(false); if (r) { act(r.movement); s.note(`“${r.name}” is copied, ${r.seconds} s long. Every puppet can do it.`); } };
  const across = () => { const x = sample(layer.transform.x, f), to = x < p.width / 2 ? p.width * 0.78 : p.width * 0.22; void tool('direct_puppet', { scene: s.scene.id, layer: layer.id, replace: false, cues: [{ at: f / p.fps, act: at?.act === 'run' ? 'run' : 'walk', move_to_x: Math.round(to) }] }); };
  const blinks = () => edit(layer, c.rig.eyes.length ? 'No blinking' : 'Mark the eyes', (x) => { const J = x.rig.joints, m = mid(J.neck, J.head, 0.5), d = tall(x.rig) * 0.045; x.rig.eyes = x.rig.eyes.length ? [] : [{ at: [m[0] - d, m[1]], size: d * 0.6 }, { at: [m[0] + d, m[1]], size: d * 0.6 }]; });
  const speaks = (id: string) => { edit(layer, 'Change the voice', (x) => { if (id) x.characterId = id; else delete x.characterId; if (id && !x.rig.mouth) x.rig.mouth = { at: mid(x.rig.joints.neck, x.rig.joints.head, 0.25), size: tall(x.rig) * 0.06 }; }); if (id && !c.rig.mouth && !set) s.set({ fixing: layer.id }); };
  const place = (l: Limb) => (c.rig.still.includes(l) ? 'still' : c.rig.behind.includes(l) ? 'behind' : 'front');
  return <>
    <section><h3>What it does <small>from the playhead on</small></h3>
      <div class="chips pick">{[...acts, ...(p.motions ?? []).map((m) => m.id)].map((a) => <button type="button" key={a} class={a === at?.act ? 'on' : ''} aria-pressed={a === at?.act} onClick={() => act(a)}>{actName(p, a)}</button>)}</div>
      {at && <div class="two"><Num label="Strength" value={at.strength} step={0.1} min={0} max={3} digits={2} onChange={(v) => tune('strength', v)} /><Num label="Speed" value={at.speed} step={0.1} min={0} max={8} digits={2} onChange={(v) => tune('speed', v)} /></div>}
      <div class="row-buttons">{c.rig.kind === 'figure' && <Button onClick={across}>Walk across</Button>}{c.acts.length > 1 && <Button onClick={() => edit(layer, 'Clear acting', (x) => { x.acts = x.acts.slice(0, 1); })}>Clear acts</Button>}</div>
      <div class="two"><Num label="Own life" value={c.life} step={0.25} min={0} max={2} digits={2} onChange={(v) => edit(layer, 'Change own life', (x) => { x.life = v; }, 'pup-life')} /><Select label="New drawing" value={String(c.hold)} options={[{ id: '1', name: 'Every frame' }, { id: '2', name: 'Every 2 frames' }, { id: '3', name: 'Every 3 frames' }, ...(c.hold > 3 ? [{ id: String(c.hold), name: `Every ${c.hold} frames` }] : [])]} onChange={(v) => edit(layer, 'Change drawings a second', (x) => { x.hold = Number(v); })} /></div>
    </section>
    {set ? <SetPanel layer={layer} c={c} set={set} own={own} /> : <><section><h3>Pose</h3><p class="hint">{c.poses.length ? `${c.poses.length} ${c.poses.length === 1 ? 'pose' : 'poses'}. Go to another moment and drag again: it moves smoothly from one to the next.` : 'Drag a hand, a foot, the head or the hips on the stage.'}</p>
      {c.poses.length > 0 && <div class="row-buttons"><Button onClick={() => edit(layer, 'Let go', (x) => put(x.poses, { frame: own, ease: 'inOut', turns: {} }))} tip="From here on it does only what it acts">Let go here</Button><Button onClick={() => edit(layer, 'Clear poses', (x) => { x.poses = []; })}>Clear poses</Button></div>}</section>
    <FacePanel layer={layer} c={c} own={own} /></>}
    <section><h3>Copy a movement</h3>{sources.length ? <><Select label="From" value={chosen?.id ?? ''} options={sources.map((a) => ({ id: a.id, name: `${a.name}${a.kind === 'image' ? ' (one pose)' : ''}` }))} onChange={(v) => { setFrom(v); setSpan([0, 0]); }} />{chosen?.kind === 'video' && <div class="two"><Num label="From second" value={first} step={0.5} min={0} max={long} digits={2} onChange={(v) => setSpan([v, span[1]])} /><Num label="To second" value={last} step={0.5} min={0} max={long} digits={2} onChange={(v) => setSpan([span[0], v])} /></div>}<Button disabled={busy} onClick={() => void copy()}>{busy ? 'Watching…' : chosen?.kind === 'image' ? 'Copy the pose' : 'Copy the movement'}</Button></> : null}<p class="hint">{sources.length ? 'It is read on this device. Best is one whole person, head to feet, with a still camera.' : 'Import a video of a person moving, then copy it here.'}</p></section>
    {set ? <section><h3>Voice</h3><Select label="Speaks the lines of" value={c.characterId ?? ''} options={[{ id: '', name: 'Nobody' }, ...p.characters.map((x) => ({ id: x.id, name: x.name }))]} onChange={speaks} /></section> : <><section><h3>Skeleton</h3>
      <Check label="Fix the skeleton" hint="Shows the drawing as it is, with its joints to drag" value={fixing} onChange={(v) => s.set({ fixing: v ? layer.id : null, weights: null })} />
      {c.rig.kind === 'figure' && <div class="two">{LIMBS.map((l) => <Select key={l} label={wordy(l)} value={place(l)} options={{ front: 'In front', behind: 'Behind', still: 'Does not move' }} onChange={(v) => edit(layer, `Change ${wordy(l).toLowerCase()}`, (x) => { x.rig.behind = x.rig.behind.filter((q) => q !== l); x.rig.still = x.rig.still.filter((q) => q !== l); if (v === 'behind') x.rig.behind.push(l); if (v === 'still') x.rig.still.push(l); })} />)}</div>}
      <Check label="Blinks" hint="Put the two rings on its eyes" value={c.rig.eyes.length > 0} onChange={() => { if (!c.rig.eyes.length) s.set({ fixing: layer.id }); blinks(); }} />
      <Select label="Speaks the lines of" value={c.characterId ?? ''} options={[{ id: '', name: 'Nobody' }, ...p.characters.map((x) => ({ id: x.id, name: x.name }))]} onChange={speaks} />
      <Button onClick={() => { s.set({ fixing: null, weights: null }); editLayer(layer.id, 'Back to a picture', (l) => { if (l.content.type === 'puppet') l.content = { type: 'image', assetId: l.content.assetId, width: l.content.width, height: l.content.height }; }); }}>Back to a still picture</Button>
    </section>
    <WeightsPanel layer={layer} c={c} /></>}</>;
}

/** Joints on the stage: to pose the figure at this moment, or to put its skeleton right. */
export function PuppetHandles({ layer, c, matrix, scale, at }: { layer: Layer; c: Puppet; matrix: Matrix; scale: number; at: (e: { clientX: number; clientY: number }) => [number, number] }) {
  const s = studio, own = Math.max(0, s.ui.frame - layer.start), [w, h] = c.rig.size, kx = c.width / w, ky = c.height / h, back = invert(matrix), fixing = s.ui.fixing === layer.id, motions = s.project.motions ?? [];
  const show = (q: Point): Point => apply(matrix, q[0] * kx - c.width / 2, q[1] * ky - c.height / 2), read = (e: { clientX: number; clientY: number }): Point => { const [x, y] = apply(back, ...at(e)); return [(x + c.width / 2) / kx, (y + c.height / 2) / ky]; };
  const held = (q: Point): Point => [Math.round(Math.max(0, Math.min(w, q[0])) * 10) / 10, Math.round(Math.max(0, Math.min(h, q[1])) * 10) / 10], shown = c.rig.kind === 'thing' ? (['head', 'neck', 'hips'] as Joint[]) : JOINTS.filter((j) => { const l = LIMBS.find((x) => LIMB_JOINTS[x].includes(j)); return !l || !c.rig.still.includes(l); });
  // The handle keeps its distance to the pointer, so that taking it moves nothing.
  const grab = (e: PointerEvent, from: Point, to: (q: Point) => void) => { e.stopPropagation(); const a = read(e), off: Point = [from[0] - a[0], from[1] - a[1]]; drag(e, (_x, _y, m) => { const q = read(m); to([q[0] + off[0], q[1] + off[1]]); }); };
  const dot = (key: string, q: Point, r: number, cls: string, name: string, down: (e: PointerEvent) => void) => { const [x, y] = show(q); return <circle key={key} class={`handle joint ${cls}`} cx={x} cy={y} r={r / scale} stroke-width={1.6 / scale} onPointerDown={down}><title>{name}</title></circle>; };
  const [tip, setTip] = useState<[number, number] | null>(null), brush = s.ui.weights; if (brush) {
    // A stroke is painted on the bent figure, and kept where it lies on the drawing.
    const place = (e: { clientX: number; clientY: number }, only?: string) => { const order = s.puppetParts(s.layer ?? layer); return order && under(order, ...read(e), only); }, wide = Math.hypot(matrix[0], matrix[1]) * kx * brush.size;
    const start = (e: PointerEvent) => { const hit = place(e); if (!hit) { s.note('Paint on the figure.'); return; } let first = true, last = hit.at; const add = (q: Point) => { edit(layer, 'Paint weights', (x) => { const all = (x.rig.dabs ??= []); if (first) all.push({ bone: brush.bone, part: hit.part, way: brush.way, points: [held(q)], size: brush.size, strength: brush.strength }); else all.at(-1)!.points.push(held(q)); }, first ? undefined : 'dab'); first = false; }; add(last); drag(e, (_x, _y, m) => { const [x, y] = at(m); setTip([x, y]); const next = place(m, hit.part); if (next?.part === hit.part && Math.hypot(next.at[0] - last[0], next.at[1] - last[1]) > brush.size * 0.25) { last = next.at; add(last); } }); };
    return <g class="puppet painting"><rect class="paint" x={0} y={0} width={s.project.width} height={s.project.height} onPointerDown={start} onPointerMove={(e) => setTip(at(e))} onPointerLeave={() => setTip(null)} />{tip && <circle class="brush" cx={tip[0]} cy={tip[1]} r={Math.max(2 / scale, wide)} stroke-width={1.4 / scale} />}</g>;
  }
  const line = (key: string, a: Point, b: Point) => { const [x1, y1] = show(a), [x2, y2] = show(b); return <line key={key} class="bone" x1={x1} y1={y1} x2={x2} y2={y2} stroke-width={2.4 / scale} />; };
  const bones = fixing ? null : isBusy(s.scene, layer, s.ui.frame) ? figureAt(s.project, s.scene, layer, s.ui.frame).bones : bonesFor(c, own, s.project.fps, motions), place = (j: Joint) => (bones ? jointOn(c.rig, bones, j) : c.rig.joints[j]), limbs = c.rig.kind === 'thing' ? [] : LIMBS.filter((l) => !c.rig.still.includes(l));
  return <g class={`puppet ${fixing ? 'fixing' : ''}`}>
    {fixing && <>{line('trunk', c.rig.joints.hips, c.rig.joints.neck)}{line('head', c.rig.joints.neck, c.rig.joints.head)}{limbs.map((l) => { const [a, b, d] = LIMB_JOINTS[l].map((j) => c.rig.joints[j]); return <g key={l}>{line('a', a, b)}{line('b', b, d)}</g>; })}{c.rig.tails.map((t, i) => <g key={i}>{line('t', t.base, t.tip)}{dot('tip', t.tip, 5, 'tail', 'Tip of a hanging part', (e) => grab(e, t.tip, (q) => edit(layer, 'Move a tip', (x) => { x.rig.tails[i].tip = held(q); }, 'rig')))}</g>)}</>}
    {shown.filter((j) => fixing || (j in GRIPS && !/Elbow|Knee|neck/.test(j) && (c.rig.kind === 'figure' || j !== 'hips'))).map((j) => dot(j, place(j), fixing ? 6 : 7, fixing ? '' : 'grip', nice(j.replace(/([A-Z])/, ' $1').toLowerCase()), (e) => grab(e, place(j), (q) => edit(layer, fixing ? 'Fix the skeleton' : 'Pose', (x) => { if (fixing) { x.rig.joints[j] = held(q); x.rig.sure = 1; } else put(x.poses, reachFor(x as Puppet, own, studio.project.fps, motions, j, q) as Draft<Puppet['poses'][number]>); }, fixing ? 'rig' : 'pose'))))}
    {fixing && c.rig.eyes.map((eye, i) => { const [x, y] = show(eye.at), r = Math.abs(show(along(eye.at, Math.PI / 2, eye.size))[0] - x); return <circle key={`eye${i}`} class="handle eye" cx={x} cy={y} r={Math.max(r, 5 / scale)} stroke-width={2.4 / scale} onPointerDown={(e) => { if (e.shiftKey) { e.stopPropagation(); drag(e, (_x, _y, m) => { const q = read(m); edit(layer, 'Size of an eye', (x2) => { for (const o of x2.rig.eyes) o.size = Math.max(1, Math.round(Math.hypot(q[0] - eye.at[0], q[1] - eye.at[1]) * 10) / 10); }, 'rig'); }); } else grab(e, eye.at, (q) => edit(layer, 'Move an eye', (x2) => { x2.rig.eyes[i].at = held(q); }, 'rig')); }}><title>Eye: drag it, or hold Shift and drag to size it</title></circle>; })}
    {fixing && c.rig.face && (() => { const f = c.rig.face, ring = Array.from({ length: 40 }, (_, i) => show([f.at[0] + Math.cos((i / 20) * Math.PI) * f.size[0], f.at[1] + Math.sin((i / 20) * Math.PI) * f.size[1]]).join(',')).join(' '), size = (i: 0 | 1) => (q: Point) => edit(layer, 'Size of the head', (x) => { if (x.rig.face) x.rig.face.size[i] = Math.max(4, Math.round(Math.abs(q[i] - f.at[i]) * 10) / 10); }, 'rig');
      return <><polygon class="ring" points={ring} stroke-width={2 / scale} />{dot('face', f.at, 6, 'face', 'Middle of the head', (e) => grab(e, f.at, (q) => edit(layer, 'Move the head', (x) => { if (x.rig.face) x.rig.face.at = held(q); }, 'rig')))}{([[0, [f.at[0] + f.size[0], f.at[1]], 'Width of the head'], [1, [f.at[0], f.at[1] + f.size[1]], 'Height of the head']] as [0 | 1, Point, string][]).map(([i, q, name]) => dot(name, q, 5, 'face', name, (e) => grab(e, q, size(i))))}{dot('nose', f.nose, 6, 'nose', 'Tip of the nose', (e) => grab(e, f.nose, (q) => edit(layer, 'Move the nose', (x) => { if (x.rig.face) x.rig.face.nose = held(q); }, 'rig')))}</>; })()}
    {!fixing && c.rig.face && bones && (() => { const f = c.rig.face, l = lookAt(c.looks ?? [], own, false), b = moved(bones[2], f.nose), way = f.size[0] * Math.hypot(matrix[0], matrix[1]) * kx, flip = Math.sign(matrix[0] * matrix[3] - matrix[1] * matrix[2]) || 1, q: Point = [b[0] + Math.sin((l.turn * Math.PI) / 180) * f.size[0] * 0.62, b[1] + Math.sin((l.nod * Math.PI) / 180) * f.size[1] * 0.62];
      return dot('turn', q, 7, 'nose', 'Turn the head: drag the nose', (e) => { e.stopPropagation(); drag(e, (dx, dy) => face(layer, { turn: Math.round(Math.max(-40, Math.min(40, l.turn + (dx / scale / way) * 70 * flip))), nod: Math.round(Math.max(-30, Math.min(30, l.nod + (dy / scale / way) * 60))) }, 'Turn the head')); }); })()}
    {fixing && c.rig.mouth && dot('mouth', c.rig.mouth.at, 6, 'mouth', 'Mouth', (e) => grab(e, c.rig.mouth!.at, (q) => edit(layer, 'Move the mouth', (x) => { if (x.rig.mouth) x.rig.mouth.at = held(q); }, 'rig')))}
  </g>;
}

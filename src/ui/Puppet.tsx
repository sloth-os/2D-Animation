import type { Draft } from 'immer';
import { useState } from 'preact/hooks';
import { sample } from '../engine/anim.ts';
import { apply, invert, type Matrix } from '../engine/render.ts';
import { along, JOINTS, LIMB_JOINTS, LIMBS, mid, tall, type Joint, type Limb, type Point } from '../engine/rig/bones.ts';
import { ACTS } from '../engine/rig/move.ts';
import { GRIPS, jointOn, reachFor } from '../engine/rig/pose.ts';
import { bonesFor, type Puppet } from '../engine/rig/puppet.ts';
import type { Layer, Project } from '../engine/types.ts';
import { Button, Check, drag, nice, Num, Select, studio, useStudio } from './common.tsx';
import { editLayer, tool } from './edit.ts';

const LABELS: Record<string, string> = { no: 'Shake head', look: 'Look round', shiver: 'Shiver' };
/** What a movement of a puppet is called. */
export const actName = (p: Project, act: string) => p.motions?.find((m) => m.id === act)?.name ?? LABELS[act] ?? nice(act);
const edit = (layer: Layer, label: string, fn: (c: Draft<Puppet>) => void, merge?: string) => editLayer(layer.id, label, (l) => { if (l.content.type === 'puppet') fn(l.content); }, merge);
const put = <T extends { frame: number }>(list: T[], item: T) => { const i = list.findIndex((x) => x.frame >= item.frame); if (i < 0) list.push(item); else if (list[i].frame === item.frame) list[i] = item; else list.splice(i, 0, item); };
const wordy = (l: Limb) => nice(l.replace(/([A-Z])/, ' $1').toLowerCase());

/** Turns a picture into a puppet. */
export function BringToLife({ layer }: { layer: Layer }) {
  const [busy, setBusy] = useState(false);
  const go = async (figure?: number) => {
    setBusy(true); const r = await tool('rig_picture', { scene: studio.scene.id, layer: layer.id, ...(figure && { figure }) }); setBusy(false); if (!r) return; const all: number = r.figures_in_the_drawing ?? 1;
    const said = r.kind === 'thing' ? 'No arms and legs were found, so it bends as one piece.' : r.sure < 0.3 ? 'It moves. The joints were hard to find, so look them over with “Fix the skeleton”.' : 'It moves. Pick what it does on the right, or drag its hands.';
    // A sheet with several figures: one was taken, and the next is one press away.
    studio.note(all > 1 ? `${said} The drawing holds ${all} figures, and this is number ${r.took}.` : said, 'info', all > 1 ? { label: 'Take the next one', run: () => { editLayer(layer.id, 'Back to the sheet', (l) => { l.content = structuredClone(layer.content) as Draft<Layer>['content']; l.transform = structuredClone(layer.transform); }); void go((r.took % all) + 1); } } : { label: 'Undo', run: () => studio.store.undo() });
  };
  return <Button icon="crew" kind="primary" disabled={busy} tip="Find the skeleton of the drawn figure, so that it can move" onClick={() => void go()}>{busy ? 'Finding the joints…' : 'Bring to life'}</Button>;
}

export function PuppetPanel({ layer, c }: { layer: Layer; c: Puppet }) {
  const s = useStudio(), p = s.project, f = s.ui.frame, own = Math.max(0, f - layer.start), at = [...c.acts].reverse().find((a) => a.frame <= own) ?? c.acts[0], [from, setFrom] = useState(''), [busy, setBusy] = useState(false), [span, setSpan] = useState<[number, number]>([0, 0]), fixing = s.ui.fixing === layer.id;
  const act = (id: string) => edit(layer, `Act: ${actName(p, id)}`, (x) => put(x.acts, { frame: own, act: id, strength: 1, speed: 1 })), tune = (key: 'strength' | 'speed', v: number) => edit(layer, `Change ${key}`, (x) => { const a = [...x.acts].reverse().find((q) => q.frame <= own); if (a) a[key] = v; }, `pup-${key}`);
  const sources = p.assets.filter((a) => a.kind !== 'audio' && a.id !== c.assetId), chosen = sources.find((a) => a.id === from) ?? sources.find((a) => a.kind === 'video') ?? sources[0], acts = c.rig.kind === 'thing' ? (['still', 'breathe', 'sway', 'float', 'hop', 'shiver', 'nod', 'bow', 'dance'] as const) : ACTS;
  // Up to 30 seconds are read, from the moment that is set.
  const long = chosen?.seconds ?? 0, first = Math.min(span[0], Math.max(0, long - 0.3)), last = Math.min(long, first + 30, span[1] > first ? span[1] : Infinity);
  const copy = async () => { if (!chosen) return; setBusy(true); const r = await tool('copy_motion', { asset: chosen.id, ...(chosen.kind === 'video' && { from: first, to: last }) }); setBusy(false); if (r) { act(r.movement); s.note(`“${r.name}” is copied, ${r.seconds} s long. Every puppet can do it.`); } };
  const across = () => { const x = sample(layer.transform.x, f), to = x < p.width / 2 ? p.width * 0.78 : p.width * 0.22; void tool('direct_puppet', { scene: s.scene.id, layer: layer.id, replace: false, cues: [{ at: f / p.fps, act: at?.act === 'run' ? 'run' : 'walk', move_to_x: Math.round(to) }] }); };
  const blinks = () => edit(layer, c.rig.eyes.length ? 'No blinking' : 'Mark the eyes', (x) => { const J = x.rig.joints, m = mid(J.neck, J.head, 0.5), d = tall(x.rig) * 0.045; x.rig.eyes = x.rig.eyes.length ? [] : [{ at: [m[0] - d, m[1]], size: d * 0.6 }, { at: [m[0] + d, m[1]], size: d * 0.6 }]; });
  const speaks = (id: string) => { edit(layer, 'Change the voice', (x) => { if (id) x.characterId = id; else delete x.characterId; if (id && !x.rig.mouth) x.rig.mouth = { at: mid(x.rig.joints.neck, x.rig.joints.head, 0.25), size: tall(x.rig) * 0.06 }; }); if (id && !c.rig.mouth) s.set({ fixing: layer.id }); };
  const place = (l: Limb) => (c.rig.still.includes(l) ? 'still' : c.rig.behind.includes(l) ? 'behind' : 'front');
  return <>
    <section><h3>What it does <small>from the playhead on</small></h3>
      <div class="chips pick">{[...acts, ...(p.motions ?? []).map((m) => m.id)].map((a) => <button type="button" key={a} class={a === at?.act ? 'on' : ''} aria-pressed={a === at?.act} onClick={() => act(a)}>{actName(p, a)}</button>)}</div>
      {at && <div class="two"><Num label="Strength" value={at.strength} step={0.1} min={0} max={3} digits={2} onChange={(v) => tune('strength', v)} /><Num label="Speed" value={at.speed} step={0.1} min={0} max={8} digits={2} onChange={(v) => tune('speed', v)} /></div>}
      <div class="row-buttons">{c.rig.kind === 'figure' && <Button onClick={across}>Walk across</Button>}{c.acts.length > 1 && <Button onClick={() => edit(layer, 'Clear acting', (x) => { x.acts = x.acts.slice(0, 1); })}>Clear acts</Button>}</div>
      <div class="two"><Num label="Own life" value={c.life} step={0.25} min={0} max={2} digits={2} onChange={(v) => edit(layer, 'Change own life', (x) => { x.life = v; }, 'pup-life')} /><Select label="New drawing" value={String(c.hold)} options={[{ id: '1', name: 'Every frame' }, { id: '2', name: 'Every 2 frames' }, { id: '3', name: 'Every 3 frames' }, ...(c.hold > 3 ? [{ id: String(c.hold), name: `Every ${c.hold} frames` }] : [])]} onChange={(v) => edit(layer, 'Change drawings a second', (x) => { x.hold = Number(v); })} /></div>
    </section>
    <section><h3>Pose</h3><p class="hint">{c.poses.length ? `${c.poses.length} ${c.poses.length === 1 ? 'pose' : 'poses'}. Go to another moment and drag again: it moves smoothly from one to the next.` : 'Drag a hand, a foot, the head or the hips on the stage.'}</p>
      {c.poses.length > 0 && <div class="row-buttons"><Button onClick={() => edit(layer, 'Let go', (x) => put(x.poses, { frame: own, ease: 'inOut', turns: {} }))} tip="From here on it does only what it acts">Let go here</Button><Button onClick={() => edit(layer, 'Clear poses', (x) => { x.poses = []; })}>Clear poses</Button></div>}</section>
    <section><h3>Copy a movement</h3>{sources.length ? <><Select label="From" value={chosen?.id ?? ''} options={sources.map((a) => ({ id: a.id, name: `${a.name}${a.kind === 'image' ? ' (one pose)' : ''}` }))} onChange={(v) => { setFrom(v); setSpan([0, 0]); }} />{chosen?.kind === 'video' && <div class="two"><Num label="From second" value={first} step={0.5} min={0} max={long} digits={2} onChange={(v) => setSpan([v, span[1]])} /><Num label="To second" value={last} step={0.5} min={0} max={long} digits={2} onChange={(v) => setSpan([span[0], v])} /></div>}<Button disabled={busy} onClick={() => void copy()}>{busy ? 'Watching…' : chosen?.kind === 'image' ? 'Copy the pose' : 'Copy the movement'}</Button></> : null}<p class="hint">{sources.length ? 'It is read on this device. Best is one whole person, head to feet, with a still camera.' : 'Import a video of a person moving, then copy it here.'}</p></section>
    <section><h3>Skeleton</h3>
      <Check label="Fix the skeleton" hint="Shows the drawing as it is, with its joints to drag" value={fixing} onChange={(v) => s.set({ fixing: v ? layer.id : null })} />
      {c.rig.kind === 'figure' && <div class="two">{LIMBS.map((l) => <Select key={l} label={wordy(l)} value={place(l)} options={{ front: 'In front', behind: 'Behind', still: 'Does not move' }} onChange={(v) => edit(layer, `Change ${wordy(l).toLowerCase()}`, (x) => { x.rig.behind = x.rig.behind.filter((q) => q !== l); x.rig.still = x.rig.still.filter((q) => q !== l); if (v === 'behind') x.rig.behind.push(l); if (v === 'still') x.rig.still.push(l); })} />)}</div>}
      <Check label="Blinks" hint="Put the two rings on its eyes" value={c.rig.eyes.length > 0} onChange={() => { if (!c.rig.eyes.length) s.set({ fixing: layer.id }); blinks(); }} />
      <Select label="Speaks the lines of" value={c.characterId ?? ''} options={[{ id: '', name: 'Nobody' }, ...p.characters.map((x) => ({ id: x.id, name: x.name }))]} onChange={speaks} />
      <Button onClick={() => { s.set({ fixing: null }); editLayer(layer.id, 'Back to a picture', (l) => { if (l.content.type === 'puppet') l.content = { type: 'image', assetId: l.content.assetId, width: l.content.width, height: l.content.height }; }); }}>Back to a still picture</Button>
    </section></>;
}

/** Joints on the stage: to pose the figure at this moment, or to put its skeleton right. */
export function PuppetHandles({ layer, c, matrix, scale, at }: { layer: Layer; c: Puppet; matrix: Matrix; scale: number; at: (e: { clientX: number; clientY: number }) => [number, number] }) {
  const s = studio, own = Math.max(0, s.ui.frame - layer.start), [w, h] = c.rig.size, kx = c.width / w, ky = c.height / h, back = invert(matrix), fixing = s.ui.fixing === layer.id, motions = s.project.motions ?? [];
  const show = (q: Point): Point => apply(matrix, q[0] * kx - c.width / 2, q[1] * ky - c.height / 2), read = (e: { clientX: number; clientY: number }): Point => { const [x, y] = apply(back, ...at(e)); return [(x + c.width / 2) / kx, (y + c.height / 2) / ky]; };
  const held = (q: Point): Point => [Math.round(Math.max(0, Math.min(w, q[0])) * 10) / 10, Math.round(Math.max(0, Math.min(h, q[1])) * 10) / 10], shown = c.rig.kind === 'thing' ? (['head', 'neck', 'hips'] as Joint[]) : JOINTS.filter((j) => { const l = LIMBS.find((x) => LIMB_JOINTS[x].includes(j)); return !l || !c.rig.still.includes(l); });
  // The handle keeps its distance to the pointer, so that taking it moves nothing.
  const grab = (e: PointerEvent, from: Point, to: (q: Point) => void) => { e.stopPropagation(); const a = read(e), off: Point = [from[0] - a[0], from[1] - a[1]]; drag(e, (_x, _y, m) => { const q = read(m); to([q[0] + off[0], q[1] + off[1]]); }); };
  const dot = (key: string, q: Point, r: number, cls: string, name: string, down: (e: PointerEvent) => void) => { const [x, y] = show(q); return <circle key={key} class={`handle joint ${cls}`} cx={x} cy={y} r={r / scale} stroke-width={1.6 / scale} onPointerDown={down}><title>{name}</title></circle>; };
  const line = (key: string, a: Point, b: Point) => { const [x1, y1] = show(a), [x2, y2] = show(b); return <line key={key} class="bone" x1={x1} y1={y1} x2={x2} y2={y2} stroke-width={2.4 / scale} />; };
  const bones = fixing ? null : bonesFor(c, own, s.project.fps, motions), place = (j: Joint) => (bones ? jointOn(c.rig, bones, j) : c.rig.joints[j]), limbs = c.rig.kind === 'thing' ? [] : LIMBS.filter((l) => !c.rig.still.includes(l));
  return <g class={`puppet ${fixing ? 'fixing' : ''}`}>
    {fixing && <>{line('trunk', c.rig.joints.hips, c.rig.joints.neck)}{line('head', c.rig.joints.neck, c.rig.joints.head)}{limbs.map((l) => { const [a, b, d] = LIMB_JOINTS[l].map((j) => c.rig.joints[j]); return <g key={l}>{line('a', a, b)}{line('b', b, d)}</g>; })}{c.rig.tails.map((t, i) => <g key={i}>{line('t', t.base, t.tip)}{dot('tip', t.tip, 5, 'tail', 'Tip of a hanging part', (e) => grab(e, t.tip, (q) => edit(layer, 'Move a tip', (x) => { x.rig.tails[i].tip = held(q); }, 'rig')))}</g>)}</>}
    {shown.filter((j) => fixing || (j in GRIPS && !/Elbow|Knee|neck/.test(j) && (c.rig.kind === 'figure' || j !== 'hips'))).map((j) => dot(j, place(j), fixing ? 6 : 7, fixing ? '' : 'grip', nice(j.replace(/([A-Z])/, ' $1').toLowerCase()), (e) => grab(e, place(j), (q) => edit(layer, fixing ? 'Fix the skeleton' : 'Pose', (x) => { if (fixing) { x.rig.joints[j] = held(q); x.rig.sure = 1; } else put(x.poses, reachFor(x as Puppet, own, studio.project.fps, motions, j, q) as Draft<Puppet['poses'][number]>); }, fixing ? 'rig' : 'pose'))))}
    {fixing && c.rig.eyes.map((eye, i) => { const [x, y] = show(eye.at), r = Math.abs(show(along(eye.at, Math.PI / 2, eye.size))[0] - x); return <circle key={`eye${i}`} class="handle eye" cx={x} cy={y} r={Math.max(r, 5 / scale)} stroke-width={2.4 / scale} onPointerDown={(e) => { if (e.shiftKey) { e.stopPropagation(); drag(e, (_x, _y, m) => { const q = read(m); edit(layer, 'Size of an eye', (x2) => { for (const o of x2.rig.eyes) o.size = Math.max(1, Math.round(Math.hypot(q[0] - eye.at[0], q[1] - eye.at[1]) * 10) / 10); }, 'rig'); }); } else grab(e, eye.at, (q) => edit(layer, 'Move an eye', (x2) => { x2.rig.eyes[i].at = held(q); }, 'rig')); }}><title>Eye: drag it, or hold Shift and drag to size it</title></circle>; })}
    {fixing && c.rig.mouth && dot('mouth', c.rig.mouth.at, 6, 'mouth', 'Mouth', (e) => grab(e, c.rig.mouth!.at, (q) => edit(layer, 'Move the mouth', (x) => { if (x.rig.mouth) x.rig.mouth.at = held(q); }, 'rig')))}
  </g>;
}

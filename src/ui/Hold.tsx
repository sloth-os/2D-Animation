import type { Draft } from 'immer';
import { byMouth, canHold, CARRIES, HANGS, heldAt, shortArms, type Carry, type Held } from '../engine/hold.ts';
import type { Layer } from '../engine/types.ts';
import { Button, nice, Select, studio, useStudio } from './common.tsx';
import { editLayer, tool } from './edit.ts';

const WAYS: Record<Carry, string> = { low: 'Hanging down', front: 'Before the body', out: 'Held out', high: 'Raised', mouth: 'At the mouth' }, BITES: Partial<Record<Carry, string>> = { low: 'Head low', front: 'In the mouth', out: 'Head forward', high: 'Head high' }, TURNS: Record<(typeof HANGS)[number], string> = { level: 'Stays level', swing: 'Swings', hand: 'Turns with the hand' };
/** Who has a layer in hand from the playhead on. It shows where a scene has somebody who can hold it. */
export function HoldPanel({ layer }: { layer: Layer }) {
  const s = useStudio(), f = s.ui.frame, fps = s.project.fps, who = s.scene.layers.filter((l) => canHold(l) && l.id !== layer.id); if (!who.length || (canHold(layer) && !layer.held)) return null;
  const all = layer.held?.keys ?? [], now = [...all].reverse().find((k) => k.frame <= f), by = who.find((l) => l.id === now?.by), bites = !!by && byMouth(s.project, by), short = layer.held ? shortArms(s.project, s.scene, layer) : [];
  const take = (id: string, more: Record<string, unknown> = {}) => void tool('hold_object', { scene: s.scene.id, layer: layer.id, replace: false, cues: [{ at: f / fps, by: id || 'nobody', ...(id && by?.id === id && { hand: now!.hand, way: now!.way }), ...more }] }), change = (label: string, fn: (h: Draft<Held>) => void, merge?: string) => editLayer(layer.id, label, (l) => { if (l.held) fn(l.held); }, merge);
  // It comes down where the hand is, as high as it lay.
  const putDown = () => { const h = heldAt(s.project, s.scene, layer, f); take('', h ? { to_x: Math.round(h.matrix[4]) } : {}); };
  // Whoever is too far away can walk there by itself: the one who takes it, or the one who gives it away.
  const goes = () => { const far = short[0], k = all.find((q) => q.frame === far.frame)!; void tool('hold_object', { scene: s.scene.id, layer: layer.id, replace: false, cues: [{ at: k.frame / fps, by: k.by ?? 'nobody', way: k.way, takes: Math.max(k.over / fps, 0.5), ...(k.by && k.hand === 'both' && { hand: 'both' }), ...(k.fingers && { fingers: k.fingers }), walks: k.by && s.scene.layers.find((l) => l.id === k.by)?.name === far.who ? 'taker' : 'giver' }] }); };
  return <section><h3>In a hand <small>from the playhead on</small></h3>
    <Select label="Held by" value={by?.id ?? ''} options={[{ id: '', name: 'Nobody' }, ...who.map((l) => ({ id: l.id, name: l.name }))]} onChange={(v) => (v || !by ? take(v) : putDown())} />
    {by && <><div class="chips pick">{CARRIES.filter((w) => !bites || w !== 'mouth').map((w) => <button type="button" key={w} class={w === now!.way ? 'on' : ''} aria-pressed={w === now!.way} onClick={() => take(by.id, { way: w })}>{(bites && BITES[w]) || WAYS[w]}</button>)}</div>
      <div class="two">{!bites && <Select label="Hand" value={now!.hand} options={{ left: 'Its left', right: 'Its right', both: 'Both' }} onChange={(v) => take(by.id, { hand: v })} />}<Select label="In the hand it" value={layer.held!.turn} options={TURNS} onChange={(v) => change('Turn in the hand', (h) => { h.turn = v as Held['turn']; })} /></div>
      <p class="hint">Drag it on the stage to hold it at another place. A change takes a moment, so go on a few frames to see it.</p></>}
    {short.length > 0 && <p class="hint">{`${short[0].who} is ${short[0].by} pixels short of it at ${(short[0].frame / fps).toFixed(1)} s. Move one closer, or press the button.`}</p>}
    {short.length > 0 && short[0].frame > 0 && <div class="row-buttons"><Button onClick={goes}>{`Let ${short[0].who} walk there`}</Button></div>}
    {all.length > 0 && <div class="row-buttons"><Button onClick={() => { editLayer(layer.id, 'Out of all hands', (l) => { delete l.held; }); studio.note(`${nice(layer.name)} is in nobody’s hand any more.`); }}>Out of all hands</Button></div>}
  </section>;
}

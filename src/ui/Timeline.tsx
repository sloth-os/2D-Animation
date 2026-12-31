import { outer } from '../engine/physics/scene.ts';
import { beatName } from './Fight.tsx';
import { delay } from '../engine/pieces.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { named } from '../engine/cels.ts';
import { groupOf } from '../engine/render.ts';
import { CurveEditor } from './Curves.tsx';
import { spans, timecode } from '../engine/film.ts';
import { CAMERA_PROPS, TRANSFORM_PROPS, TRANSITIONS, type Anim, type AudioClip, type Layer, type Scene } from '../engine/types.ts';
import { paint } from '../engine/motion/theme.ts';
import { actName } from './Puppet.tsx';
import { cueName } from '../engine/motion/cues.ts';
import { Button, drag, Icon, nice, studio, useStudio } from './common.tsx';
import { addScene, deleteScene, duplicateScene, editClip, editLayer, editScene, moveScene, newCel, reorder } from './edit.ts';

const HEAD = 170;
const LAYER_ICON: Record<string, string> = { drawing: 'pencil', space: 'spark', physics: 'spark', shape: 'shapes', text: 'text', image: 'image', puppet: 'crew', video: 'film', group: 'group', prop: 'image', character: 'crew', number: 'number', icon: 'spark', chart: 'chart', plot: 'curve', diagram: 'diagram', code: 'code', formula: 'formula', screen: 'screen' };

export function Timeline() {
  const s = useStudio(), p = s.project, ui = s.ui, scene = s.scene, [px, setPx] = useState(7), scroller = useRef<HTMLDivElement>(null);
  const width = Math.max(scene.duration + p.fps, 60) * px, film = spans(p), start = film[s.sceneIndex].start;
  useEffect(() => {
    // Keep the playhead in view while playing.
    const el = scroller.current; if (!el || !ui.playing) return;
    const x = ui.frame * px; if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - HEAD - 40) el.scrollLeft = Math.max(0, x - 60);
  }, [ui.frame, ui.playing, px]);
  const scrub = (e: PointerEvent) => { const el = e.currentTarget as HTMLElement, go = (x: number) => s.seek((x - el.getBoundingClientRect().left) / px); s.stop(); go(e.clientX); drag(e, (_dx, _dy, m) => go(m.clientX)); };
  const every = [1, 2, 5, 10].find((n) => n * px * p.fps / 2 >= 55) ?? 20, ticks = Array.from({ length: Math.floor(width / px / (p.fps / 2 * every)) + 1 }, (_, i) => i * (p.fps / 2) * every);
  const clips = p.audio.filter((c) => c.sceneId === scene.id || !c.sceneId);

  return <section class="timeline" aria-label="Timeline">
    <div class="transport">
      <div class="group">
        <Button icon="first" tip="First frame (Home)" onClick={() => s.seek(0)} /><Button icon="prev" tip="Back one frame (Left)" onClick={() => s.seek(ui.frame - 1)} />
        <Button icon={ui.playing ? 'pause' : 'play'} kind="primary" tip={ui.playing ? 'Pause (Space)' : 'Play this scene (Space)'} onClick={() => s.play('scene')} />
        <Button icon="next" tip="Forward one frame (Right)" onClick={() => s.seek(ui.frame + 1)} /><Button icon="last" tip="Last frame (End)" onClick={() => s.seek(scene.duration - 1)} />
        <Button icon="film" tip="Play the whole film from here (Shift+Space)" onClick={() => s.play('film')}>Film</Button>
        <Button icon="loop" tip="Loop" on={ui.loop} onClick={() => s.set({ loop: !ui.loop })} />
      </div>
      <output class="time" title="Time in the scene · frame · time in the film">{timecode(ui.frame, p.fps)} <b>{ui.frame + 1}</b>/{scene.duration} <i>{timecode(start + ui.frame, p.fps)}</i></output>
      <div class="group">
        <Button icon="key" tip="Auto key: every change sets a key at the current frame" on={ui.autoKey} onClick={() => s.set({ autoKey: !ui.autoKey })}>Auto key</Button>
        <Button icon="onion" tip="Onion skin: see the drawings before and after" on={ui.onion} onClick={() => s.set({ onion: !ui.onion })} />
        <Button icon="plus" tip="New empty drawing at this frame (N)" onClick={() => newCel(false)}>Drawing</Button><Button icon="copy" tip="Copy the drawing to this frame (Shift+N)" onClick={() => newCel(true)} />
        <Button icon="sheet" tip="Timing sheet: every drawing, frame by frame" on={ui.sheet} onClick={() => s.set({ sheet: !ui.sheet })}>Sheet</Button><Button icon="curve" tip="Curves: how everything moves between its keys" on={ui.curves} onClick={() => s.set({ curves: !ui.curves })}>Curves</Button>
        {ui.playing && s.pace > 0 && <span class={`pace ${s.pace < p.fps * 0.9 ? 'slow' : ''}`} title="Pictures shown in the last second">{Math.min(s.pace, p.fps)} of {p.fps} a second</span>}
      </div>
      <label class="zoom" title="Timeline zoom"><span class="sr">Timeline zoom</span><input type="range" min="1.5" max="24" step="0.5" value={px} onInput={(e) => setPx(Number(e.currentTarget.value))} /></label>
    </div>

    <SceneStrip />

    {ui.curves ? <CurveEditor /> : <div class="tracks" ref={scroller}>
      <div class="inner" style={{ width: `${HEAD + width}px` }}>
        <div class="row ruler"><div class="head">{scene.name}</div><div class="lane" style={{ width: `${width}px` }} onPointerDown={scrub}>
          {ticks.map((f) => <span key={f} class="tick" style={{ left: `${f * px}px` }}>{Math.round((f / p.fps) * 10) / 10}s</span>)}
          {p.notes?.filter((n) => n.sceneId === scene.id && n.state === 'open').map((n) => <button type="button" key={n.id} class="note-dot" style={{ left: `${(n.frame + 0.5) * px}px` }} title={`${n.by}: ${n.text}`} aria-label={`Note by ${n.by}`} onPointerDown={(e) => { e.stopPropagation(); s.seek(n.frame); }} />)}
          <div class="end" style={{ left: `${scene.duration * px}px` }} title="Drag to change the scene’s length" onPointerDown={(e) => { e.stopPropagation(); const from = scene.duration; drag(e, (dx) => editScene('Change scene length', (d) => { d.duration = Math.max(2, Math.round(from + dx / px)); }, 'length')); }} />
        </div></div>
        <div class={`row ${ui.camera ? 'selected' : ''}`}>
          <button type="button" class="head" onClick={() => s.set({ camera: true, layerId: null, clipId: null, right: 'inspect' })}><Icon name="camera" size={15} /><span>Camera</span></button>
          <div class="lane" style={{ width: `${width}px` }}><Keys px={px} anims={CAMERA_PROPS.map((k) => scene.camera[k])} onMove={(a, b) => editScene('Move camera key', (d) => CAMERA_PROPS.forEach((k) => shift(d.camera[k], a, b)), 'camkey')} /></div>
        </div>
        {rowsOf(scene, ui.folded).map(({ layer, deep }) => <LayerRow key={layer.id} layer={layer} deep={deep} px={px} width={width} />)}
        {clips.filter((c) => !c.id.startsWith('fx_')).map((c) => <ClipRow key={c.id} clip={c} px={px} width={width} offset={c.sceneId ? 0 : start} />)}
        {scene.layers.map((l) => { const own = clips.filter((c) => c.id.startsWith(`fx_${l.id}_`)); return own.length > 0 && <BlowRow key={`fx${l.id}`} clips={own} name={`Sounds of ${l.name}`} px={px} width={width} />; })}
        {clips.filter((c) => c.id.startsWith('fx_') && !scene.layers.some((l) => c.id.startsWith(`fx_${l.id}_`))).map((c) => <ClipRow key={c.id} clip={c} px={px} width={width} offset={0} />)}
        <div class="playhead" style={{ left: `${HEAD + (ui.frame + 0.5) * px}px` }} />
        <div class="past" style={{ left: `${HEAD + scene.duration * px}px` }} />
      </div>
    </div>}
  </section>;
}

/** Layers from the top down, with everything that belongs to a group under it. */
function rowsOf(scene: Scene, folded: string[]): { layer: Layer; deep: number }[] {
  const out: { layer: Layer; deep: number }[] = [], down = [...scene.layers].reverse(), put = (l: Layer, deep: number) => { out.push({ layer: l, deep }); if (l.content.type === 'group' && !folded.includes(l.id)) for (const k of down) if (groupOf(scene, k)?.id === l.id) put(k, deep + 1); }; for (const l of down) if (!l.parent || !groupOf(scene, l)) put(l, 0); return out;
}
function shift(a: Anim, from: number, to: number) { const k = a.keys.find((x) => x.frame === from); if (!k || from === to) return; a.keys = a.keys.filter((x) => x !== k && x.frame !== to); a.keys.push({ ...k, frame: to }); a.keys.sort((x, y) => x.frame - y.frame); }

function Keys({ anims, px, onMove }: { anims: Anim[]; px: number; onMove: (from: number, to: number) => void }) {
  const frames = [...new Set(anims.flatMap((a) => a.keys.map((k) => k.frame)))].sort((a, b) => a - b);
  return <>{frames.map((f) => <button type="button" key={f} class={`mark key ${f === studio.ui.frame ? 'here' : ''}`} style={{ left: `${(f + 0.5) * px}px` }} title={`Key at frame ${f + 1}. Drag to move it.`} aria-label={`Key at frame ${f + 1}`}
    onPointerDown={(e) => { e.stopPropagation(); let at = f; drag(e, (dx) => { const to = Math.max(0, Math.round(f + dx / px)); if (to !== at) { onMove(at, to); at = to; } }, (moved) => { if (!moved) studio.seek(f); }); }} />)}</>;
}

function LayerRow({ layer, deep, px, width }: { layer: Layer; deep: number; px: number; width: number }) {
  const s = studio, scene = s.scene, end = layer.end ?? scene.duration, c = layer.content, on = s.ui.layerId === layer.id || s.ui.more.includes(layer.id), names = c.type === 'drawing' ? named(c.cels) : null, group = c.type === 'group', folded = s.ui.folded.includes(layer.id);
  const edge = (e: PointerEvent, side: 'start' | 'end') => { e.stopPropagation(); const from = side === 'start' ? layer.start : end; drag(e, (dx) => editLayer(layer.id, 'Change timing', (l) => { const f = Math.round(from + dx / px); if (side === 'start') l.start = Math.max(0, Math.min(f, end - 1)); else l.end = f >= scene.duration ? null : Math.max(layer.start + 1, f); }, `edge-${side}`)); };
  /** The whole layer moves in time, with all it does. What else is in hand comes along. */
  const slide = (e: PointerEvent) => { if (layer.locked || e.button || (!layer.start && layer.end === null)) return; const ids = [layer.id, ...(s.ui.layerId === layer.id ? s.ui.more : [])]; let done = 0; drag(e, (dx) => { const first = Math.min(...ids.map((id) => scene.layers.find((l) => l.id === id)!.start)), by = Math.max(-first, Math.round(dx / px) - done); if (!by) return; done += by; editScene('Move in time', (d) => { for (const l of d.layers) if (ids.includes(l.id)) delay(l, by); }, 'slide'); }); };
  const marks: { f: number; cls: string; t: string; n?: string }[] = c.type === 'space' ? [...c.beats.map((b) => ({ f: Math.round((b.frame / 24) * s.project.fps) + layer.start, cls: 'cue', t: beatName(c, b) })), ...c.fixes.map((b) => ({ f: Math.round((b.frame / 24) * s.project.fps) + layer.start, cls: 'cel', t: 'Pose by hand' })), ...c.fighters.flatMap((w) => (w.looks ?? []).map((q) => ({ f: Math.round(((q.frame + q.over) / 24) * s.project.fps) + layer.start, cls: 'cel faced', t: `Face of ${w.name}` })))] : c.type === 'physics' ? [...c.events.filter((e) => !e.when).map((e) => ({ f: Math.round(outer(c.slows, e.t) * s.project.fps) + layer.start, cls: 'cue', t: nice(e.act) })), ...c.slows.map((z) => ({ f: Math.round(z.t * s.project.fps) + layer.start, cls: 'cel', t: 'Slow motion' }))] : c.type === 'drawing' ? c.cels.map((x) => ({ f: x.frame + layer.start, cls: `cel ${x.like ? 'again' : x.strokes.length ? '' : 'blank'} ${x.role ?? ''}`, t: 'Drawing', n: names!.get(x.id) })) : c.type === 'character' ? [...c.actions.filter((a, i) => i || a.frame).map((a) => ({ f: a.frame, cls: 'cue', t: nice(a.action) })), ...(c.looks ?? []).map((a) => ({ f: a.frame + a.over, cls: 'cel faced', t: 'Face' }))] : c.type === 'puppet' ? [...c.acts.filter((a, i) => i || a.frame).map((a) => ({ f: a.frame + layer.start, cls: 'cue', t: actName(s.project, a.act) })), ...c.poses.map((a) => ({ f: a.frame + layer.start, cls: 'cel', t: 'Pose' })), ...(c.looks ?? []).map((a) => ({ f: a.frame + a.over + layer.start, cls: 'cel faced', t: 'Face' })), ...(c.turns ?? []).slice(1).map((a) => ({ f: a.frame + layer.start, cls: 'cel', t: 'Turn' })), ...(c.wears ?? []).filter((a) => a.frame).map((a) => ({ f: a.frame + layer.start, cls: 'cel faced', t: 'Head and hands' }))] : c.type === 'image' ? (c.poses ?? []).map((q) => ({ f: q.frame + layer.start, cls: `cel ${q.bend ? 'bent' : ''}`, t: 'Drawing' })) : 'cues' in c ? c.cues.map((q) => ({ f: q.frame + layer.start, cls: 'cue', t: cueName(q.do) })) : [];
  for (const k of layer.held?.keys ?? []) if (k.frame || k.by) marks.push({ f: k.frame, cls: 'cel faced', t: k.by ? 'In a hand' : 'Put down' });
  return <div class={`row ${on ? 'selected' : ''} ${layer.visible ? '' : 'dim'}`}>
    <div class="head">
      {group && <button type="button" class="mini" title={folded ? 'Open the group' : 'Fold it up'} aria-label={folded ? 'Open the group' : 'Fold the group up'} aria-expanded={!folded} onClick={() => s.set({ folded: folded ? s.ui.folded.filter((x) => x !== layer.id) : [...s.ui.folded, layer.id] })}><Icon name={folded ? 'next' : 'down'} size={12} /></button>}
      <button type="button" class="name" style={deep ? { paddingLeft: `${deep * 11}px` } : undefined} onClick={(e) => { if ((e.shiftKey || e.ctrlKey || e.metaKey) && s.ui.layerId && s.ui.layerId !== layer.id) s.set({ more: s.ui.more.includes(layer.id) ? s.ui.more.filter((x) => x !== layer.id) : [...s.ui.more, layer.id] }); else s.select(layer.id); }} onDblClick={() => s.set({ right: 'inspect' })}><Icon name={LAYER_ICON[c.type]} size={15} /><span>{layer.name}</span></button>
      {on && <><button type="button" class="mini" title="Move up" aria-label="Move layer up" onClick={() => reorder(layer.id, 1)}><Icon name="up" size={13} /></button><button type="button" class="mini" title="Move down" aria-label="Move layer down" onClick={() => reorder(layer.id, -1)}><Icon name="down" size={13} /></button></>}
      <button type="button" class="mini" title={layer.visible ? 'Hide' : 'Show'} aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`} onClick={() => editLayer(layer.id, 'Show or hide', (l) => { l.visible = !l.visible; })}><Icon name={layer.visible ? 'eye' : 'eyeOff'} size={14} /></button>
      <button type="button" class="mini" title={layer.locked ? 'Unlock' : 'Lock'} aria-label={`${layer.locked ? 'Unlock' : 'Lock'} ${layer.name}`} onClick={() => editLayer(layer.id, 'Lock or unlock', (l) => { l.locked = !l.locked; })}><Icon name={layer.locked ? 'lock' : 'unlock'} size={14} /></button>
    </div>
    <div class="lane" style={{ width: `${width}px` }} onPointerDown={() => s.select(layer.id)}>
      <div class={`bar ${c.type}`} title="Drag it to another moment" onPointerDown={slide} style={{ left: `${layer.start * px}px`, width: `${Math.max(2, (end - layer.start) * px)}px` }}><i class="edge l" onPointerDown={(e) => edge(e, 'start')} />{layer.motion && layer.motion.enter !== 'none' && <span class="coming" style={{ width: `${layer.motion.enterFrames * px}px` }} />}{layer.motion && layer.motion.exit !== 'none' && <span class="going" style={{ width: `${layer.motion.exitFrames * px}px` }} />}<i class="edge r" onPointerDown={(e) => edge(e, 'end')} /></div>
      {marks.map((m, i) => <button type="button" key={`${m.f}-${i}`} class={`mark ${m.cls}`} style={{ left: `${(m.f + (m.cls.startsWith('cel') ? 0 : 0.5)) * px}px` }} title={`${m.t}${m.n ? ` ${m.n}` : ''} at frame ${m.f + 1}`} aria-label={`${m.t}${m.n ? ` ${m.n}` : ''} at frame ${m.f + 1}`} onPointerDown={(e) => {
        e.stopPropagation(); let at = m.f;
        drag(e, (dx) => { const to = Math.max(layer.start, Math.round(m.f + dx / px)); if (to === at) return; const a = at; at = to; editLayer(layer.id, 'Move in time', (l) => { if (l.content.type === 'space' && m.t.startsWith('Face of ')) { const k = 24 / s.project.fps, w = l.content.fighters.find((x) => m.t === `Face of ${x.name}`), q = w?.looks?.find((x) => Math.abs((x.frame + x.over) / k + l.start - a) < 0.6); if (q) { q.frame = Math.max(0, q.frame + (to - a) * k); w!.looks!.sort((x, y) => x.frame - y.frame); } return; } if (l.content.type === 'space') { const k = 24 / s.project.fps, list = m.cls === 'cue' ? l.content.beats : l.content.fixes, q = list.find((x) => Math.abs(x.frame / k + l.start - a) < 0.6); if (q) { q.frame = Math.max(0, (to - l.start) * k); list.sort((x, y) => x.frame - y.frame); } return; } if (m.t === 'In a hand' || m.t === 'Put down') { const all = l.held?.keys ?? [], q = all.find((x) => x.frame === a); if (q && !all.some((x) => x.frame === to)) { q.frame = to; all.sort((x, y) => x.frame - y.frame); } else at = a; return; } if ((l.content.type === 'puppet' || l.content.type === 'character') && m.t === 'Face') { const zero = l.content.type === 'puppet' ? l.start : 0, q = l.content.looks?.find((x) => x.frame + x.over + zero === a); if (q) { q.frame = Math.max(0, q.frame + to - a); l.content.looks!.sort((x, y) => x.frame - y.frame); } return; } const list = l.content.type === 'drawing' ? l.content.cels : l.content.type === 'character' ? l.content.actions : l.content.type === 'puppet' ? (m.t === 'Pose' ? l.content.poses : m.t === 'Turn' ? l.content.turns ?? [] : m.t === 'Head and hands' ? l.content.wears ?? [] : l.content.acts) : l.content.type === 'image' ? l.content.poses ?? [] : 'cues' in l.content ? l.content.cues : [], cued = 'cues' in l.content, k = l.content.type === 'drawing' || l.content.type === 'puppet' || l.content.type === 'image' || cued ? l.start : 0, own = list.find((x) => x.frame === a - k && (!cued || nice((x as unknown as { do: string }).do) === m.t)); if (own && (cued || !list.some((x) => x.frame === to - k))) { own.frame = to - k; (list as { frame: number }[]).sort((x, y) => x.frame - y.frame); } else at = a; }, 'retime'); }, (moved) => { if (!moved) { s.select(layer.id); s.seek(m.f); } });
      }}>{m.cls === 'cue' ? m.t : m.n && px >= 5 ? <em>{m.n}</em> : null}</button>)}
      <Keys px={px} anims={TRANSFORM_PROPS.map((k) => layer.transform[k])} onMove={(a, b) => editLayer(layer.id, 'Move key', (l) => TRANSFORM_PROPS.forEach((k) => shift(l.transform[k], a, b)), 'layerkey')} />
    </div>
  </div>;
}

/** All the sounds of blows, steps and falls in one row: there are dozens of them. */
function BlowRow({ clips, name, px, width }: { clips: AudioClip[]; name: string; px: number; width: number }) {
  const s = studio, pick = (c: AudioClip) => s.set({ clipId: c.id, layerId: null, camera: false, right: 'inspect' });
  return <div class={`row ${clips.some((c) => c.id === s.ui.clipId) ? 'selected' : ''}`}>
    <button type="button" class="head" onClick={() => pick(clips[0])}><Icon name="sound" size={15} /><span>{name}</span></button>
    <div class="lane" style={{ width: `${width}px` }}>{clips.map((c) => <button type="button" key={c.id} class={`bar sound blow ${c.track} ${c.id === s.ui.clipId ? 'on' : ''}`} style={{ left: `${c.start * px}px`, width: `${Math.max(8, Math.min(c.duration, 5) * px)}px` }} title={`${c.name} at frame ${c.start + 1}`} aria-label={`${c.name} at frame ${c.start + 1}`} onPointerDown={(e) => { e.stopPropagation(); pick(c); const from = c.start; drag(e, (dx) => editClip(c.id, 'Move sound', (q) => { q.start = Math.max(0, Math.round(from + dx / px)); }, 'clip-move')); }} />)}</div>
  </div>;
}
function ClipRow({ clip, px, width, offset }: { clip: AudioClip; px: number; width: number; offset: number }) {
  const s = studio, at = clip.start - offset, pick = () => s.set({ clipId: clip.id, layerId: null, camera: false, right: 'inspect' });
  const grab = (e: PointerEvent, side: 'move' | 'end') => { e.stopPropagation(); pick(); const from = side === 'move' ? clip.start : clip.duration; drag(e, (dx) => editClip(clip.id, side === 'move' ? 'Move sound' : 'Trim sound', (c) => { const v = Math.round(from + dx / px); if (side === 'move') c.start = Math.max(0, v); else c.duration = Math.max(1, v); }, `clip-${side}`)); };
  return <div class={`row ${s.ui.clipId === clip.id ? 'selected' : ''}`}>
    <button type="button" class="head" onClick={pick}><Icon name={clip.track === 'dialogue' ? 'mic' : 'sound'} size={15} /><span>{clip.name}</span></button>
    <div class="lane" style={{ width: `${width}px` }} onPointerDown={pick}><div class={`bar sound ${clip.track} ${clip.source.type === 'silent' ? 'silent' : ''}`} style={{ left: `${at * px}px`, width: `${Math.max(3, clip.duration * px)}px` }} onPointerDown={(e) => grab(e, 'move')}><span>{clip.text || clip.name}{clip.sceneId ? '' : ' · whole film'}</span><i class="edge r" onPointerDown={(e) => grab(e, 'end')} /></div></div>
  </div>;
}

/** A number for each object, to notice when it is another one. */
const stamps = new WeakMap<object, number>(); let stampCount = 0;
const stamp = (x: unknown) => { if (!x || typeof x !== 'object') return 0; if (!stamps.has(x)) stamps.set(x, ++stampCount); return stamps.get(x)!; };
const posters = new Map<string, { scene: unknown; cast: unknown; media: number; url: string }>();
function SceneStrip() {
  const s = useStudio(), p = s.project, [, bump] = useState(0);
  useEffect(() => {
    // Draw the storyboard pictures when things are quiet, one at a time.
    if (s.ui.playing || s.team?.busy) return;
    const t = setTimeout(async () => {
      for (const [i, scene] of p.scenes.entries()) {
        const own = posters.get(scene.id), cast = [p.characters, p.theme, p.width, p.height].map((x, n) => (n < 2 ? stamp(x) : x)).join();
        if (own?.scene === scene && own.cast === cast && own.media === s.media.pictures) continue;
        // What arrives while it is being drawn is not in it, so the count from before is what holds.
        const media = s.media.pictures, r = await s.renderFrame(i, Math.floor(scene.duration / 2), 200).catch(() => null);
        if (r) posters.set(scene.id, { scene, cast, media, url: `data:${r.mimeType};base64,${r.data}` });
      }
      bump((n) => n + 1);
    }, 350);
    return () => clearTimeout(t);
  }, [p, s.media.pictures, s.ui.playing, s.team?.busy]);
  return <div class="strip" role="list" aria-label="Scenes">
    {p.scenes.map((scene, i) => <div role="listitem" key={scene.id} class={`shot ${scene.id === s.scene.id ? 'on' : ''}`} draggable onDragStart={(e) => e.dataTransfer!.setData('text/scene', scene.id)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer!.getData('text/scene'); if (id) { e.preventDefault(); e.stopPropagation(); moveScene(id, i); } }}>
      {i > 0 && <button type="button" class={`join ${scene.transition.type}`} title={`Transition: ${nice(scene.transition.type)}. Click to change.`} aria-label={`Transition into scene ${i + 1}: ${scene.transition.type}`} onClick={() => editScene('Change transition', (d) => { const n = TRANSITIONS[(TRANSITIONS.indexOf(d.transition.type) + 1) % TRANSITIONS.length]; d.transition = { type: n, frames: n === 'cut' ? 0 : d.transition.frames || Math.round(p.fps / 2) }; }, undefined, scene.id)}>{({ cut: '|', fade: '◐', crossfade: '✕', wipe: '▶', iris: '◎', slide: '⇆', push: '⇅', zoom: '⊕', morph: '∞' } as const)[scene.transition.type]}</button>}
      <button type="button" class="card" onClick={() => s.visit(scene.id)} title={scene.note || scene.name}>{posters.get(scene.id) ? <img src={posters.get(scene.id)!.url} alt="" /> : <span class="ph" style={{ background: paint(p.theme, scene.background) }} />}<span class="cap"><b>{i + 1}</b> {scene.name}<i>{(scene.duration / p.fps).toFixed(1)}s</i></span></button>
      {scene.id === s.scene.id && <span class="acts"><button type="button" title="Copy scene" aria-label="Copy scene" onClick={() => duplicateScene(scene.id)}><Icon name="copy" size={13} /></button><button type="button" title="Delete scene" aria-label="Delete scene" onClick={() => deleteScene(scene.id)}><Icon name="trash" size={13} /></button></span>}
    </div>)}
    <button type="button" class="shot add" onClick={addScene}><Icon name="plus" /><span>Scene</span></button>
  </div>;
}

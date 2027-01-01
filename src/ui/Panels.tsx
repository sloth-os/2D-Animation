import { PhysicsShelf } from './Physics.tsx';
import { scenesOf } from '../engine/pieces.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { characterBounds, drawCharacter } from '../engine/character.ts';
import { drawProp, PROPS } from '../engine/props.ts';
import { paint } from '../engine/motion/theme.ts';
import { MOODS, SFX } from '../engine/synth.ts';
import type { Asset, Look } from '../engine/types.ts';
import type { Modality } from '../gateway/client.ts';
import type { Job } from '../gateway/jobs.ts';
import { kindOfName } from '../storage/kinds.ts';
import { shownName } from '../storage/keeper.ts';
import type { ShelfFile } from '../storage/shelf.ts';
import { styled } from '../tools/gateway-tools.ts';
import { MotionKit } from './Blocks.tsx';
import { Button, Icon, nice, Num, Select, studio, Text, useStudio } from './common.tsx';
import { add, addLine, drawingLayer, tool } from './edit.ts';

const LEFT = { library: ['shapes', 'Library'], material: ['image', 'Material'], sound: ['sound', 'Sound'], generate: ['spark', 'Generate'] } as const;
export function LeftPanel() {
  const s = useStudio(), tab = s.ui.left;
  return <aside class="panel left" aria-label="Library and material">
    <nav class="tabs" role="tablist">{Object.entries(LEFT).map(([id, [icon, label]]) => <button key={id} type="button" role="tab" aria-selected={tab === id} class={tab === id ? 'on' : ''} onClick={() => s.set({ left: id as keyof typeof LEFT })}><Icon name={icon} size={17} /><span>{label}</span></button>)}</nav>
    <div class="scroll">{tab === 'library' ? <Library /> : tab === 'material' ? <Material /> : tab === 'sound' ? <Sound /> : <Generate />}</div>
  </aside>;
}

export function Portrait({ look, size = 76, frame = 20 }: { look: Look; size?: number; frame?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, r = Math.min(2, devicePixelRatio || 1); c.width = size * r; c.height = size * r;
    const ctx = c.getContext('2d')!, b = characterBounds(look), k = Math.min((size * r * 0.94) / b.height, (size * r * 0.94) / b.width);
    ctx.translate((size * r) / 2, size * r * 0.97); ctx.scale(k, k);
    drawCharacter(ctx, { look, facing: 'right', frame, fps: 24, actions: [{ frame: 0, action: 'idle' }], expressions: [{ frame: 0, expression: 'happy' }], mouth: null, seed: 1 });
  }, [look, size, frame]);
  return <canvas ref={ref} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true" />;
}
function PropPicture({ kind }: { kind: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, r = Math.min(2, devicePixelRatio || 1), w = 104, h = 62, p = PROPS[kind]; c.width = w * r; c.height = h * r;
    const ctx = c.getContext('2d')!, scenic = p.size[0] >= 1600, moving = p.group === 'motion', k = scenic ? Math.max(w / p.size[0], h / p.size[1]) : Math.min((w * 0.86) / p.size[0], (h * 0.86) / p.size[1]);
    if (moving) { ctx.fillStyle = paint(studio.project.theme, '@bg'); ctx.fillRect(0, 0, c.width, c.height); } else if (p.group === 'weather' || p.group === 'action') { ctx.fillStyle = '#44506b'; ctx.fillRect(0, 0, c.width, c.height); } else if (p.group === 'scenery') { ctx.fillStyle = '#cfe3ee'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.scale(r, r); ctx.translate(w / 2, h / 2); drawProp(ctx, kind, p.size[0] * k, p.size[1] * k, [], 3, moving && kind === 'burst' ? 0.5 : p.own ? 0.17 : 2, (x) => paint(studio.project.theme, x));
  }, [kind, PROPS[kind].group === 'motion' ? studio.project.theme : null]);
  return <canvas ref={ref} aria-hidden="true" />;
}

/** What was kept for every film: figures with all their parts, drawings, whole scenes. */
function Pieces() {
  const s = useStudio(), all = s.kept, input = useRef<HTMLInputElement>(null), say = (e: unknown) => s.note(e instanceof Error ? e.message : String(e), 'error');
  return <section><h3>Your pieces <small>for every film</small></h3>
    {all.length > 0 ? <div class="grid">{all.map((x) => <div class="tile who" key={x.id}><button type="button" title={x.scenes ? `Put ${x.name} after this scene` : `Put ${x.name} in this scene, from the playhead on`} onClick={() => void s.usePiece(x.file, x.scenes ? 'scenes' : 'layers').catch(say)}><img src={x.picture} alt="" /><span>{x.name}</span></button><button type="button" class="corner" title={`Forget ${x.name}`} aria-label={`Forget ${x.name}`} onClick={() => { void s.forgetPiece(x.id); s.note(`${x.name} is no longer kept. Films that use it still have it.`, 'info', { label: 'Undo', run: () => void s.restorePiece(x) }); }}><Icon name="trash" size={13} /></button></div>)}</div> : <p class="hint">Choose a figure or a drawing and press Keep for other films. It comes with all that hangs on it.</p>}
    <div class="row-buttons"><Button icon="plus" tip="This scene with everything in it, for other films" onClick={() => void s.keepPiece({ ...scenesOf(s.project, [s.scene.id]), name: s.scene.name }).then((x) => s.note(`${x.name} is kept.`)).catch(say)}>Keep this scene</Button><Button tip="All scenes of another film file come after this one" onClick={() => input.current!.click()}>Scenes of a film</Button><input ref={input} type="file" hidden accept=".2dfilm,.json,application/zip" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void s.usePiece(f, 'scenes').then((ids) => s.note(`${ids.length} ${ids.length === 1 ? 'scene' : 'scenes'} came in.`)).catch(say); }} /></div>
  </section>;
}
function Library() {
  const s = useStudio(), p = s.project, [find, setFind] = useState(''), match = (label: string) => label.toLowerCase().includes(find.trim().toLowerCase());
  const group = (g: string) => Object.entries(PROPS).filter(([k, d]) => d.group === g && (match(d.label) || match(k)));
  return <>
    <input class="search" type="search" placeholder="Find a set, prop or weather" aria-label="Find in the library" value={find} onInput={(e) => setFind(e.currentTarget.value)} />
    {!find && <section><h3>Cast</h3><div class="grid cast">
      {p.characters.map((c) => <div class="tile who" key={c.id}><button type="button" title={`Put ${c.name} in this scene`} onClick={() => add('place_character', { character: c.id })}><Portrait look={c.look} /><span>{c.name}</span></button><button type="button" class="corner" title={`Change ${c.name}`} aria-label={`Change ${c.name}`} onClick={() => s.set({ dialog: { character: c.id } })}><Icon name="pencil" size={13} /></button></div>)}
      <button type="button" class="tile add" onClick={async () => { const n = p.characters.length + 1, r = await tool('add_character', { name: freeName(n), ...PRESETS[(n - 1) % PRESETS.length] }); if (r) s.set({ dialog: { character: r.id } }); }}><Icon name="plus" /><span>New character</span></button>
    </div></section>}
    {!find && !!p.sets?.length && <section><h3>Character sets</h3><div class="grid">{p.sets.map((q) => <button type="button" class="tile" key={q.id} title={`Put ${q.name} in this scene`} onClick={() => add('place_set', { set: q.id })}><Drawn asset={(q.pieces.find((x) => x.for === 'head') ?? q.views[0]).assetId} /><span>{q.name}</span></button>)}</div></section>}
    {!find && <section><h3>Draw and write</h3><div class="row-buttons"><Button icon="pencil" onClick={() => { drawingLayer(); s.set({ tool: 'ink' }); }}>Drawing layer</Button><Button icon="text" onClick={() => add('add_text', { text: 'Your title' })}>Text</Button></div>
      <div class="row-buttons">{(['rect', 'ellipse', 'star', 'heart', 'bubble', 'line', 'arrow'] as const).map((k) => <Button key={k} onClick={() => add('add_shape', { shape: k })}>{nice(k)}</Button>)}</div></section>}
    {!find && <PhysicsShelf />}
    {!find && <section><h3>Action in depth</h3><p class="hint">Say who fights and what happens. The studio poses, films and draws it.</p><div class="row-buttons"><Button icon="spark" kind="primary" onClick={() => add('stage_fight', { fighters: [{ name: 'Kai', cast: 'brawler', drawn: { like: 'runner' } }, { name: 'Ren', cast: 'rival', drawn: { like: 'swordsman' } }], beats: [{ at: 1.2, who: 'Kai', does: 'jab', to: 'Ren', result: 'blocked' }, { at: 1.8, who: 'Kai', does: 'cross', to: 'Ren', result: 'dodged' }, { at: 2.7, who: 'Ren', does: 'roundhouse', to: 'Kai', result: 'blocked' }, { at: 3.7, who: 'Kai', does: 'front_kick', to: 'Ren' }, { at: 5.1, who: 'Kai', does: 'spin_kick', to: 'Ren', power: 1.3 }], things: [{ name: 'Wall', kind: 'wall', at: [7, 0], turn: 90 }, { name: 'Pillar', kind: 'pillar', at: [-1, -4] }] })}>Fist fight</Button><Button icon="spark" onClick={() => add('stage_fight', { fighters: [{ name: 'Aki', cast: 'swordsman' }, { name: 'Shade', cast: 'ninja' }], beats: [{ at: 1.3, who: 'Aki', does: 'slash_side', to: 'Shade', result: 'blocked' }, { at: 2.1, who: 'Shade', does: 'spin_kick', to: 'Aki', result: 'dodged' }, { at: 3.1, who: 'Aki', does: 'slash_up', to: 'Shade', result: 'dodged' }, { at: 4.4, who: 'Shade', does: 'leap_slash', to: 'Aki', result: 'blocked' }, { at: 5.8, who: 'Aki', does: 'spin_slash', to: 'Shade', power: 1.2 }], things: [{ name: 'Grove', kind: 'bamboo', at: [-3, -4] }, { name: 'Grove 2', kind: 'bamboo', at: [3, -5] }], setting: { ground: 'grass', ground_color: '#5a7a5c', sky: 'moon', sky_top: '#141c3a', sky_bottom: '#4b5a8c', far: '#28345a', shadow: '#0f1438', shadow_depth: 0.5 } })}>Duel at night</Button><Button onClick={() => add('stage_fight', { fighters: [{ name: 'Kai', cast: 'brawler' }] })}>One figure</Button></div></section>}
    {!find && <Pieces />}
    {!find && <MotionKit />}
    {(['scenery', 'object', 'weather', 'action', 'motion'] as const).map((g) => { const items = group(g); return items.length > 0 && <section key={g}><h3>{{ scenery: 'Sets and scenery', object: 'Objects', weather: 'Weather and light', action: 'Action and impact', motion: 'Moving backgrounds and accents' }[g]}</h3><div class="grid">{items.map(([k, d]) => <button type="button" class="tile" key={k} title={`Add ${d.label}`} onClick={() => add('add_prop', { kind: k, ...(g === 'object' && { y: Math.round(p.height * 0.88 - d.size[1] / 2) }) })}><PropPicture kind={k} /><span>{d.label}</span></button>)}</div></section>; })}
  </>;
}
const NAMES = ['Mina', 'Otto', 'Pip', 'Juno', 'Bo', 'Tess', 'Rolo', 'Ivy', 'Gus', 'Nell'];
const freeName = (n: number) => { const used = new Set(studio.project.characters.map((c) => c.name)); return NAMES.find((x) => !used.has(x)) ?? `Character ${n}`; };
const PRESETS = [
  { species: 'person', build: 'child', skin: '#d99a6c', hair: '#2b2130', hair_style: 'curly', top: '#e9b44c', bottom: '#3a5a78' }, { species: 'cat', skin: '#e8923c', top: '#2a6f77', bottom: '#264653' },
  { species: 'rabbit', build: 'child', skin: '#e7e2ea', top: '#b05c8a', bottom: '#5b4b7a' }, { species: 'person', build: 'elder', skin: '#f1c8a0', hair: '#c9c6cf', hair_style: 'bun', top: '#6a7fb0', accessory: 'glasses', accessory_color: '#4a3f55' },
  { species: 'bear', build: 'big', skin: '#8a5a3b', top: '#b5483a', accessory: 'scarf', accessory_color: '#f2d06b' }, { species: 'robot', skin: '#9fb4c7', top: '#5c7a99', accessory_color: '#ff8a5b' },
];

function Material() {
  const s = useStudio(), input = useRef<HTMLInputElement>(null), assets = [...s.project.assets].reverse();
  return <section>
    <input ref={input} type="file" multiple hidden accept="image/*,audio/*,video/*,.ttf,.otf,.woff,.woff2,.psd,.psb,.glb,.vrm,.bvh" onChange={(e) => { void s.importFiles([...e.currentTarget.files!], false); e.currentTarget.value = ''; }} />
    <Button icon="plus" kind="primary" class="full" onClick={() => input.current!.click()}>Import files</Button>
    <p class="hint">Pictures, Photoshop files with their layers, sound and video. You can also drop files on the stage. {s.settings.store.where === 'browser' ? 'They stay on this device.' : 'They are saved on your server too.'}</p>
    {assets.length === 0 ? <p class="blank">No material yet.</p> : <div class="grid">{assets.map((a) => <AssetTile key={a.id} asset={a} />)}</div>}
    {s.shelf && <Files />}
  </section>;
}
const TILE: Record<string, string> = { image: 'image', audio: 'sound', video: 'film' };
/** The asset folder on the studio's server: what other films and other programs share with this one. */
function Files() {
  const s = useStudio(), shelf = s.shelf!, mine = !!s.keeper, write = s.canFile && !mine, [at, setAt] = useState('Assets'), [list, setList] = useState<ShelfFile[] | null>(null), [why, setWhy] = useState(''), [busy, setBusy] = useState(false), loose = s.project.assets.filter((a) => !a.provenance.file).length;
  const load = async (path = at) => { setWhy(''); try { setList((await shelf.list(path)).filter((f) => f.folder || kindOfName(f.name))); setAt(path); await s.lookForNewer(); } catch (e) { setList([]); setWhy(e instanceof Error ? e.message : 'The folder could not be opened.'); } };
  const work = async (fn: () => Promise<unknown>) => { setBusy(true); setWhy(''); try { await fn(); } catch (e) { setWhy(e instanceof Error ? e.message : 'That did not work.'); } setBusy(false); };
  useEffect(() => { void load(); const again = () => { if (document.visibilityState === 'visible') void load(); }; window.addEventListener('focus', again); return () => window.removeEventListener('focus', again); }, [at]);
  return <div class="files"><h3>{mine ? 'On your server' : 'Asset folder'}</h3>
    <p class="hint">{mine ? 'The material of all your films is saved there by itself.' : 'Shared by all your films, and open to other programs.'} <button type="button" class="link" onClick={() => s.set({ dialog: 'settings' })}>{mine ? 'Change this' : 'How to open it'}</button></p>
    {s.newer.length > 0 && <div class="newer"><span>{s.newer.length === 1 ? `"${shownName(s.newer[0].file.name)}" has a new version.` : `${s.newer.length} files have new versions.`}</span><Button kind="primary" disabled={busy} onClick={() => void work(() => s.takeNewer())}>Update the film</Button></div>}
    {at !== 'Assets' && <button type="button" class="line" onClick={() => void load(at.split('/').slice(0, -1).join('/'))}><Icon name="prev" size={15} /><span>{at.split('/').slice(1).join(' / ')}</span></button>}
    {list?.map((f) => <button type="button" class="line" key={f.path} disabled={busy} title={f.folder ? `Open ${f.name}` : `Put ${f.name} in this scene`} onClick={() => (f.folder ? void load(f.path) : void work(() => s.takeFile(f)))}><Icon name={f.folder ? 'menu' : TILE[kindOfName(f.name)!]} size={15} /><span>{shownName(f.name)}</span></button>)}
    {list && !list.length && !why && <p class="blank">{at === 'Assets' ? 'Nothing here yet.' : 'This folder is empty.'}</p>}{why && <p class="hint bad" role="alert">{why}</p>}
    {write && loose > 0 && <Button disabled={busy} onClick={() => void work(async () => { for (const a of [...s.project.assets].filter((x) => !x.provenance.file)) await s.giveFile(a); await load(); })}>Copy this film’s material there ({loose})</Button>}
  </div>;
}
/** A picture of the film's material by itself. */
function Drawn({ asset }: { asset: string }) {
  const [url, setUrl] = useState<string | null>(null), here = studio.media.has(asset); useEffect(() => { let live = true; void studio.media.url(asset).then((u) => live && setUrl(u)).catch(() => {}); return () => { live = false; }; }, [asset, here]);
  return url ? <img src={url} alt="" loading="lazy" style={{ objectFit: 'contain' }} /> : <span class="ph"><Icon name="crew" size={24} /></span>;
}
function AssetTile({ asset }: { asset: Asset }) {
  const [url, setUrl] = useState<string | null>(null), here = studio.media.has(asset.id);
  useEffect(() => { let live = true; if (asset.kind !== 'audio' && asset.kind !== 'font' && asset.kind !== 'model') void studio.media.url(asset.id).then((u) => live && setUrl(u)).catch(() => {}); return () => { live = false; }; }, [asset.id, here]);
  const from = { imported: 'Imported', recorded: 'Recorded', gateway: `Made by mm-gateway${asset.provenance.model ? ` with ${asset.provenance.model}` : ''}`, rendered: 'Rendered' }[asset.provenance.origin];
  return <button type="button" class="tile" title={`${asset.name}\n${from}${asset.provenance.prompt ? `\n“${asset.provenance.prompt.slice(0, 200)}”` : ''}\nClick to place it in this scene`} onClick={() => (asset.kind === 'font' ? studio.note('Choose these letters in the details of a title.') : studio.placeAsset(asset))}>
    {asset.kind === 'image' && url ? <img src={url} alt="" loading="lazy" /> : asset.kind === 'video' && url ? <video src={url} muted preload="metadata" /> : <span class="ph"><Icon name={asset.kind === 'audio' ? 'sound' : asset.kind === 'font' ? 'text' : asset.kind === 'model' ? 'crew' : 'image'} size={24} /></span>}
    <span>{asset.name}</span>{asset.provenance.origin === 'gateway' && <i class="badge">AI</i>}{studio.media.failed.has(asset.id) ? <i class="badge bad">{studio.keeper?.isSaved(asset.id) ? 'On the server' : 'Missing'}</i> : studio.keeper?.isWaiting(asset.id) && studio.keeper.state !== 'working' && <i class="badge">Waiting</i>}</button>;
}

function Sound() {
  const s = useStudio(), p = s.project, [line, setLine] = useState(''), [who, setWho] = useState('');
  return <>
    <section><h3>Spoken line</h3>
      <Text label="What is said" area rows={2} value={line} onChange={setLine} placeholder="Look, the light went out!" />
      <Select label="Who says it" value={who} options={[{ id: '', name: 'Narrator' }, ...p.characters.map((c) => ({ id: c.id, name: c.name }))]} onChange={setWho} />
      <Button icon="plus" kind="primary" class="full" disabled={!line.trim()} onClick={() => { addLine(who || null, line.trim()); setLine(''); }}>Add at the playhead</Button>
      <p class="hint">The mouth follows the words at once. Then record it, import it, or voice it with mm-gateway.</p>
    </section>
    <section><h3>Music</h3><p class="hint">Composed on this device, as long as the scene.</p><div class="chips">{Object.entries(MOODS).map(([k, m]) => <button type="button" key={k} onClick={() => tool('add_sound', { scene: s.scene.id, music: k, seed: 1 + Math.floor(Math.random() * 99) })}>{m.label}</button>)}</div></section>
    <section><h3>Sound effects</h3><div class="chips">{Object.entries(SFX).map(([k, m]) => <button type="button" key={k} onClick={() => tool('add_sound', { scene: s.scene.id, effect: k, at: s.ui.frame / p.fps })}>{m.label}</button>)}</div></section>
  </>;
}

const KINDS: { id: Modality; name: string }[] = [{ id: 'image', name: 'Picture' }, { id: 'video', name: 'Video' }, { id: 'music', name: 'Music' }, { id: 'audio', name: 'Voices' }];
function Generate() {
  const s = useStudio(), p = s.project, g = s.gatewayState, [kind, setKind] = useState<Modality>('image'), [prompt, setPrompt] = useState(''), [model, setModel] = useState(''), [use, setUse] = useState<'fill' | 'layer' | 'none'>('fill'), [seconds, setSeconds] = useState(8), [see, setSee] = useState(false), [ref, setRef] = useState(''), [price, setPrice] = useState('');
  const models = useMemo(() => g.models.filter((m) => m.modality === kind), [g.models, kind]), on = g.status === 'on', images = p.assets.filter((a) => a.kind === 'image'), silent = p.audio.filter((c) => c.track === 'dialogue' && c.source.type === 'silent' && c.text.trim());
  useEffect(() => { setModel(''); setPrice(''); setRef(''); }, [kind]);
  const build = async (): Promise<Pick<Job, 'kind' | 'title' | 'prompt' | 'request' | 'place'>> => {
    const parameters: Record<string, unknown> = kind === 'image' ? { dimensions: { width: p.width, height: p.height }, output_count: 1, ...(see && { background: 'transparent', file_format: 'png' }) } : kind === 'video' ? { dimensions: { width: p.width, height: p.height }, duration_seconds: seconds } : { duration_seconds: seconds, instrumental: true };
    return { kind, title: prompt.slice(0, 40), prompt, place: kind === 'music' ? { type: 'music', sceneId: s.scene.id } : use === 'none' ? undefined : { type: 'scene', sceneId: s.scene.id, fill: use === 'fill' && !see }, request: { ...(model && { model }), input: [...(ref ? [{ type: 'image' as const, uri: await s.assetUri(ref), ...(kind === 'video' && { role: 'first_frame' as const }) }] : []), { type: 'text', text: kind === 'music' ? prompt : styled(prompt, p.style) }], parameters } };
  };
  const estimate = async () => { try { const e = await s.gateway()!.estimate(kind, (await build()).request); setPrice(e.model ? `${e.model}: ${e.estimated_cost == null ? 'price unknown' : `about $${e.estimated_cost.toFixed(3)}`}` : 'No model on the gateway can take this request.'); } catch (error) { setPrice(error instanceof Error ? error.message : 'No estimate.'); } };
  return <>
    <section><div class={`status ${g.status}`}><i />{on ? 'mm-gateway is connected' : g.status === 'checking' ? 'Looking for mm-gateway…' : g.status === 'unreachable' ? 'mm-gateway is out of reach' : 'mm-gateway is not set up'}<Button kind="quiet" onClick={() => s.set({ dialog: 'settings' })}>Settings</Button></div>
      {g.detail && <p class="hint">{g.detail}</p>}
      {!on && <p class="hint">Generating needs a running mm-gateway and a connection. Everything else here works without them. A request made now is kept until you start it.</p>}</section>
    <section>
      <div class="seg" role="tablist">{KINDS.map((k) => <button type="button" role="tab" aria-selected={kind === k.id} key={k.id} class={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>{k.name}</button>)}</div>
      {kind === 'audio' ? <>
        <p class="hint">{silent.length ? `${silent.length} ${silent.length === 1 ? 'line has' : 'lines have'} no voice yet. Each is spoken in its character’s voice, and the mouth follows the recording.` : 'Every line has a voice. Add lines under Sound.'}</p>
        {silent.map((c) => <div class="line-row" key={c.id}><span>{c.name}</span><Button disabled={!on} onClick={() => tool('generate_speech', { line: c.id, wait_seconds: 0 })}>Voice it</Button></div>)}
        {silent.length > 1 && <Button kind="primary" class="full" disabled={!on} onClick={() => silent.forEach((c) => void tool('generate_speech', { line: c.id, wait_seconds: 0 }))}>Voice all {silent.length} lines</Button>}
      </> : <>
        <Text label="What to make" area rows={4} value={prompt} onChange={(v) => { setPrompt(v); setPrice(''); }} placeholder={kind === 'image' ? 'A harbour at dusk, boats asleep, warm windows' : kind === 'video' ? 'Slow push over the waves toward the lighthouse' : 'Gentle accordion waltz, a little sleepy'} />
        {kind !== 'music' && images.length > 0 && <Select label={kind === 'video' ? 'Start from this picture' : 'Follow this picture'} value={ref} options={[{ id: '', name: 'None' }, ...images.map((a) => ({ id: a.id, name: a.name }))]} onChange={setRef} />}
        {kind !== 'music' && <Select label="Then" value={use} options={{ fill: 'Fill the picture, behind everything', layer: 'Place it as a layer', none: 'Only keep it as material' }} onChange={setUse} />}
        {kind === 'image' && <label class="field check"><input type="checkbox" checked={see} onChange={(e) => setSee(e.currentTarget.checked)} /><span>See-through background<small>For cut-outs. Not every model can.</small></span></label>}
        {kind !== 'image' && <Num label="Seconds" value={seconds} min={1} max={600} onChange={setSeconds} />}
        {on && <Select label="Model" value={model} options={[{ id: '', name: models.length ? 'Let the gateway choose' : 'No model for this is set up' }, ...models.map((m) => ({ id: m.id, name: m.id }))]} onChange={setModel} />}
        <div class="row-buttons"><Button icon="spark" kind="primary" disabled={!prompt.trim()} onClick={async () => { s.jobs.add(await build(), !on); if (!on) s.note('Kept. Start it when mm-gateway is connected.'); }}>{on ? 'Generate' : 'Keep for later'}</Button><Button disabled={!on || !prompt.trim()} onClick={estimate}>What will it cost?</Button></div>
        {price && <p class="hint">{price}</p>}
        {p.style && kind !== 'music' && <p class="hint">The film’s style notes are added to the request.</p>}
      </>}
    </section>
    <section><h3>Requests</h3>{s.jobs.jobs.length === 0 ? <p class="blank">Nothing requested yet.</p> : s.jobs.jobs.slice(0, 40).map((j) => <JobRow key={j.id} job={j} />)}</section>
  </>;
}
const STATE: Record<Job['state'], string> = { held: 'Waiting for you', starting: 'Starting', running: 'Being made', saving: 'Saving', done: 'Ready', failed: 'Failed', stopped: 'Stopped' };
function JobRow({ job }: { job: Job }) {
  const s = studio, busy = ['starting', 'running', 'saving'].includes(job.state);
  return <div class={`job ${job.state}`}><div><b>{job.title}</b><small>{STATE[job.state]}{job.model ? ` · ${job.model}` : ''}{job.costUsd != null ? ` · $${job.costUsd.toFixed(3)}` : ''}</small>{job.error && <small class="bad">{job.error}</small>}</div>
    {busy ? <Button icon="stop" tip="Stop waiting. The gateway may still finish it and charge for it." onClick={() => s.jobs.stop(job.id)} /> : <>{job.state !== 'done' && <Button onClick={() => void s.jobs.start(job.id)}>{job.state === 'held' ? 'Start' : 'Try again'}</Button>}<Button icon="close" kind="quiet" tip="Remove from this list" onClick={() => void s.jobs.remove(job.id)} /></>}</div>;
}

import { layeredHere } from '../export/deliver.ts';
import { SharedFilms, TeamDialog } from './House.tsx';
import { LayersDialog } from './Layers.tsx';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BRAINS, listModels, type Brain } from '../agents/models.ts';
import { filmLength, timecode } from '../engine/film.ts';
import { ACCESSORIES, BUILDS, HAIR_STYLES, SPECIES, STANCES, type Character, type Look } from '../engine/types.ts';
import { download, exportFrames, exportGif, exportSound, fileName, subtitles } from '../export/other.ts';
import { capabilities, exportVideo, type Capability } from '../export/video.ts';
import type { McpServerSettings } from '../mcp/client.ts';
import { KINDS, type Kind as FilmKind } from '../agents/roles.ts';
import { BIG_SAMPLES, bigSample, sampleFilm, SAMPLES, type SampleId } from '../sample.ts';
import { EXTENSION } from '../storage/package.ts';
import type { FilmRecord } from '../storage/db.ts';
import { readable, type StoreSettings } from '../storage/remote.ts';
import { allTools } from '../tools/registry.ts';
import { Button, Check, Color, Dialog, Icon, nice, Num, Select, Text, useStudio, LicenseLine } from './common.tsx';
import { Templates } from './Blocks.tsx';
import { canHaveHead, headForLook } from '../engine/face/clean.ts';
import { HeadDesign } from './Face.tsx';
import { Portrait } from './Panels.tsx';
import { Production } from './Production.tsx';
import { ReviewDialog } from './Review.tsx';

/** A size people can read: small files in kB, the rest in MB. */
const fileSize = (bytes: number) => bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : `${(bytes / 1048576).toFixed(1)} MB`;

export function Dialogs() {
  const s = useStudio(), d = s.ui.dialog, close = () => s.set({ dialog: null });
  if (!d) return null;
  if (typeof d === 'object') return <CharacterDialog id={d.character} onClose={close} />;
  return { films: <Films onClose={close} />, export: <Export onClose={close} />, settings: <SettingsDialog onClose={close} />, help: <Help onClose={close} />, makefilm: <MakeFilm onClose={close} />, templates: <Templates onClose={close} />, review: <ReviewDialog onClose={close} />, production: <Production onClose={close} />, layers: <LayersDialog onClose={close} />, team: <TeamDialog onClose={close} /> }[d];
}

function Films({ onClose }: { onClose: () => void }) {
  const s = useStudio(), [films, setFilms] = useState<FilmRecord[] | null>(null), [ask, setAsk] = useState<string | null>(null), input = useRef<HTMLInputElement>(null), load = () => s.films().then(setFilms).catch(() => setFilms([]));
  useEffect(() => { void s.saveNow().then(load); }, []);
  return <Dialog title="Films" wide onClose={onClose}>
    <div class="starts">
      <button type="button" class="start" onClick={() => void s.newFilm()}><Icon name="plus" size={26} /><b>Empty film</b><span>Wide, 24 pictures a second</span></button>
      <button type="button" class="start" onClick={() => void s.newFilm().then(() => s.set({ dialog: 'templates' }))}><Icon name="chart" size={26} /><b>Motion graphics</b><span>Start from a ready-made scene: a chart, a title, an app demo</span></button>
      <button type="button" class="start" onClick={() => s.set({ dialog: 'makefilm' })}><Icon name="crew" size={26} /><b>Let the crew make one</b><span>Write an idea and AI agents build it</span></button>
      <button type="button" class="start" onClick={() => input.current!.click()}><Icon name="export" size={26} /><b>Open a file</b><span>A {EXTENSION} film</span></button>
      <input ref={input} type="file" hidden accept={`${EXTENSION},.json,application/zip`} onChange={async (e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) try { await s.openFile(f); } catch (error) { s.note(error instanceof Error ? error.message : 'The file could not be opened.', 'error'); } }} />
    </div>
    <h3>Samples to take apart</h3>
    <div class="samples">{(Object.keys(SAMPLES) as SampleId[]).map((id) => <button type="button" key={id} onClick={() => void sampleFilm(id).then((f) => s.open(f)).catch(() => s.note('The sample could not be read. Load the page again.', 'error'))}><Icon name={SAMPLES[id].icon} size={18} /><b>{SAMPLES[id].name}</b><span>{SAMPLES[id].about}</span></button>)}
      {BIG_SAMPLES.map((b) => <button type="button" key={b.name} onClick={() => void bigSample(b, (note) => s.note(note)).then((f) => s.openFile(f, true)).catch((e) => s.note(e instanceof Error ? e.message : 'The film could not be fetched.', 'error'))}><Icon name={b.icon} size={18} /><b>{b.name}</b><span>{b.about}</span></button>)}</div>
    {s.you && <SharedFilms onClose={onClose} />}
    <h3>On this device</h3>
    {films === null ? <p class="hint">Reading…</p> : films.filter((f) => !f.shared || f.shared.left).length === 0 ? <p class="blank">No films yet.</p> : <div class="films">{films.filter((f) => !f.shared || f.shared.left).map((f) => <div class={`film ${f.id === s.project.id ? 'on' : ''}`} key={f.id}>
      <button type="button" onClick={() => (f.id === s.project.id ? onClose() : f.shared ? void s.openShared(f.id).catch((e) => s.note(e.message, 'error')) : void s.open(f.project))}>{f.poster ? <img src={f.poster} alt="" /> : <span class="ph" />}<b>{f.name}</b><small>{f.scenes} {f.scenes === 1 ? 'scene' : 'scenes'}, {Math.round(f.seconds)}s · {new Date(f.updatedAt).toLocaleDateString()}</small></button>
      {ask === f.id ? <span class="sure"><Button kind="danger" onClick={async () => { await s.deleteFilm(f.id); setAsk(null); await load(); }}>Delete for good</Button><Button onClick={() => setAsk(null)}>Keep</Button></span> : <Button icon="trash" kind="quiet" tip={`Delete ${f.name}`} onClick={() => setAsk(f.id)} />}
    </div>)}</div>}
    <p class="hint">Films are kept in this browser{s.keeper ? ', and their material on your server too' : ''}. Clearing the browser’s data removes them, so save a file of anything you care about.</p>
  </Dialog>;
}

type Kind = 'mp4' | 'webm' | 'gif' | 'frames' | 'sound' | 'srt' | 'psd' | 'file';
function Export({ onClose }: { onClose: () => void }) {
  const s = useStudio(), p = s.project, total = filmLength(p), [kind, setKind] = useState<Kind>('mp4'), [height, setHeight] = useState(String(p.height)), [can, setCan] = useState<Capability[] | null>(null), [sound, setSound] = useState(true), [clear, setClear] = useState(false);
  const [run, setRun] = useState<{ done: number; total: number; stop: AbortController } | null>(null), [made, setMade] = useState<{ blob: Blob; url: string; name: string } | null>(null), [error, setError] = useState(''), [kept, setKept] = useState(''), [late, setLate] = useState(false);
  useEffect(() => { let live = true; capabilities(p, Number(height)).then((c) => { if (!live) return; setCan(c); if (c.length && !c.some((x) => x.kind === 'mp4' && (x.audio || !p.audio.length)) && kind === 'mp4') setKind('webm'); }).catch(() => live && setCan([])); return () => { live = false; }; }, [height]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);
  const video = kind === 'mp4' || kind === 'webm', now = can?.find((c) => c.kind === kind);
  const go = async () => {
    const stop = new AbortController(), h = Number(height), onProgress = (done: number, t: number) => setRun({ done, total: t, stop });
    s.stop(); setError(''); setMade(null); setKept(''); setRun({ done: 0, total, stop });
    try {
      await s.media.load(p);
      const o = { height: h, onProgress, signal: stop.signal };
      const blob = video ? await exportVideo(p, s.media, { ...o, kind, sound }) : kind === 'gif' ? await exportGif(p, s.media, o) : kind === 'frames' ? await exportFrames(p, s.media, { ...o, transparent: clear }) : kind === 'sound' ? exportSound(p, s.media) : kind === 'srt' ? new Blob([subtitles(p)], { type: 'text/plain' }) : kind === 'psd' ? new Blob([await layeredHere(p, s.media, p.scenes.indexOf(s.scene), s.ui.frame, h) as Uint8Array<ArrayBuffer>], { type: 'image/vnd.adobe.photoshop' }) : await s.pack();
      const name = fileName(p.name, { mp4: '.mp4', webm: '.webm', gif: '.gif', frames: '-frames.zip', sound: '.wav', srt: '.srt', psd: ` ${s.scene.name}.psd`, file: EXTENSION }[kind]);
      setMade({ blob, url: URL.createObjectURL(blob), name }); download(blob, name); s.did(kind === 'file' ? 'pack' : 'export', name);
    } catch (e) { if (!stop.signal.aborted) setError(e instanceof Error ? e.message : 'The export failed.'); }
    setRun(null);
  };
  const CODECS: Record<string, string> = { avc: 'H.264', hevc: 'H.265', av1: 'AV1', vp9: 'VP9', vp8: 'VP8', aac: 'AAC', opus: 'Opus', vorbis: 'Vorbis' }, loud = sound && p.audio.length > 0;
  const heights = [...new Set([360, 480, 720, 1080, 1440, 2160, p.height])].sort((a, b) => a - b);
  return <Dialog title="Export" onClose={() => { run?.stop.abort(); onClose(); }} footer={run ? <><progress max={run.total} value={run.done} /><span class="count">{run.done} of {run.total} frames</span><Button onClick={() => run.stop.abort()}>Stop</Button></> : <Button icon="export" kind="primary" disabled={!total} onClick={go}>Export</Button>}>
    <fieldset class="kinds" disabled={!!run}><legend class="sr">Kind of file</legend>{([['mp4', 'MP4 video', 'Plays almost everywhere'], ['webm', 'WebM video', 'Open format, small'], ['gif', 'GIF', 'Short and silent'], ['frames', 'Frames', 'PNG pictures, sound and subtitles in a zip'], ['sound', 'Sound', 'The mix as WAV'], ['srt', 'Subtitles', 'The lines as SRT'], ['psd', 'Photoshop file', 'This moment, with every layer by itself'], ['file', 'Film file', `${EXTENSION}, to open here again or send to someone`]] as [Kind, string, string][]).map(([k, n, h]) => <label key={k} class={kind === k ? 'on' : ''}><input type="radio" name="kind" checked={kind === k} onChange={() => { setKind(k); setMade(null); setError(''); }} /><b>{n}</b><span>{h}</span></label>)}</fieldset>
    {(video || kind === 'gif' || kind === 'frames' || kind === 'psd') && <div class="two"><Select label="Height" value={height} options={heights.map((h) => ({ id: String(h), name: `${h} px${h === p.height ? ' (the film’s own)' : ''}` }))} onChange={setHeight} />{video && <Check label="Sound" value={sound} onChange={setSound} />}{kind === 'frames' && <Check label="See-through paper" value={clear} onChange={setClear} />}</div>}
    <p class="hint">{timecode(total, p.fps)} long, {total} frames. {video && can && (now ? `Encoded here, on this device (${CODECS[now.video] ?? now.video}${loud ? now.audio ? ` and ${CODECS[now.audio] ?? now.audio}` : ', no sound possible in this kind here' : ''}).${loud && kind === 'mp4' && now.audio === 'opus' ? ' This browser cannot write AAC sound, so the file has Opus, which QuickTime and some older players do not play. Chrome on Windows or a Mac writes AAC.' : ''}` : 'This browser has no fast encoder for this kind, so the film plays once while it is recorded.')}{kind === 'gif' && total / p.fps > 15 && ' A GIF this long will be very large.'}</p>
    {error && <p class="hint bad" role="alert">{error}</p>}
    {made && <div class="made" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}><p><b>{made.name}</b>, {fileSize(made.blob.size)}. If it did not download, <a href={made.url} download={made.name}>save it here</a>.</p>{(kind === 'mp4' || kind === 'webm') && <video src={made.url} controls playsInline />}{(kind === 'mp4' || kind === 'webm') && <div class="row-buttons"><Button icon="eye" kind="primary" onClick={() => { s.desk.choose({ kind: 'file', blob: made.blob, name: made.name, ...(kept && { path: kept }) }); s.set({ dialog: 'review' }); void s.desk.measure(); }}>Review this file</Button>{s.canFile && (kept ? <span class="hint">{late ? `Your server is away. ${kept} waits here and goes there by itself.` : `Kept as ${kept}`}</span> : <Button icon="copy" onClick={() => void s.deliver(`Deliverables/${made.name}`, made.blob).then((r) => { setLate(r.waiting); setKept(r.path); }, (e) => setError(e.message))}>Keep in Deliverables</Button>)}</div>}{kind === 'gif' && <img src={made.url} alt="The exported GIF" />}</div>}
  </Dialog>;
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useStudio(), set = s.settings, b = set.brain, g = s.gatewayState, [models, setModels] = useState<{ id: string; name: string }[]>([]), [why, setWhy] = useState(''), kinds = Object.entries(BRAINS).filter(([k]) => k !== 'relay' || s.companion?.llm);
  const brain = (patch: Partial<typeof b>) => { void s.saveSettings({ brain: { ...b, ...patch } }); s.resetCrew(); };
  const find = async () => { setWhy('Looking…'); try { const m = await listModels(s.settings.brain); setModels(m); setWhy(m.length ? '' : 'It has no models.'); } catch (e) { setModels([]); setWhy(b.brain === 'local' ? 'No answer. Start the model server, and let this page call it (for Ollama, set OLLAMA_ORIGINS to this page’s address).' : e instanceof Error ? e.message : 'No answer.'); } };
  useEffect(() => { setModels([]); setWhy(''); if (b.brain !== 'local') void find(); }, [b.brain]);
  const servers = (next: McpServerSettings[]) => void s.saveSettings({ mcpServers: next });
  return <Dialog title="Settings" wide onClose={onClose}><div class="cols">
    <section><h3>mm-gateway <small>pictures, video, music and voices</small></h3>
      <div class={`status ${g.status}`}><i />{{ on: 'Connected', off: 'Not set up', checking: 'Looking…', unreachable: 'Out of reach' }[g.status]}<Button onClick={() => void s.connectGateway()}>Try now</Button></div>{g.detail && <p class="hint">{g.detail}</p>}
      <Text label="Address" type="url" value={set.gatewayUrl} placeholder={s.companion?.gateway ? 'Through this studio’s server' : 'http://localhost:8000'} onChange={(v) => void s.saveSettings({ gatewayUrl: v.trim() })} hint={s.companion ? 'Leave empty to go through this studio’s server, which knows the gateway’s address and key.' : 'mm-gateway does not let pages from other addresses call it. Run the studio with its own server (npm start), which passes requests on, or put both behind one address.'} />
      <Text label="Generation key" type="password" value={set.gatewayKey} onChange={(v) => void s.saveSettings({ gatewayKey: v })} hint="Only if your gateway asks for one." />
      <Check label="Ask me before anything is generated for money" hint="By the crew, or by an MCP client. Your own clicks never ask twice." value={set.askBeforeSpending} onChange={(v) => void s.saveSettings({ askBeforeSpending: v })} />
    </section>
    <section><h3>The crew’s language model</h3>
      <Select label="Runs" value={b.brain} options={kinds.map(([id, k]) => ({ id: id as Brain, name: k.label }))} onChange={(v) => brain({ brain: v, model: v === 'relay' ? s.companion?.llm?.model ?? '' : '', key: '' })} /><p class="hint">{BRAINS[b.brain].hint}</p>
      {b.brain === 'local' && <Text label="Address" type="url" value={b.baseUrl} onChange={(v) => brain({ baseUrl: v.trim() })} hint="Ollama: http://localhost:11434/v1. LM Studio: http://localhost:1234/v1" />}
      {b.brain !== 'relay' && <Text label={BRAINS[b.brain].needsKey ? 'API key' : 'API key, if it needs one'} type="password" value={b.key} onChange={(v) => brain({ key: v.trim() })} />}
      {models.length > 0 ? <Select label="Model" value={b.model} options={[{ id: '', name: 'Choose a model' }, ...models]} onChange={(v) => brain({ model: v })} /> : <Text label="Model" value={b.model} onChange={(v) => brain({ model: v.trim() })} />}
      <div class="row-buttons"><Button onClick={find}>Find models</Button></div>{why && <p class="hint">{why}</p>}
      {(b.brain === 'local' || b.brain === 'relay') && <Check label="It can see pictures" hint="Then the crew looks at the frames it makes, and so can a review" value={b.images} onChange={(v) => brain({ images: v })} />}
      <Check label="Remember keys on this device" hint="Otherwise they are forgotten when you close the page. Keys are kept unencrypted in this browser: leave this off on a shared computer." value={set.rememberKeys} onChange={(v) => void s.saveSettings({ rememberKeys: v })} />
    </section>
    <section><h3>Where material is kept <small>pictures, sounds and videos</small></h3><StorePlace /></section>
    <section><h3>Asset folder <small>the studio’s own WebDAV</small></h3><AssetFolder /></section>
    <section><h3>MCP: let other agents work here</h3>
      <Check label="Accept MCP clients" value={set.mcpOn} onChange={(v) => { void s.saveSettings({ mcpOn: v }); s.connectMcpClients(); }} />
      <div class={`status ${s.bridge === 'on' ? 'on' : 'off'}`}><i />{s.bridge === 'on' ? 'Clients can work on this film' : s.companion ? 'Off' : 'Needs the studio’s server'}</div>
      {s.companion ? <><p class="hint">Point a client at this address, or let it start <code>node server/main.ts --stdio</code>.</p><code class="block">{location.origin}/mcp</code></> : <p class="hint">A page cannot accept connections by itself. Start the studio with <code>npm start</code> and clients can use its {allTools.length} tools.</p>}
      <p class="hint">{s.webmcp ? 'This browser also offers the tools to its own agent (WebMCP).' : 'WebMCP: this browser does not have it.'}</p>
      {s.calls.length > 0 && <ul class="calls">{s.calls.slice(0, 6).map((c, i) => <li key={i} class={c.ok ? '' : 'bad'}>{new Date(c.at).toLocaleTimeString()} {c.name}</li>)}</ul>}
    </section>
    <section><h3>MCP: tools for the crew</h3><p class="hint">Give the crew tools from other MCP servers. They ask you before using one that may change something.</p>
      {(s.companion?.mcpServers ?? []).map((n) => <p class="hint" key={n}><b>{n}</b> (from the studio’s server): {s.mcpStatus.get(n) ?? ''}</p>)}
      {set.mcpServers.map((m, i) => { const put = (patch: Partial<McpServerSettings>) => servers(set.mcpServers.map((x, n) => (n === i ? { ...x, ...patch } : x))); return <div class="server" key={m.id}><Text label="Name" value={m.name} onChange={(v) => put({ name: v })} /><Text label="Address" type="url" value={m.url} onChange={(v) => put({ url: v.trim() })} /><Text label="Token" type="password" value={m.token ?? ''} onChange={(v) => put({ token: v })} /><div class="row-buttons"><Check label="Use" value={m.enabled} onChange={(v) => put({ enabled: v })} /><Button icon="trash" tip="Remove" onClick={() => servers(set.mcpServers.filter((_, n) => n !== i))} /></div><p class="hint">{s.mcpStatus.get(m.id) ?? ''}</p></div>; })}
      <div class="row-buttons"><Button icon="plus" onClick={() => servers([...set.mcpServers, { id: `m${Date.now()}`, name: 'Server', url: '', enabled: true }])}>Add a server</Button><Button onClick={() => void s.connectServers()}>Connect</Button></div>
    </section></div>
  </Dialog>;
}

/** Choose where the material of all films is saved: only in this browser, or on a WebDAV server too. */
function StorePlace() {
  const s = useStudio(), now = s.settings.store, held = s.companion?.webdav?.set, [d, setD] = useState<StoreSettings>(now), [busy, setBusy] = useState(''), [why, setWhy] = useState(''), k = s.keeper;
  const put = (patch: Partial<StoreSettings>) => { setWhy(''); setD({ ...d, ...patch }); }, changed = (['where', 'url', 'auth', 'user', 'secret'] as const).some((x) => d[x] !== now[x]);
  const go = async () => { setWhy(''); setBusy('One moment…'); try { await s.chooseStore(d, setBusy); setD(s.settings.store); } catch (e) { setWhy(e instanceof Error ? e.message : 'That did not work.'); } setBusy(''); };
  return <><Select label="Save it" value={d.where} options={[{ id: 'browser' as const, name: 'In this browser' }, { id: 'webdav' as const, name: 'On my WebDAV server' }, ...(held ? [{ id: 'server' as const, name: `On ${new URL(held).host}, set up on the studio’s server` }] : [])]} onChange={(where) => put({ where })} />
    {d.where === 'browser' ? <p class="hint">Clearing the browser’s data removes it, and other computers do not have it.</p> : <p class="hint">Everything is saved there by itself. This browser holds a copy too, so you can work on when the server is away, and what is missing there goes later.</p>}
    {d.where === 'webdav' && <><Text label="Address of the folder" type="url" value={d.url} placeholder="https://cloud.example.com/remote.php/dav/files/ada/Studio/" onChange={(url) => put({ url })} hint="Nextcloud shows it in the settings of its Files app." />
      <Select label="Sign in with" value={d.auth} options={[{ id: 'basic', name: 'Name and password' }, { id: 'token', name: 'Access token' }, { id: 'none', name: 'Nothing' }]} onChange={(auth) => put({ auth })} />
      {d.auth === 'basic' && <Text label="Name" value={d.user} onChange={(user) => put({ user })} />}
      {d.auth !== 'none' && <><Text label={d.auth === 'token' ? 'Access token' : 'Password'} type="password" value={d.secret} onChange={(secret) => put({ secret })} hint={d.auth === 'basic' ? 'Better an app password than your main one, if your server can make them.' : undefined} />
        <Check label="Remember it on this device" hint="Otherwise you enter it again after the page was closed, and nothing is saved on the server until then. It is kept unencrypted in this browser." value={d.remember} onChange={(remember) => { put({ remember }); if (!changed) void s.saveSettings({ store: { ...now, remember } }); }} /></>}
      {readable(d) && <p class="hint bad">This address is not encrypted: others on the way can read the sign-in. Use https outside your own home.</p>}</>}
    <div class="row-buttons"><Button kind={changed ? 'primary' : undefined} disabled={!!busy || (d.where === 'browser' && !changed)} onClick={() => void go()}>{d.where === 'browser' ? 'Use this browser' : changed || !k ? 'Use this server' : 'Test again'}</Button>{busy && <span class="hint" role="status">{busy}</span>}</div>
    {why && <p class="hint bad" role="alert">{why}</p>}{now.where !== 'browser' && !busy && <StoreStatus />}</>;
}
/** How far saving on the server is, in words. */
function StoreStatus() {
  const s = useStudio(), k = s.keeper, [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  if (!k) return <div class="status unreachable"><i /><span>{s.storeWhy}</span></div>;
  const wait = Math.max(0, Math.round((k.next - Date.now()) / 1000)), again = wait > 90 ? `in ${Math.round(wait / 60)} minutes` : wait > 1 ? `in ${wait} seconds` : 'now', files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;
  return <><div class={`status ${k.state === 'saved' ? 'on' : k.state === 'working' ? 'checking' : 'unreachable'}`}><i /><span>{{ saved: k.total ? `All ${files(k.total - k.skipped.size)} are on the server.` : 'Connected. There is no material yet.', working: k.left ? `Saving. ${files(k.left)} to go, ${fileSize(k.leftBytes)}.` : 'Comparing…', waiting: `${k.why} ${k.left ? `${files(k.left)} wait here. ` : ''}Trying again ${again}.`, refused: `${k.why} Nothing is saved there until this is put right.`, full: `${k.why} ${files(k.left)} wait here.` }[k.state]}</span>{k.state !== 'working' && <Button onClick={() => void k.sync()}>Sync now</Button>}</div>
    {k.skipped.size > 0 && <p class="hint bad">Only in this browser: {[...k.skipped.values()].slice(0, 3).map((x) => `${x.name} (${x.why})`).join(', ')}{k.skipped.size > 3 ? ` and ${k.skipped.size - 3} more` : ''}</p>}</>;
}
/** How to open the studio's files with other programs. */
function AssetFolder() {
  const s = useStudio(), f = s.companion?.files, address = f ? new URL(f.address, location.href).href : '', mac = /Mac/.test(navigator.platform), win = /Win/.test(navigator.platform);
  return <><div class={`status ${f?.on ? 'on' : 'off'}`}><i />{f?.on ? `Open${f.write ? '' : ', to read only'}${f.password ? ', with a password' : ', on this computer only'}` : f ? 'Off' : 'Needs the studio’s server'}</div>
    {f?.on ? <><code class="block">{address}</code><p class="hint">{mac ? 'In Finder, press Command K and enter this address.' : win ? `In Explorer, right-click This PC, choose Map network drive, and enter this address.${address.startsWith('http:') && f.password ? ' Windows sends a password only over https.' : ''}` : 'In your file manager, connect to a server with this address (dav:// in place of http://).'} Save a picture there and the film can take the new version everywhere it shows.</p><p class="hint"><b>Assets</b> is shared by all your films, and <b>Deliverables</b> holds finished videos and their reviews.{s.settings.store.where !== 'browser' ? ' While your own server is in use, the editor saves there and not here.' : ''}{f.film ? ' Film holds the material of the film this server works on.' : ''}</p></> : <p class="hint">{f?.why || 'Start the studio with npm start, and its assets open as a folder in Finder, Explorer and other programs.'}</p>}</>;
}

function MakeFilm({ onClose }: { onClose: () => void }) {
  const s = useStudio(), [kind, setKind] = useState<FilmKind>('story'), [idea, setIdea] = useState(''), [seconds, setSeconds] = useState(30), [style, setStyle] = useState(''), [voices, setVoices] = useState(false), [art, setArt] = useState(false), [figures, setFigures] = useState(false), [pause, setPause] = useState(true), [fresh, setFresh] = useState(s.project.scenes.some((x) => x.layers.length)), on = s.gatewayState.status === 'on', ready = !!s.settings.brain.model;
  const go = async () => {
    try {
      if (fresh) await s.newFilm({ name: idea.split(/[.\n]/)[0].slice(0, 50) || 'New film' });
      const crew = await s.crew(); s.set({ dialog: null, right: 'crew' }); await crew.makeFilm({ kind, idea: idea.trim(), seconds, style: style.trim(), voices: voices && on, art: art && on ? 'generated' : 'offline', figures: kind === 'story' && art && on && figures, pause });
    } catch (error) { s.note(error instanceof Error ? error.message : String(error), 'error'); }
  };
  return <Dialog title="Make a film with the crew" onClose={onClose} footer={<Button icon="film" kind="primary" disabled={!idea.trim() || !ready} onClick={go}>Start</Button>}>
    <fieldset class="kinds"><legend class="sr">Kind of film</legend>{(Object.keys(KINDS) as FilmKind[]).map((k) => <label key={k} class={kind === k ? 'on' : ''}><input type="radio" name="filmkind" checked={kind === k} onChange={() => setKind(k)} /><b>{KINDS[k].label}</b><span>{KINDS[k].hint}</span></label>)}</fieldset>
    <Text label="The idea" area rows={4} value={idea} onChange={setIdea} placeholder={KINDS[kind].placeholder} />
    <div class="two"><Num label="About how long" suffix="s" min={5} max={300} step={5} value={seconds} onChange={setSeconds} /><Text label="Style, if you have one in mind" value={style} onChange={setStyle} placeholder={kind === 'story' ? 'Storybook, dusk colours' : 'Dark, calm, our green #00805f'} /></div>
    {s.project.scenes.some((x) => x.layers.length) && <Check label="Start a new film" hint="Otherwise the crew adds scenes after yours" value={fresh} onChange={setFresh} />}
    <Check label="Stop after each stage so I can look" value={pause} onChange={setPause} />
    {kind === 'story' && <Check label="Generate backgrounds with mm-gateway" hint={on ? 'Can cost money' : 'mm-gateway is not connected'} value={art && on} onChange={setArt} />}
    {kind === 'story' && art && on && <Check label="Have the characters and things drawn too" hint="Two pictures for each character, and one for up to eight things" value={figures} onChange={setFigures} />}
    <Check label="Voice the lines with mm-gateway" hint={on ? 'Can cost money' : 'mm-gateway is not connected. The lines get captions instead.'} value={voices && on} onChange={setVoices} />
    {!ready && <p class="hint bad">The crew needs a language model first. <button type="button" class="link" onClick={() => s.set({ dialog: 'settings' })}>Choose one in Settings</button></p>}
    <p class="hint">Undo takes back the whole run. {BRAINS[s.settings.brain.brain].needsKey ? 'Your provider charges for the words the crew reads and writes.' : ''}</p>
  </Dialog>;
}

function CharacterDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useStudio(), c = s.project.characters.find((x) => x.id === id), [frame, setFrame] = useState(0), used = s.project.scenes.filter((x) => x.layers.some((l) => l.content.type === 'character' && l.content.characterId === id)).length;
  useEffect(() => { const t = setInterval(() => setFrame((f) => f + 2), 83); return () => clearInterval(t); }, []);
  if (!c) return null;
  const change = (label: string, fn: (x: Character) => void, merge?: string) => s.store.update(label, (d) => { const x = d.characters.find((y) => y.id === id); if (x) fn(x as Character); }, merge && `${merge}:${id}`), look = <K extends keyof Look>(k: K, v: Look[K]) => change('Change look', (x) => { x.look[k] = v; }, `look-${k}`), person = c.look.species === 'person', voices = s.gatewayState.voices;
  return <Dialog title={c.name} wide onClose={onClose} footer={<><Button kind="danger" icon="trash" onClick={() => { s.store.update(`Remove ${c.name}`, (d) => { d.characters = d.characters.filter((x) => x.id !== id); for (const sc of d.scenes) sc.layers = sc.layers.filter((l) => !(l.content.type === 'character' && l.content.characterId === id)); }); onClose(); s.note(`${c.name} left the cast.`, 'info', { label: 'Undo', run: () => s.store.undo() }); }}>Remove from the film</Button><span class="grow" /><Button kind="primary" onClick={onClose}>Done</Button></>}>
    <div class="cast-edit"><div class="mirror"><Portrait look={c.look} size={280} frame={frame} /><p class="hint">{used ? `In ${used} ${used === 1 ? 'scene' : 'scenes'}. A change shows everywhere.` : 'Not in a scene yet.'}</p></div>
      <div><Text label="Name" value={c.name} onChange={(v) => change('Rename', (x) => { x.name = v; }, 'cname')} /><Text label="Who they are" area rows={2} value={c.description} onChange={(v) => change('Describe', (x) => { x.description = v; }, 'cdesc')} />
        <div class="two"><Select label="Kind" value={c.look.species} options={SPECIES} onChange={(v) => look('species', v)} /><Select label="Build" value={c.look.build} options={BUILDS} onChange={(v) => look('build', v)} /></div>
        {['cat', 'dog', 'bear', 'rabbit', 'donkey'].includes(c.look.species) && <Select label="Stands" value={c.look.stance ?? 'upright'} options={{ upright: 'Upright, like a person', fours: 'On all fours' } as Record<(typeof STANCES)[number], string>} onChange={(v) => look('stance', v)} />}
        {person && <Check label="Beard" value={!!c.look.beard} onChange={(v) => look('beard', v)} />}
        <div class="two">{person && <Select label="Hair" value={c.look.hairStyle} options={HAIR_STYLES} onChange={(v) => look('hairStyle', v)} />}<Select label="Wears" value={c.look.accessory} options={ACCESSORIES} onChange={(v) => look('accessory', v)} /></div>
        <div class="colors"><Color label={person ? 'Skin' : c.look.species === 'robot' ? 'Metal' : 'Fur'} value={c.look.skin} onChange={(v) => look('skin', v)} />{person && <Color label="Hair" value={c.look.hair} onChange={(v) => look('hair', v)} />}<Color label="Top" value={c.look.top} onChange={(v) => look('top', v)} /><Color label="Bottom" value={c.look.bottom} onChange={(v) => look('bottom', v)} /><Color label="Shoes" value={c.look.shoes} onChange={(v) => look('shoes', v)} />{c.look.accessory !== 'none' || c.look.species === 'robot' ? <Color label={c.look.accessory === 'none' ? 'Light' : nice(c.look.accessory)} value={c.look.accessoryColor} onChange={(v) => look('accessoryColor', v)} /> : null}</div>
        {voices.length ? <Select label="Voice" value={c.voice ?? ''} options={[{ id: '', name: 'The gateway’s default' }, ...voices.map((v) => ({ id: v.id, name: v.name }))]} onChange={(v) => change('Change voice', (x) => { if (v) x.voice = v; else delete x.voice; })} /> : <Text label="Voice" value={c.voice ?? ''} placeholder="default" onChange={(v) => change('Change voice', (x) => { if (v) x.voice = v; else delete x.voice; }, 'cvoice')} hint="A voice id from mm-gateway, for generated speech" />}
      </div></div>
    {!c.drawn && canHaveHead(c.look) && <section><h3>Face</h3>{c.look.face ? <><HeadDesign head={c.look.face} onChange={(label, h, merge) => change(label, (x) => { x.look.face = h; x.look.skin = h.skin; x.look.hair = h.hair; }, merge)} /><Button onClick={() => change('Simple face', (x) => { delete x.look.face; })}>Use the simple round face</Button></> : <Button icon="spark" onClick={() => change('Full face', (x) => { x.look.face = headForLook(x.look); })}>Give {c.name} a full face</Button>}</section>}
  </Dialog>;
}

function Help({ onClose }: { onClose: () => void }) {
  return <Dialog title="How to make a film" wide onClose={onClose}><div class="help">
    <ol><li><b>Set the scene.</b> Pick a set, weather and objects from the Library. Drag them on the stage, and use the squares to resize.</li><li><b>Cast someone.</b> Make a character and click them to put them in the scene. Move along the timeline and choose what they do and feel from there on.</li><li><b>Make it move.</b> Turn on Auto key, go to a later frame and move something: it travels there. Or draw: pick a pen, draw, step a few frames on, press N and draw again. Pour paint in with the bucket, and let the studio make the drawings between the two.</li><li><b>Let them speak.</b> Under Sound, type a line. The mouth follows. Then record it.</li><li><b>Or explain something.</b> Under Motion graphics, pick a ready-made scene: a title, a chart, a diagram, code, a formula, an app demo. Set a theme in the scene’s panel, change the words and numbers, and add what happens over time.</li><li><b>Add scenes,</b> choose how each comes in with the small button between them, and press Film to watch it all.</li><li><b>Export</b> an MP4, WebM or GIF. It is encoded on your device.</li></ol>
    <div><h3>With and without a network</h3><p>Drawing, characters, sets, animation, sound effects, music, recording, saving and exporting all work offline once this page has loaded.</p><p>Generated pictures, video, music and voices need a running mm-gateway. The crew needs a language model, which can run offline on your own computer.</p>
      <h3>Keys</h3><dl>{[['Space', 'Play or pause the scene'], ['Shift Space', 'Play the film'], ['← →', 'One frame (Shift: ten)'], ['Home End', 'First or last frame'], ['V P B M E F', 'Select, pencil, ink, marker, eraser, fill'], ['G L S I', 'Paint bucket, change lines, bend, take a colour'], ['[ ]', 'Smaller or bigger brush'], ['Shift with a pen', 'A straight line'], [', .', 'The drawing before or after'], ['N, Shift N', 'New or copied drawing here'], ['K', 'Set a key on the layer'], ['Ctrl Z, Ctrl Shift Z', 'Undo, redo'], ['Ctrl D, Delete', 'Copy or delete'], ['Ctrl C, X, V', 'Copy, cut and paste lines, drawings or layers'], ['Ctrl G', 'Put layers in a group'], ['+ - 0', 'Zoom in, out, the whole picture'], ['R, X', 'Turn the paper, see it in a mirror'], ['Alt arrows', 'Nudge the layer'], ['Ctrl S', 'Save a film file']].map(([k, v]) => <><dt>{k}</dt><dd>{v}</dd></>)}</dl><h3>License</h3><LicenseLine /></div>
  </div></Dialog>;
}

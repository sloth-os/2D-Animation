import { useEffect, useState } from 'preact/hooks';
import { DESTINATIONS, type DestinationId } from '../deliver/destinations.ts';
import { filmLength } from '../engine/film.ts';
import type { Project } from '../engine/types.ts';
import { download } from '../export/other.ts';
import { NotesTab, VersionsTab, YourName } from './Notes.tsx';
import { Button, Check, Dialog, Icon, Select, Text, useStudio } from './common.tsx';

const TABS = [['notes', 'note', 'Notes'], ['versions', 'copy', 'Versions'], ['deliver', 'export', 'Delivery']] as const;
export type Desk = (typeof TABS)[number][0];
export const fileSize = (bytes: number) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : bytes < 1073741824 ? `${(bytes / 1048576).toFixed(1)} MB` : `${(bytes / 1073741824).toFixed(2)} GB`);

/** What stands around a film in a studio: who it is for, what is agreed, and what leaves the house. */
export function Production({ onClose }: { onClose: () => void }) {
  const s = useStudio(), [at, setAt] = useState<Desk>(s.ui.desk as Desk), open = s.project.notes?.filter((n) => n.state === 'open').length;
  return <Dialog title="Production" wide onClose={onClose}>
    {TABS.length > 1 && <nav class="tabs" role="tablist">{TABS.map(([id, icon, name]) => <button key={id} type="button" role="tab" aria-selected={at === id} class={at === id ? 'on' : ''} onClick={() => { setAt(id); s.ui.desk = id; }}><Icon name={icon} size={17} /><span>{name}</span>{id === 'notes' && !!open && <em>{open}</em>}</button>)}</nav>}
    {at === 'notes' && <><YourName /><NotesTab /></>}{at === 'versions' && <VersionsTab />}{at === 'deliver' && <Delivery />}
  </Dialog>;
}

/** The client, the number, the version and the language: on every slate and in every file name. */
export function JobFields() {
  const s = useStudio(), p = s.project, set = (k: 'client' | 'code' | 'version', v: string) => s.store.update('Name the job', (d) => { const j = { ...d.job, [k]: v }; if (!v) delete j[k]; if (Object.keys(j).length) d.job = j; else delete d.job; }, `job-${k}`);
  return <div class="four"><Text label="Client" value={p.job?.client ?? ''} onChange={(v) => set('client', v)} /><Text label="Production number" value={p.job?.code ?? ''} onChange={(v) => set('code', v)} /><Text label="Version" value={p.job?.version ?? ''} placeholder="v1" onChange={(v) => set('version', v)} />
    <Text label="Language" value={p.language ?? ''} placeholder="en" onChange={(v) => s.store.update('Set the language', (d) => { if (/^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(v)) d.language = v; else delete d.language; }, 'language')} /></div>;
}

function Delivery() {
  const s = useStudio(), p = s.project, d = s.dispatch, [to, setTo] = useState<DestinationId>('tv-america'), [height, setHeight] = useState('0'), [off, setOff] = useState<string[]>([]), dest = DESTINATIONS[to], seconds = filmLength(p) / p.fps;
  useEffect(() => { setHeight('0'); setOff([]); }, [to]);
  const parts: [string, string, boolean][] = [['stems', 'Sound in stems', dest.stems], ['textless', 'A copy without titles', dest.textless], ['captions', 'Caption files', dest.captions.length > 0], ['cut', 'Every shot and sound by itself, with the cut', dest.cut], ['papers', 'Cue sheet and delivery notes', true]], h = Number(height) || dest.height;
  // About what this picture size writes, so that nobody fills a disk by surprise.
  const films = 1 + (dest.textless && !off.includes('textless') && titled(p) ? 1 : 0) + (dest.cut && !off.includes('cut') ? 1 : 0), size = dest.pictures === 'h264' ? seconds * 1.2e6 * (h / 1080) ** 2 : seconds * films * (dest.pictures === 'prores4444' ? 32e6 : 22e6) * (h / 1080) ** 2 * (p.width / p.height) / (16 / 9);
  if (d.run) return <><div class="working" role="status"><span>{d.run.what}</span><progress max={d.run.total || 1} value={d.run.done} /><Button onClick={() => d.stop()}>Stop</Button></div><p class="hint">“{d.run.film}” is being made on this device. You can close this window and go on working; keep the page open until it is done.</p></>;
  return <>
    <fieldset class="kinds"><legend class="sr">Who gets it</legend>{(Object.keys(DESTINATIONS) as DestinationId[]).map((id) => <label key={id} class={id === to ? 'on' : ''}><input type="radio" name="to" checked={id === to} onChange={() => setTo(id)} /><b>{DESTINATIONS[id].name}</b><span>{DESTINATIONS[id].about}</span></label>)}</fieldset>
    <JobFields />
    <div class="two"><Select label="Height" value={height} options={[{ id: '0', name: `${dest.height} px (what it asks for)` }, ...[720, 1080, 1440, 2160].filter((x) => x !== dest.height).map((x) => ({ id: String(x), name: `${x} px` }))]} onChange={setHeight} /><div class="checks">{parts.filter((x) => x[2]).map(([id, name]) => <Check key={id} label={name} value={!off.includes(id)} onChange={(v) => setOff(v ? off.filter((x) => x !== id) : [...off, id])} />)}</div></div>
    <p class="hint">About {fileSize(size)} in all. {'showDirectoryPicker' in window ? 'You choose the folder it goes into.' : 'It is made in this browser first, and you save the files from here.'}</p>
    {d.error && <p class="hint bad" role="alert">{d.error}</p>}
    <div class="row-buttons"><Button icon="export" kind="primary" disabled={!seconds} onClick={() => void d.start(p, s.media, { to: dest, height: Number(height) || undefined, without: off }, to)}>Make the delivery</Button></div>
    {d.record && <Outcome />}
  </>;
}
const titled = (p: Project) => p.scenes.some((x) => x.layers.some((l) => l.content.type === 'text' && l.visible));

function Outcome() {
  const s = useStudio(), d = s.dispatch, r = d.record!, bad = r.checks.filter((c) => c.ok === false).length;
  return <section class="outcome" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
    <div class={`verdict ${bad ? 'issue' : 'good'}`}><b>{r.name}, {r.to}</b><span class="hint">{bad ? `Made. ${bad === 1 ? 'One thing does' : `${bad} things do`} not measure as it asks.` : 'Made, and everything measures as it asks.'}{d.folder?.picked ? ` It is in ${d.folder.picked}.` : ''}</span></div>
    <ul class="findings">{r.checks.map((c) => <li key={c.what} class={c.ok === false ? 'issue' : 'note'}><div><span class="when"><b>{c.ok === false ? 'Look' : c.ok ? 'Good' : 'Note'}</b>{c.what}</span><span>{c.text}</span></div></li>)}</ul>
    <ul class="files">{d.made.map((f) => <li key={f.name}><span><b>{f.name.split('/').pop()}</b><small>{f.what || f.name.split('/')[0]}, {fileSize(f.size)}</small></span>{!d.folder?.picked && <Button icon="export" tip={`Save ${f.name}`} onClick={() => void d.folder!.file(f.name).then((x) => download(x, f.name.split('/').pop()!))} />}</li>)}</ul>
  </section>;
}

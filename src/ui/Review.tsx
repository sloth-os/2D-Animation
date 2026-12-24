import { useEffect, useRef, useState } from 'preact/hooks';
import { BRAINS } from '../agents/models.ts';
import { locate } from '../engine/film.ts';
import { download, fileName } from '../export/other.ts';
import type { Depth } from '../review/look.ts';
import { verdict } from '../review/review.ts';
import { clock, type Finding } from '../review/types.ts';
import type { ShelfFile } from '../storage/shelf.ts';
import { Button, Dialog, Icon, Select, Text, useStudio } from './common.tsx';

const LABEL = { blocker: 'Fix', issue: 'Check', note: 'Note' }, HOW: Record<Depth, string> = { quick: 'Quick', normal: 'Normal', thorough: 'Thorough' };

/** Check a film before it is sent out: first what can be counted, on this device, and then, if wanted, a model that looks. */
export function ReviewDialog({ onClose }: { onClose: () => void }) {
  const s = useStudio(), d = s.desk, r = d.review, input = useRef<HTMLInputElement>(null), [depth, setDepth] = useState<Depth>('normal'), [brief, setBrief] = useState(''), [count, setCount] = useState<{ least: number; most: number } | null>(null), [videos, setVideos] = useState<ShelfFile[]>([]), [why, setWhy] = useState('');
  useEffect(() => { void d.recall(); if (s.shelf) void s.shelf.list('Deliverables').then((all) => setVideos(all.filter((f) => /\.(mp4|webm|mov|m4v)$/i.test(f.name))), () => {}); }, []);
  useEffect(() => { let live = true; void d.pictures(depth).then((n) => live && setCount(n)); return () => { live = false; }; }, [depth, d.canLook]);
  const film = d.subject.kind === 'film', b = s.settings.brain, model = !!b.model, v = r && verdict(r), open = r?.findings.filter((f) => !f.dismissed).length ?? 0, empty = film && !s.project.scenes.some((x) => x.layers.length);
  const pick = (blob: Blob, name: string, path?: string) => { setWhy(''); d.choose({ kind: 'file', blob, name, path }); void d.measure(); };
  const go = (f: Finding) => { const x = locate(s.project, Math.round(f.at! * s.project.fps)); if (x) s.goScene(s.project.scenes[x.index].id, x.local); onClose(); };
  return <Dialog title="Review" wide onClose={onClose} footer={r && !d.busy ? <><Button icon="export" onClick={() => void d.page().then((p) => download(p, fileName(r.name.replace(/\.[^.]+$/, ''), '.review.html')))}>Save the review</Button>{film && open > 0 && model && <Button icon="crew" onClick={() => void d.forCrew().then(async (text) => { try { const crew = await s.crew(); s.set({ dialog: null, right: 'crew' }); await crew.ask(text); } catch (e) { s.note(e instanceof Error ? e.message : 'The crew could not start.', 'error'); } })}>Let the crew fix it</Button>}</> : undefined}>
    <div class="subject"><Icon name={film ? 'film' : 'export'} /><b>{film ? s.project.name : (d.subject as { name: string }).name}</b>
      {!film && <Button disabled={d.busy} onClick={() => d.choose({ kind: 'film' })}>The open film</Button>}
      <Button disabled={d.busy} onClick={() => input.current!.click()}>A video file</Button><input ref={input} type="file" hidden accept="video/*" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) pick(f, f.name); }} />
      {videos.length > 0 && <select aria-label="From Deliverables" disabled={d.busy} value="" onChange={(e) => { const f = videos.find((x) => x.path === e.currentTarget.value); e.currentTarget.value = ''; if (f) void s.shelf!.get(f.path).then(({ blob }) => pick(blob, f.name, f.path), (x) => setWhy(x.message)); }}><option value="">From Deliverables</option>{videos.map((f) => <option key={f.path} value={f.path}>{f.name}</option>)}</select>}</div>
    {!r && !d.busy && <p class="hint">Every frame is measured on this device: black gaps, pictures that jump, flashing that can set off seizures, streaked edges, quiet or crackling sound, and whether the file will play. Nothing is sent anywhere.</p>}
    {d.busy ? <div class="working" role="status"><span>{d.stage}</span><progress max={d.total || 1} value={d.done} /><Button onClick={() => d.stop()}>Stop</Button></div> : <div class="row-buttons"><Button icon="eye" kind={r && !d.stale ? undefined : 'primary'} disabled={empty} onClick={() => void d.measure()}>{r ? 'Check it again' : 'Check it'}</Button>{empty && <span class="hint">The film is empty.</span>}{d.stale && <span class="hint">The film has changed since this review.</span>}</div>}
    {(d.error || why) && <p class="hint bad" role="alert">{d.error || why}</p>}
    {v && <div class={`verdict ${v.level}`}><b>{v.title}</b><span class="hint">{v.text}</span></div>}
    {r && !d.busy && <section class="look"><b>Let a model look at the pictures</b>
      <p class="hint">It answers plain questions, such as "is an arm missing?", about moments from the whole film, and looks at every doubt a second time. It sees still pictures, never the movement, and it misses things.</p>
      {!model ? <p class="hint">It needs a language model that sees pictures. <button type="button" class="link" onClick={() => s.set({ dialog: 'settings' })}>Choose one in Settings</button></p> : !d.canLook ? <p class="hint">Check the film first, so that it knows where to look.</p> : <>
        <div class="two"><Select label="How closely" value={depth} options={HOW} onChange={setDepth} /><Text label="What the film is meant to be, if you like" value={brief} onChange={setBrief} placeholder={film ? s.project.script.slice(0, 60) || 'Two pandas rescue a fox in the snow' : 'Two pandas rescue a fox in the snow'} /></div>
        <div class="row-buttons"><Button icon="spark" onClick={() => void d.look(depth, brief || (film ? s.project.script : ''))}>Look at it</Button>{count && <span class="hint">Sends {count.least} to {count.most} pictures to {b.model} ({BRAINS[b.brain].label}).{BRAINS[b.brain].needsKey ? ' Your provider charges for them.' : ''}</span>}</div></>}</section>}
    {r && r.findings.length > 0 && <ul class="findings">{r.findings.map((f) => <li key={f.id} class={`${f.level} ${f.dismissed ? 'off' : ''}`}>{f.picture && <img src={`data:${f.picture.mimeType};base64,${f.picture.data}`} alt="" />}<div>
      <span class="when"><b>{LABEL[f.level]}</b>{f.at === undefined ? 'Whole film' : film && !d.stale ? <button type="button" class="link" title="Go to this moment" onClick={() => go(f)}>{clock(f.at)}</button> : clock(f.at)}{f.source === 'seen' && <span>{f.unsure ? 'Seen by the model, not confirmed' : 'Seen by the model twice'}</span>}</span>
      <span>{f.text}</span>{f.fix && <span class="hint">{f.fix}</span>}{f.more && <span class="hint">Also at {f.more.slice(0, 8).map(clock).join(', ')}{f.more.length > 8 ? ' and more' : ''}</span>}<button type="button" class="link small" style={{ justifySelf: 'start' }} onClick={() => d.toggle(f.id)}>{f.dismissed ? 'Bring it back' : 'This is fine'}</button></div></li>)}</ul>}
    {r && <p class="hint">{clock(r.seconds)} long, {r.shots.length} {r.shots.length === 1 ? 'shot' : 'shots'}, {r.width} by {r.height}{r.sound ? `, ${r.sound.loudness} LUFS` : ', no sound'}. Checked for {r.checks.join(', ')}.{r.looked ? ` ${r.looked.model} looked at ${r.looked.moments} moments${r.looked.cost ? ` for about $${r.looked.cost.toFixed(2)}` : ''}.` : ''}</p>}
  </Dialog>;
}

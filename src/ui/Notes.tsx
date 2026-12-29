import { useEffect, useRef, useState } from 'preact/hooks';
import { filmLength, spans, timecode } from '../engine/film.ts';
import type { Note } from '../engine/types.ts';
import { download, fileName } from '../export/other.ts';
import { exportVideo } from '../export/video.ts';
import { burn } from '../notes/burn.ts';
import { brief, inOrder, makeNote, notesTable, readNotes, takeIn } from '../notes/notes.ts';
import { base64, pageData, reviewPageParts } from '../notes/page.ts';
import { compare, print, sameMoment, type Change, type Version } from '../notes/versions.ts';
import { LinkList, MyWord } from './House.tsx';
import { Button, Check, Icon, Select, studio, Text, useStudio } from './common.tsx';

const editNote = (id: string, label: string, fn: (n: Note) => void) => studio.store.update(label, (d) => { const n = d.notes?.find((x) => x.id === id); if (n) fn(n as Note); });
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
export const YourName = () => { const s = useStudio(); return <Text label="Your name" value={s.settings.name} onChange={(v) => void s.saveSettings({ name: v })} placeholder="Stands on your notes" />; };
export const goNote = (n: Note) => { if (!n.sceneId) return; const s = studio; s.stop(); s.goScene(n.sceneId, n.frame); s.set({ dialog: null, layerId: null, clipId: null }); };

/** What was said about the film: by hand here, on a review copy, or in another review tool. */
export function NotesTab() {
  const s = useStudio(), p = s.project, [show, setShow] = useState<'open' | 'all'>('open'), [text, setText] = useState(''), input = useRef<HTMLInputElement>(null), all = inOrder(p), open = all.filter(({ n }) => n.state === 'open'), list = show === 'open' ? open : all;
  const bring = async (f: File) => { try { const c = readNotes(p, await f.text()); let fresh = 0; s.store.update('Bring in notes', (d) => { fresh = takeIn(d as typeof p, c); }); s.note(fresh ? `${fresh} new ${fresh === 1 ? 'entry' : 'entries'} from ${f.name}.` : 'Nothing in it was new.'); } catch (e) { s.note(e instanceof Error ? e.message : 'The notes could not be read.', 'error'); } };
  const crew = async () => { try { const c = await s.crew(); s.set({ dialog: null, right: 'crew' }); await c.ask(brief(p)); } catch (e) { s.note(e instanceof Error ? e.message : String(e), 'error'); } };
  return <div class="desk">
    <Word />
    {s.shared && <MyWord />}
    <ReviewCopy />{s.shared?.may && <LinkList key={p.id} />}
    <div class="row-buttons"><Select label="Show" value={show} options={{ open: `Open (${open.length})`, all: `All (${all.length})` }} onChange={setShow} /><Button icon="plus" onClick={() => input.current!.click()}>Bring in notes</Button><input ref={input} type="file" hidden accept=".json,.csv,.tsv,.txt" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void bring(f); }} />
      <Button icon="export" disabled={!all.length} onClick={() => download(new Blob([notesTable(p)], { type: 'text/csv' }), fileName(p.name, ' notes.csv'))}>Save as a table</Button><Button icon="crew" disabled={!open.length || !s.settings.brain.model || s.team?.busy} tip={s.settings.brain.model ? 'The crew works through the open notes' : 'Choose a language model in Settings first'} onClick={() => void crew()}>Let the crew see to them</Button></div>
    {list.length ? <ul class="notes">{list.map(({ n, at }) => <NoteLine key={n.id} n={n} at={at} />)}</ul> : <p class="blank">{all.length ? 'Every note is seen to.' : 'No notes yet. Press the speech bubble beside the pens and click a spot in the picture, or send out a review copy.'}</p>}
    <form class="row-buttons" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; void s.say({ notes: [makeNote(p, { frame: 0, text, by: s.settings.name || 'Studio', whole: true })] }); setText(''); }}><input type="text" class="grow" aria-label="A note on the whole film" placeholder="A note on the whole film" value={text} onInput={(e) => setText(e.currentTarget.value)} /><Button type="submit" disabled={!text.trim()}>Add</Button></form>
  </div>;
}

function NoteLine({ n, at }: { n: Note; at: number | null }) {
  const s = useStudio(), p = s.project, [reply, setReply] = useState<string | null>(null), scene = p.scenes.find((x) => x.id === n.sceneId);
  return <li class={n.state}>
    <div class="note-top">{at === null ? <span>{n.sceneId && !scene ? 'A scene that is gone' : 'Whole film'}</span> : <button type="button" class="link" onClick={() => goNote(n)}>{timecode(at, p.fps)} {scene?.name}</button>}<small>{n.by}{n.version ? ` on ${n.version}` : ''}, {when(n.at)}</small></div>
    <p>{n.text}</p>{n.answers?.map((a, i) => <p class="answer" key={i}><b>{a.by}</b> {a.text}</p>)}
    {reply !== null ? <form class="row-buttons" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) editNote(n.id, 'Answer a note', (x) => { (x.answers ??= []).push({ by: s.settings.name || 'Studio', at: new Date().toISOString(), text: reply.trim() }); }); setReply(null); }}><input type="text" class="grow" aria-label="Your answer" autofocus value={reply} onInput={(e) => setReply(e.currentTarget.value)} /><Button type="submit">Answer</Button></form>
      : <div class="row-buttons">{n.state === 'open' ? <><Button icon="check" onClick={() => editNote(n.id, 'Settle a note', (x) => { x.state = 'done'; })}>Done</Button><Button kind="quiet" onClick={() => editNote(n.id, 'Settle a note', (x) => { x.state = 'kept'; })}>Leave it as it is</Button></> : <Button kind="quiet" onClick={() => editNote(n.id, 'Open a note again', (x) => { x.state = 'open'; })}>{n.state === 'done' ? 'Done' : 'Left as it is'}. Open it again</Button>}<Button kind="quiet" onClick={() => setReply('')}>Answer</Button><Button kind="quiet" icon="trash" tip="Take the note away" onClick={() => s.store.update('Take a note away', (d) => { d.notes = d.notes?.filter((x) => x.id !== n.id); if (!d.notes?.length) delete d.notes; })} /></div>}
  </li>;
}

/** Who approved what, and whether the film is still that film. */
function Word() {
  const s = useStudio(), p = s.project, list = p.approvals ?? [], [now, setNow] = useState(''); useEffect(() => { let live = true; void print(p).then((x) => live && setNow(x)); return () => { live = false; }; }, [p]);
  if (!list.length) return null; const a = list[list.length - 1], same = a.print === now;
  return <div class={`verdict ${a.verdict === 'approved' ? (same || !now ? 'good' : 'issue') : 'blocker'}`}><b>{a.by} {a.verdict === 'approved' ? 'approved' : 'asked for changes to'} {a.version}</b><span class="hint">{when(a.at)}{a.words ? `: ${a.words}` : ''}{a.verdict === 'approved' && now && !same ? '. The film has changed since then.' : a.verdict === 'approved' ? '. The film is still exactly the one they approved.' : ''}</span>{list.length > 1 && <span class="hint">{list.slice(0, -1).reverse().slice(0, 4).map((x) => `${x.by}: ${x.version} ${x.verdict === 'approved' ? 'approved' : 'needs changes'}`).join(', ')}</span>}</div>;
}

/** One file that a client opens in any browser. */
function ReviewCopy() {
  const s = useStudio(), p = s.project, [open, setOpen] = useState(false), [who, setWho] = useState(p.job?.client ?? ''), [words, setWords] = useState(''), [mark, setMark] = useState(true), [clock, setClock] = useState(true), [old, setOld] = useState(false), [height, setHeight] = useState('720'), [run, setRun] = useState<{ done: number; total: number; stop: AbortController } | null>(null), [made, setMade] = useState<{ url: string; name: string } | null>(null), [why, setWhy] = useState(''), [address, setAddress] = useState(''), [days, setDays] = useState('14'), [pass, setPass] = useState(''), [sending, setSending] = useState(false);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);
  const go = async (link = false) => {
    const stop = new AbortController(), total = filmLength(p); setAddress(''); setWhy(''); setMade(null); setRun({ done: 0, total, stop });
    try {
      const version = await s.versions.keep(), film = s.project; await s.media.load(film);
      const video = await exportVideo(film, s.media, { kind: 'mp4', height: Number(height), sound: film.audio.length > 0, signal: stop.signal, onProgress: (done, t) => setRun({ done, total: t, stop }), over: (ctx, f, w, h) => burn(ctx, film, f, w, h, { ...(mark && who.trim() && { mark: `For ${who.trim()}` }), clock }) });
      if (link) { setSending(true); const got = await s.house!.link(film.id, { who: who.trim(), days: Number(days), pass: pass.trim() || undefined, page: pageData(film, version.print, { words: words.trim(), old }) }, video); setSending(false); setAddress(got.address); setRun(null); s.linksMade++; s.emit(); return; }
      const [head, tail] = reviewPageParts(pageData(film, version.print, { words: words.trim(), old }), null), page = new Blob([head, ...base64(new Uint8Array(await video.arrayBuffer())), tail], { type: 'text/html' }), name = fileName(film.name, ` ${version.name}${who.trim() ? ` for ${who.trim()}` : ''}.html`);
      setMade({ url: URL.createObjectURL(page), name }); download(page, name); s.did('copy', name);
    } catch (e) { if (!stop.signal.aborted) setWhy(e instanceof Error ? e.message : 'The review copy could not be made.'); }
    setRun(null); setSending(false);
  };
  if (!open) return <div class="row-buttons"><Button icon="film" kind="primary" onClick={() => setOpen(true)}>Send out a review copy</Button><span class="hint">{s.shared ? 'As a link or as one file' : 'One file that opens in any browser'}. They watch, click a spot, draw, write, and approve, with no account.</span></div>;
  return <section class="look"><b>A review copy</b>
    <div class="two"><Text label="Who it is for" value={who} onChange={setWho} placeholder="Stands faintly across the picture" /><Select label="Height" value={height} options={{ 480: '480 px, small', 720: '720 px', 1080: '1080 px, large' }} onChange={setHeight} /></div>
    <Text label="What you want to say to them" area rows={2} value={words} onChange={setWords} />
    <div class="checks"><Check label="Write their name across the picture" value={mark && !!who.trim()} onChange={setMark} /><Check label="Show the scene, the timecode and the version" value={clock} onChange={setClock} />{(p.notes?.length ?? 0) > 0 && <Check label="Let them see the notes there are" value={old} onChange={setOld} />}</div>
    {s.shared?.mine && <div class="two"><Select label="The link ends after" value={days} options={{ 3: '3 days', 7: 'A week', 14: 'Two weeks', 30: '30 days', 90: '90 days' }} onChange={setDays} /><Text label="Passcode, if you want one" value={pass} onChange={setPass} hint="At least 6 characters" /></div>}
    {run ? <div class="working" role="status"><span>{sending ? 'Sending it to the server' : 'Making it'}</span><progress max={run.total} value={run.done} /><Button onClick={() => run.stop.abort()}>Stop</Button></div> : <div class="row-buttons">{s.shared?.mine && <Button kind="primary" disabled={!filmLength(p) || !who.trim() || (!!pass.trim() && pass.trim().length < 6)} tip={!who.trim() ? 'Say who it is for first' : pass.trim() && pass.trim().length < 6 ? 'Take a longer passcode' : undefined} onClick={() => void go(true)}>Make a link</Button>}<Button kind={s.shared?.mine ? undefined : 'primary'} disabled={!filmLength(p)} onClick={() => void go()}>Make a file</Button><Button kind="quiet" onClick={() => setOpen(false)}>Close</Button></div>}
    {address && <div class="verdict good"><b>The link is ready</b><code class="block">{address}</code><span class="hint">It is shown only now. What they write arrives here by itself.{pass.trim() ? ' Tell them the passcode another way.' : ''}</span><div class="row-buttons"><Button icon="copy" onClick={() => void navigator.clipboard.writeText(address).then(() => s.note('Copied.'), () => s.note('The browser did not allow copying.', 'error'))}>Copy it</Button></div></div>}
    {why && <p class="hint bad" role="alert">{why}</p>}{made && <p class="hint"><b>{made.name}</b> is in your downloads. <a href={made.url} target="_blank" rel="noopener">Look at it</a> first. They send a small notes file back, which you bring in below.</p>}
  </section>;
}

/** The film as it was, and what has changed since. */
export function VersionsTab() {
  const s = useStudio(), p = s.project, [list, setList] = useState<Version[] | null>(null), [note, setNote] = useState(''), [name, setName] = useState(''), [with_, setWith] = useState(''), [sure, setSure] = useState<string | null>(null), load = () => s.versions.list().then(setList, () => setList([]));
  useEffect(() => { void load(); }, [p.id]);
  const keep = async () => { try { const v = await s.versions.keep({ name: name || undefined, note: note || undefined }); s.note(`Kept as ${v.name}.`); setName(''); setNote(''); setWith(''); await load(); } catch (e) { s.note(e instanceof Error ? e.message : 'The version could not be kept.', 'error'); } };
  const old = list?.find((v) => v.id === with_) ?? null;
  return <div class="desk">
    <div class="keep"><Text label="What is new in it" value={note} onChange={setNote} placeholder="The ending is shorter" /><Text label="Name" value={name} onChange={setName} placeholder="The next number" /><Button icon="check" kind="primary" onClick={() => void keep()}>Keep this version</Button></div>
    {!list ? <p class="hint">Reading…</p> : !list.length ? <p class="blank">No versions yet. One is kept by itself whenever a review copy goes out.</p> : <ul class="notes">{[...list].reverse().map((v) => <li key={v.id}><div class="note-top"><b>{v.name}</b><small>{v.by ? `${v.by}, ` : ''}{when(v.at)}, {timecode(filmLength(v.project), v.project.fps)}</small></div>{v.note && <p>{v.note}</p>}{(p.approvals ?? []).filter((a) => a.print === v.print).map((a) => <p class="answer" key={a.at}><b>{a.by}</b> {a.verdict === 'approved' ? 'approved it' : 'asked for changes'}{a.words ? `: ${a.words}` : ''}</p>)}
      <div class="row-buttons"><Button on={with_ === v.id} onClick={() => setWith(with_ === v.id ? '' : v.id)}>What has changed since</Button>{sure === v.id ? <><Button kind="danger" onClick={async () => { await s.versions.forget(v); setSure(null); await load(); }}>Forget it for good</Button><Button onClick={() => setSure(null)}>Keep it</Button></> : <><Button icon="undo" onClick={() => void s.versions.back(v).then(() => s.note(`The film is ${v.name} again. Undo brings back what you had.`))}>Go back to it</Button><Button kind="quiet" icon="trash" tip={`Forget ${v.name}`} onClick={() => setSure(v.id)} /></>}</div>
      {old?.id === v.id && <Compare old={v} />}</li>)}</ul>}
    <p class="hint">Versions are kept {s.shared ? 'on the studio’s server' : 'in this browser'} and inside the film’s file. They share its pictures and sounds, so they take little room.</p>
  </div>;
}

function Compare({ old }: { old: Version }) {
  const s = useStudio(), p = s.project, changes = compare(old.project, p), at = spans(p)[s.sceneIndex].start + s.ui.frame, then = sameMoment(p, at, old.project), a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const k = 480 / p.width; void s.drawFilm(b.current!, p, at, k); if (then !== null) void s.drawFilm(a.current!, old.project, then, 480 / old.project.width); }, [old.id, p, at]);
  const go = (c: Change) => { if (c.sceneId) s.goScene(c.sceneId, Math.min(s.ui.frame, p.scenes.find((x) => x.id === c.sceneId)!.duration - 1)); };
  return <div class="compare"><div class="two"><figure>{then === null ? <span class="ph">This scene was not there</span> : <canvas ref={a} />}<figcaption>{old.name}</figcaption></figure><figure><canvas ref={b} /><figcaption>Now, {timecode(at, p.fps)}</figcaption></figure></div>
    {changes.length ? <ul>{changes.map((c, i) => <li key={i} class={c.kind}><Icon name={{ added: 'plus', gone: 'trash', moved: 'loop', changed: 'pencil' }[c.kind]} size={14} />{c.sceneId ? <button type="button" class="link" onClick={() => go(c)}>Scene {c.scene}</button> : <span>{c.kind === 'gone' && c.scene ? `Scene ${c.scene}` : 'Film'}</span>}<span>{c.text}</span></li>)}</ul> : <p class="hint">Nothing. It is the same film.</p>}</div>;
}

/** Notes on the picture in the editor: the ones of this moment, and the one being written. */
export function NotePins({ scale }: { scale: number }) {
  const s = useStudio(), p = s.project; if (s.ui.playing) return null; const near = (p.notes ?? []).filter((n) => n.state === 'open' && n.sceneId === s.scene.id && Math.abs(n.frame - s.ui.frame) <= 2);
  return <g class="note-pins">{near.map((n) => <g key={n.id}>{n.lines?.map((l, i) => <polyline key={i} fill="none" stroke="#ffd166" stroke-width={3 / scale} stroke-linecap="round" stroke-linejoin="round" points={Array.from({ length: l.length / 2 }, (_, j) => `${l[j * 2] * p.width},${l[j * 2 + 1] * p.height}`).join(' ')} />)}{n.spot && <circle cx={n.spot[0] * p.width} cy={n.spot[1] * p.height} r={9 / scale} fill="#ffd166" stroke="#221c00" stroke-width={2 / scale} />}</g>)}</g>;
}
export function NoteForm({ spot, onDone }: { spot: [number, number]; onDone: () => void }) {
  const s = useStudio(), p = s.project, [text, setText] = useState(''), add = () => { if (text.trim()) void s.say({ notes: [{ ...makeNote(p, { frame: 0, text, by: s.settings.name || 'Studio', spot }), sceneId: s.scene.id, frame: s.ui.frame }] }); onDone(); };
  return <form class="note-form" style={{ left: `${Math.min(70, spot[0] * 100)}%`, top: `${Math.min(74, spot[1] * 100)}%` }} onSubmit={(e) => { e.preventDefault(); add(); }}><textarea autofocus rows={2} aria-label="Your note" placeholder="What should change here?" value={text} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onDone(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } }} ref={(el) => el?.focus()} /><div class="row-buttons"><Button type="submit" kind="primary">Add</Button><Button kind="quiet" onClick={onDone}>Never mind</Button></div></form>;
}

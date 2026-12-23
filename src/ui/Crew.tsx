import { useEffect, useRef, useState } from 'preact/hooks';
import { BRAINS } from '../agents/models.ts';
import { STAGES, type Entry } from '../agents/team.ts';
import { Button, Icon, nice, Text, useStudio } from './common.tsx';

const NAMES: Record<string, string> = { person: 'You', director: 'Director', writer: 'Writer', designer: 'Designer', layout: 'Layout artist', animator: 'Animator', motion: 'Motion designer', sound: 'Sound designer', reviewer: 'Reviewer' };

export function Crew() {
  const s = useStudio(), team = s.team, entries = team?.entries ?? [], [text, setText] = useState(''), end = useRef<HTMLDivElement>(null), ready = !!s.settings.brain.model, busy = !!team?.busy;
  useEffect(() => { if (entries.length || s.approvals.length) end.current?.scrollIntoView({ block: 'nearest' }); }, [entries.length, s.approvals.length]);
  const send = async () => { const t = text.trim(); if (!t) return; try { const crew = await s.crew(); setText(''); await crew.ask(t); } catch (error) { s.note(error instanceof Error ? error.message : String(error), 'error'); } };
  return <div class="crew">
    <div class="crew-top"><Button icon="film" kind="primary" disabled={busy} onClick={() => s.set({ dialog: 'makefilm' })}>Make a film</Button>{busy && <Button icon="stop" kind="danger" onClick={() => team!.stop()}>Stop</Button>}{!busy && entries.length > 0 && <Button kind="quiet" onClick={() => s.resetCrew()}>New talk</Button>}</div>
    {!ready && <p class="hint">The crew needs a language model. It can run on your own computer (Ollama, LM Studio), which works offline, or at a provider with your key. <button type="button" class="link" onClick={() => s.set({ dialog: 'settings' })}>Choose one</button></p>}
    {team && team.stage >= 0 && <ol class="stages">{STAGES.map((name, i) => <li key={name} class={i < team.stage ? 'done' : i === team.stage ? 'now' : ''}>{name}</li>)}</ol>}
    <div class="log" aria-live="polite">
      {entries.length === 0 && <div class="intro"><p>Tell the director what you want. They do small changes themselves and hand bigger jobs to the writer, designer, layout artist, animator, motion designer, sound designer and reviewer.</p>
        {['Add a second scene where it starts to rain', 'Make the character look sad when the light goes out', 'Turn this table into a chart that builds up', 'Watch the film and tell me what is weak'].map((t) => <button type="button" class="suggest" key={t} onClick={() => setText(t)}>{t}</button>)}</div>}
      {entries.map((e) => <Line key={e.id} e={e} />)}
      {s.approvals.map((a) => <div class="approve" key={a.id} role="alertdialog" aria-label={a.title}><b>{NAMES[a.who] ?? 'An MCP client'} asks: {a.title.toLowerCase()}?</b><p>{Object.entries(a.args).filter(([, v]) => typeof v !== 'object').map(([k, v]) => <span key={k}><i>{nice(k)}</i> {String(v).slice(0, 300)}</span>)}</p>{a.estimate && <p class="hint">Cost: {a.estimate}</p>}<div class="row-buttons"><Button kind="primary" onClick={() => a.answer(true)}>Go ahead</Button><Button onClick={() => a.answer(false)}>No</Button></div></div>)}
      {team?.waiting && <div class="approve"><b>Next: {team.waiting.stage.toLowerCase()}</b><p>Have a look at the film so far. You can change things before the crew goes on.</p><div class="row-buttons"><Button kind="primary" onClick={() => team.waiting!.go(true)}>Go on</Button><Button onClick={() => team.waiting!.go(false)}>Stop here</Button></div></div>}
      <div ref={end} />
    </div>
    <form class="ask" onSubmit={(e) => { e.preventDefault(); void send(); }}><textarea rows={2} aria-label="Message to the director" placeholder={busy ? 'Say something while they work' : 'Ask for a change'} value={text} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(); } }} /><Button type="submit" icon="up" kind="primary" tip="Send (Enter)" disabled={!text.trim()} /></form>
    <p class="foot">{ready ? `${BRAINS[s.settings.brain.brain].label} · ${s.settings.brain.model}` : 'No model chosen'}{team && team.tokens > 0 ? ` · ${Math.round(team.tokens / 1000)}k tokens${team.cost ? ` · about $${team.cost.toFixed(2)}` : ''}` : ''}</p>
  </div>;
}
function Line({ e }: { e: Entry }) {
  if (e.kind === 'stage') return <div class={`stage-line ${e.state}`}>{e.text}</div>;
  if (e.kind === 'tool') return <details class={`tool ${e.state}`}><summary><Icon name={e.state === 'failed' ? 'close' : e.state === 'done' ? 'check' : 'spark'} size={13} /><span>{NAMES[e.who]}</span> {e.text}</summary>{e.detail && <p>{e.detail}</p>}</details>;
  return <div class={`say ${e.who === 'person' ? 'person' : ''} ${e.kind}`}>{e.who !== 'person' && <b>{NAMES[e.who]}</b>}<p>{e.text}</p></div>;
}

export function Script() {
  const s = useStudio(), p = s.project;
  return <section><Text label="Script" area rows={16} value={p.script} onChange={(v) => s.store.update('Edit script', (d) => { d.script = v; }, 'script')} placeholder={'A lighthouse at night. The lamp goes out.\n\nMINA\nNot again.'} />
    <Text label="Style notes" area rows={4} value={p.style} onChange={(v) => s.store.update('Edit style', (d) => { d.style = v; }, 'style')} placeholder="Soft gouache, warm windows against blue dusk" hint="Added to every picture and video you generate, so the film looks like one film." /></section>;
}

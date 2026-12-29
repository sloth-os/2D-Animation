import { useEffect, useRef, useState } from 'preact/hooks';
import { filmLength, spans } from '../engine/film.ts';
import { renderFilm, videosAt } from '../engine/render.ts';
import type { Project } from '../engine/types.ts';
import { download, fileName } from '../export/other.ts';
import { boardPage, planOf, readShots, rows, setSteps, setTask, shotsTable, standing, STATE_NAMES, STATES, today, type Set_, type State } from '../notes/shots.ts';
import { Button, Check, Select, studio, Text, useStudio } from './common.tsx';

const short = (d: string) => new Date(`${d}T12:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });
/** A small picture from the middle of every shot, for the printed list. */
async function pictures(p: Project): Promise<Record<string, string>> {
  const out: Record<string, string> = {}, c = document.createElement('canvas'), scale = 480 / p.width; c.width = 480; c.height = Math.round(p.height * scale); const ctx = c.getContext('2d')!, all = spans(p); await studio.media.load(p);
  for (const [i, s] of p.scenes.entries()) { const f = Math.min(filmLength(p) - 1, all[i].start + Math.floor(s.duration * 0.6)); await studio.media.seek(videosAt(p, f)); studio.media.beginFrame(); renderFilm(ctx, p, f, studio.media, { scale }); out[s.id] = c.toDataURL('image/jpeg', 0.72); await new Promise((r) => setTimeout(r)); }
  return out;
}

/** Every shot of the film: what is to be done on it, who does it, and until when. */
export function ShotsTab() {
  const s = useStudio(), p = s.project, all = rows(p), sum = standing(all), steps = planOf(p).steps, [who, setWho] = useState('*'), [open, setOpen] = useState(false), [picked, setPicked] = useState<string[]>([]), [at, setAt] = useState<string | null>(null), [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null);
  const list = all.filter((r) => (who === '*' || r.tasks.some((t) => (t.task.who ?? '') === who && t.task.state !== 'none')) && (!open || r.tasks.some((t) => t.task.state !== 'done' && t.task.state !== 'none'))), ids = picked.filter((id) => list.some((r) => r.sceneId === id)), step = at && steps.includes(at) ? at : steps[0];
  const change = (label: string, fn: (d: Project) => void, merge?: string) => { try { s.store.update(label, (d) => fn(d as Project), merge); } catch (e) { s.note(e instanceof Error ? e.message : String(e), 'error'); } };
  const bring = async (f: File) => { try { let r = { shots: 0, odd: [] as string[] }; const t = await f.text(); s.store.update('Bring in the shot list', (d) => { r = readShots(d as Project, t); }); s.note(`${r.shots} ${r.shots === 1 ? 'shot' : 'shots'} read from ${f.name}.${r.odd.length ? ` ${r.odd.slice(0, 3).join('. ')}${r.odd.length > 3 ? `, and ${r.odd.length - 3} more` : ''}.` : ''}`, r.odd.length ? 'error' : undefined); } catch (e) { s.note(e instanceof Error ? e.message : 'The table could not be read.', 'error'); } };
  const print = async () => { setBusy(true); try { download(new Blob([boardPage(p, await pictures(p))], { type: 'text/html' }), fileName(p.name, ' shot list.html')); } catch (e) { s.note(e instanceof Error ? e.message : 'The page could not be made.', 'error'); } setBusy(false); };
  return <div class="desk">
    <div class={`verdict ${sum.late || sum.changed ? 'issue' : 'good'}`}><b>{sum.done} of {sum.tasks} pieces of work are done</b><span class="hint">{[sum.late ? `${sum.late} ${sum.late === 1 ? 'is' : 'are'} late` : '', sum.changed ? `${sum.changed} ${sum.changed === 1 ? 'was' : 'were'} done before the shot changed again` : ''].filter(Boolean).join(', ') || 'Nothing is late.'}</span><progress max={sum.tasks || 1} value={sum.done} aria-label="Done" />
      {sum.people.some((x) => x.who) && <span class="hint">{sum.people.map((x) => `${x.who || 'Nobody yet'}: ${x.open}${x.days ? `, ${Math.round(x.days * 10) / 10} days` : ''}${x.next ? `, next on ${short(x.next)}` : ''}`).join('. ')}.</span>}</div>
    <div class="row-buttons"><Select label="Whose work" value={who} options={[{ id: '*', name: 'Everybody’s' }, ...sum.people.map((x) => ({ id: x.who, name: x.who || 'Nobody’s yet' }))]} onChange={setWho} /><Check label="Hide what is done" value={open} onChange={setOpen} /><Button icon="export" onClick={() => download(new Blob([shotsTable(p)], { type: 'text/csv' }), fileName(p.name, ' shots.csv'))}>Save as a table</Button><Button icon="plus" onClick={() => input.current!.click()}>Bring a table back</Button><input ref={input} type="file" hidden accept=".csv,.tsv,.txt" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void bring(f); }} /><Button icon="film" disabled={busy} onClick={() => void print()}>{busy ? 'Drawing the pictures' : 'Page with pictures'}</Button></div>
    {ids.length > 0 && <Work key={`${ids.join()}${step}`} count={ids.length} steps={steps} step={step} onStep={setAt} first={planOf(p).shots[ids[0]].tasks[step]} onDone={(o) => { change('Plan the shots', (d) => setTask(d, ids, step, o)); }} />}
    <div class="scroll-x"><table class="sheet-table shots"><thead><tr><th><input type="checkbox" aria-label="Choose all shots" checked={ids.length === list.length && list.length > 0} onChange={(e) => setPicked(e.currentTarget.checked ? list.map((r) => r.sceneId) : [])} /></th><th>Shot</th>{steps.map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{list.map((r) => <tr key={r.sceneId} class={ids.includes(r.sceneId) ? 'on' : ''}>
      <td><input type="checkbox" aria-label={`Choose shot ${r.code}`} checked={picked.includes(r.sceneId)} onChange={(e) => setPicked(e.currentTarget.checked ? [...picked, r.sceneId] : picked.filter((x) => x !== r.sceneId))} /></td>
      <td><button type="button" class="link" onClick={() => { s.stop(); s.goScene(r.sceneId, 0); s.set({ dialog: null, layerId: null, clipId: null }); }}><b>{r.code}</b> {r.name}</button><small>{r.at}, {r.seconds} s{r.notes ? `, ${r.notes} open ${r.notes === 1 ? 'note' : 'notes'}` : ''}</small></td>
      {r.tasks.map((t) => <td key={t.step}><select class={`state ${t.late ? 'late' : t.changed ? 'changed' : t.task.state}`} aria-label={`${t.step} of shot ${r.code}`} value={t.task.state} onChange={(e) => { const state = e.currentTarget.value as State; change('Plan the shots', (d) => setTask(d, [r.sceneId], t.step, { state })); }}>{STATES.map((x) => <option key={x} value={x}>{STATE_NAMES[x]}</option>)}</select><small class={t.late || t.changed ? 'bad' : ''}>{[t.task.who, t.task.state !== 'done' && t.task.due && `${t.late ? 'was due' : 'by'} ${short(t.task.due)}`, t.changed && 'changed since'].filter(Boolean).join(', ')}</small></td>)}
    </tr>)}</tbody></table></div>
    {!ids.length && <p class="hint">Tick shots to give several of them to somebody at once.</p>}
    <Steps key={steps.join()} steps={steps} onSet={(x) => change('Change the steps', (d) => setSteps(d, x))} />
  </div>;
}
function Work({ count, steps, step, onStep, first, onDone }: { count: number; steps: string[]; step: string; onStep: (s: string) => void; first?: { who?: string; due?: string; days?: number }; onDone: (o: Set_) => void }) {
  const one = count === 1 ? first : undefined, [who, setWho] = useState(one?.who ?? ''), [due, setDue] = useState(one?.due ?? ''), [days, setDays] = useState(one?.days ? String(one.days) : ''), n = Number(days.replace(',', '.'));
  // For several shots an empty field leaves what is there; for one it takes it away.
  const o: Set_ = { ...((who.trim() || one) && { who }), ...((due || one) && { due }), ...((days.trim() || one) && Number.isFinite(n) && { days: n }) };
  return <section class="look"><b>Work on {count} {count === 1 ? 'shot' : 'shots'}</b><div class="four"><Select label="Step" value={step} options={steps.map((x) => ({ id: x, name: x }))} onChange={onStep} /><Text label="Who does it" value={who} onChange={setWho} /><label class="field"><span>Until</span><input type="date" value={due} min={today()} onInput={(e) => setDue(e.currentTarget.value)} /></label><Text label="Days of work" value={days} onChange={setDays} /></div><div class="row-buttons"><Button kind="primary" disabled={!Object.keys(o).length} onClick={() => onDone(o)}>Write it down</Button></div></section>;
}
function Steps({ steps, onSet }: { steps: string[]; onSet: (s: string[]) => void }) {
  const [text, setText] = useState(steps.join(', ')), next = text.split(',').map((x) => x.trim()).filter(Boolean); useEffect(() => setText(steps.join(', ')), [steps.join()]);
  return <div class="keep-line"><Text label="Steps every shot goes through" value={text} onChange={setText} /><Button disabled={!next.length || next.join() === steps.join()} onClick={() => onSet(next)}>Change the steps</Button></div>;
}

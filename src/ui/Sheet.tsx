import { useEffect, useRef, useState } from 'preact/hooks';
import { cleared, cut, cycled, held, laid, named, paced, reversed, shows, widened } from '../engine/cels.ts';
import { TRANSFORM_PROPS, type Cel, type Layer } from '../engine/types.ts';
import { spans } from '../engine/film.ts';
import { readXdts, sheetPage, sheetTable, timedAs, toXdts } from '../export/times.ts';
import { fileName } from '../export/name.ts';
import { download } from '../export/other.ts';
import { Button, nice, useStudio } from './common.tsx';
import { copy, editCels, inView, paste } from './edit.ts';

const ROW = 19;
interface Cell { text: string; cls: string; tip?: string }
/** What stands in every frame of a column: the name of a drawing where it begins, a line where it goes on, and marks for what else happens. */
function column(layer: Layer, duration: number, names: Map<string, string> | null, cache: Map<number, Cell>) {
  const c = layer.content, end = Math.min(duration, layer.end ?? duration); if (c.type === 'drawing') {
    for (const s of shows(c.cels, end - layer.start)) { const blank = !s.cel.like && !s.cel.strokes.length; for (let f = s.from; f < Math.min(s.to, end - layer.start); f++) cache.set(f + layer.start, f === s.from ? { text: names!.get(s.cel.id) ?? '', cls: `begin ${blank ? 'blank' : ''} ${s.cel.role ?? ''} ${s.cel.like ? 'again' : ''}`, tip: blank ? 'Nothing is on show' : s.cel.role === 'key' ? 'Key drawing' : s.cel.role === 'breakdown' ? 'Breakdown' : s.cel.role === 'between' ? 'In-between' : s.cel.like ? 'Shown again' : 'Drawing' } : { text: '', cls: blank ? 'none' : 'on' }); }
  } else {
    for (let f = layer.start; f < end; f++) cache.set(f, { text: '', cls: 'on' }); const put = (f: number, text: string) => { if (f >= 0 && f < duration) cache.set(f, { text, cls: 'begin cue', tip: text }); };
    if (c.type === 'character') { for (const a of c.actions) put(Math.max(layer.start, a.frame), nice(a.action)); } else if (c.type === 'puppet') { for (const a of c.acts) put(a.frame + layer.start, nice(a.act)); for (const a of c.poses) put(a.frame + layer.start, '◆'); } else if (c.type === 'image') for (const [i, q] of (c.poses ?? []).entries()) put(q.frame + layer.start, String(i + 1)); else if ('cues' in c) for (const q of c.cues) put(q.frame + layer.start, nice(q.do));
  }
}

/** The timing sheet: a column for every layer and a row for every frame, as studios have timed drawings for ninety years. */
export function Sheet() {
  const s = useStudio(), p = s.project, ui = s.ui, scene = s.scene, body = useRef<HTMLDivElement>(null), [top, setTop] = useState(0), [tall, setTall] = useState(400), [typed, setTyped] = useState(''), layers = scene.layers.filter((l) => l.content.type !== 'group'), n = scene.duration, sel = ui.sel, v = inView();
  useEffect(() => { const el = body.current!, go = () => setTall(el.clientHeight); go(); const o = new ResizeObserver(go); o.observe(el); return () => o.disconnect(); }, []);
  useEffect(() => { const el = body.current!, y = ui.frame * ROW; if (y < el.scrollTop + ROW || y > el.scrollTop + el.clientHeight - ROW * 3) el.scrollTop = Math.max(0, y - el.clientHeight / 2); }, [ui.frame]);
  const cells = layers.map((l) => { const cache = new Map<number, Cell>(); column(l, n, l.content.type === 'drawing' ? named(l.content.cels) : null, cache); return cache; }), first = Math.max(0, Math.floor(top / ROW) - 4), last = Math.min(n, Math.ceil((top + tall) / ROW) + 4), film = spans(p)[s.sceneIndex].start, lines = p.audio.filter((c) => c.track === 'dialogue' && (c.sceneId === scene.id || !c.sceneId)), said = new Map<number, string>();
  // The words of a line stand beside the frames at which they are said.
  for (const c of lines) { const words = (c.text || c.name).split(/\s+/), from = c.sceneId ? c.start : c.start - film, all = words.join(' ').length || 1; let at = 0; words.forEach((w) => { let f = Math.round(from + (at / all) * c.duration); while (said.has(f)) f++; said.set(f, w); at += w.length + 1; }); }
  const range = sel ? [sel.from, sel.to] : v?.cel ? (() => { const q = shows(v.cels, v.end).find((x) => x.cel.id === v.cel!.id)!; return [q.from, q.to]; })() : null, busy = !!v && !!range;
  const press = (e: PointerEvent, l: Layer, f: number) => {
    e.preventDefault(); (body.current as HTMLElement).focus(); if (ui.layerId !== l.id) s.select(l.id); setTyped(''); if (l.content.type !== 'drawing') { s.seek(f); return; } const from = e.shiftKey && sel?.layer === l.id ? Math.min(sel.from, f - l.start) + l.start : f, put = (a: number, b: number) => s.set({ sel: { layer: l.id, from: Math.max(0, Math.min(a, b) - l.start), to: Math.max(1, Math.max(a, b) + 1 - l.start) } }); s.seek(f); if (e.shiftKey) put(from, f); else s.set({ sel: null });
    const go = (m: PointerEvent) => { const r = body.current!.getBoundingClientRect(), g = Math.max(l.start, Math.min(n - 1, Math.floor((m.clientY - r.top + body.current!.scrollTop) / ROW))); if (g !== from || sel) put(from, g); }, stop = () => { window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', stop); }; window.addEventListener('pointermove', go); window.addEventListener('pointerup', stop);
  };
  const act = (label: string, fn: (c: Cel[], a: number, b: number, end: number) => Cel[], keep = false) => { if (!range) return; editCels(label, (c, q) => fn(c, range[0], range[1], q.end)); if (!keep) s.set({ sel: null }); };
  /** A number typed into a cell shows that drawing there; a new number begins a new drawing. */
  const enter = () => {
    if (!v || !typed) return; const at = sel?.from ?? v.own, names = named(v.cels), known = v.cels.find((c) => !c.like && names.get(c.id) === typed);
    editCels('Show a drawing', (c, q) => { const length = sel ? sel.to - sel.from : Math.max(1, (shows(c, q.end).find((x) => at >= x.from && at < x.to)?.to ?? at + 1) - at); if (typed === '0' || typed === 'x') return cleared(c, at, at + length, q.end); const strip = { length, cels: [{ at: 0, cel: known ?? { id: 'new', frame: 0, strokes: [], name: typed }, strokes: known?.strokes ?? [] }] }; return laid(c, at, strip, q.end); }); setTyped(''); s.seek(Math.min(n - 1, v.layer.start + (sel?.to ?? at + 1))); s.set({ sel: null });
  };
  const keys = (e: KeyboardEvent) => {
    const k = e.key; if (e.ctrlKey || e.metaKey) return; const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (/^[0-9a-zA-Z]$/.test(k) && (typed || /[0-9]/.test(k))) { stop(); setTyped((t) => (t + k).slice(0, 6)); } else if (k === 'Enter') { stop(); enter(); } else if (k === 'Backspace' && typed) { stop(); setTyped((t) => t.slice(0, -1)); } else if (k === 'Escape') { stop(); setTyped(''); s.set({ sel: null }); }
    else if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); s.seek(ui.frame + (k === 'ArrowDown' ? 1 : -1)); } else if (k === 'ArrowLeft' || k === 'ArrowRight') { stop(); const i = layers.findIndex((l) => l.id === ui.layerId), to = layers[i + (k === 'ArrowRight' ? 1 : -1)]; if (to) s.select(to.id); }
  };
  const i = p.scenes.indexOf(scene), input = useRef<HTMLInputElement>(null), save = (text: string, type: string, end: string) => download(new Blob([text], { type }), fileName(`${p.name} ${i + 1} ${scene.name}`, end));
  const bring = (text: string) => { const sheet = readXdts(text)[0]; let r!: ReturnType<typeof timedAs>; s.store.update('Bring in a timing sheet', (d) => { r = timedAs(d, scene.id, sheet); }); s.note(`${r.timed.length + r.fresh.length} columns are timed.${r.toDraw ? ` ${r.toDraw} drawings are still to be drawn.` : ''}${r.unused.length ? ` Not on the sheet: ${r.unused.slice(0, 4).join(', ')}.` : ''}`); };
  const tight = range ? range[1] - range[0] : 0;
  return <aside class="timing" aria-label="Timing sheet" style={{ '--cols': layers.length + (lines.length ? 1 : 0) } as never}>
    <div class="sheet-tools" role="toolbar" aria-label="Timing">
      <span class="seg" role="group" aria-label="Every drawing stays for">{[1, 2, 3, 4].map((k) => <button type="button" key={k} disabled={!busy} title={`Every drawing in the stretch stays for ${k} ${k === 1 ? 'frame' : 'frames'}`} onClick={() => act(`On ${k}s`, (c, a, b, end) => paced(c, sel ? a : 0, sel ? b : end, k, end))}>{k}s</button>)}</span>
      <Button icon="minus" tip="One frame shorter, and what follows moves up" disabled={!busy} onClick={() => act('Shorter', (c, a, _b, end) => held(c, a, -1, end), true)} /><Button icon="plus" tip="One frame longer, and what follows moves down" disabled={!busy} onClick={() => act('Longer', (c, a, _b, end) => held(c, a, 1, end), true)} />
      <Button tip="Room for as many frames as are chosen" disabled={!busy} onClick={() => act('Insert frames', (c, a) => widened(c, a, tight))}>Insert</Button><Button tip="Take these frames out, and what follows moves up" disabled={!busy} onClick={() => act('Take frames out', cut)}>Take out</Button>
      <Button icon="loop" tip="Show the stretch again after itself, as a walk goes on" disabled={!busy || tight < 2} onClick={() => act('Repeat', (c, a, b, end) => cycled(c, a, b, 1, end))}>Repeat</Button><Button tip="And back again to where it began" disabled={!busy || tight < 3} onClick={() => act('There and back', (c, a, b, end) => cycled(c, a, b, 1, end, true))}>And back</Button><Button tip="In the opposite order" disabled={!busy || tight < 2} onClick={() => act('Turn round', reversed)}>Turn round</Button>
      <Button icon="copy" tip="Copy (Ctrl+C)" disabled={!busy} onClick={() => copy()} /><Button tip="Paste over what is here (Ctrl+V)" onClick={() => paste()}>Paste</Button><Button icon="trash" tip="Nothing on show here" disabled={!busy} onClick={() => act('Clear frames', cleared)} /><Button icon="close" kind="quiet" tip="Close the timing sheet" onClick={() => s.set({ sheet: false })} />
    </div>
    <div class="sheet-head"><span class="f">Frame</span>{lines.length > 0 && <span class="said">Said</span>}{layers.map((l) => <button type="button" key={l.id} class={ui.layerId === l.id ? 'on' : ''} title={l.name} onClick={() => s.select(l.id)}>{l.name}</button>)}</div>
    <div class="sheet-body" ref={body} tabIndex={0} onScroll={(e) => setTop(e.currentTarget.scrollTop)} onKeyDown={keys} aria-label={typed ? `Drawing ${typed}, press Enter` : 'Cells. Type the number of a drawing and press Enter'}>
      <div style={{ height: `${n * ROW}px`, position: 'relative' }}>{Array.from({ length: Math.max(0, last - first) }, (_, i) => first + i).map((f) => <div key={f} class={`r ${f === ui.frame ? 'now' : ''} ${(f + 1) % p.fps === 0 ? 'sec' : (f + 1) % (p.fps / 2) === 0 ? 'half' : ''}`} style={{ top: `${f * ROW}px` }}>
        <button type="button" class="f" onClick={() => s.seek(f)}>{f + 1}</button>{lines.length > 0 && <span class="said">{said.get(f) ?? ''}</span>}
        {layers.map((l, i) => { const c = cells[i].get(f), chosen = sel?.layer === l.id && f - l.start >= sel.from && f - l.start < sel.to, here = f === ui.frame && ui.layerId === l.id, moves = TRANSFORM_PROPS.some((k) => l.transform[k].keys.some((q) => q.frame === f)); return <span key={l.id} class={`c ${c?.cls ?? 'off'} ${chosen ? 'chosen' : ''} ${here ? 'here' : ''}`} title={c?.tip} onPointerDown={(e) => press(e, l, f)} onDblClick={() => { if (l.content.type === 'drawing' && c) s.set({ tool: 'ink' }); }}>{here && typed ? <b class="typed">{typed}</b> : c?.text ? <b>{c.text}</b> : null}{moves && <i class="moves" title="A key of its movement" />}</span>; })}
      </div>)}</div>
    </div>
    <details class="sheet-files"><summary>Files and help</summary><p class="hint">Drag over frames to choose a stretch. Type the number of a drawing and press Enter to show it there.</p><div><Button icon="export" tip="A file that Clip Studio Paint, TVPaint and OpenToonz open" onClick={() => save(toXdts(p, i), 'application/json', '.xdts')}>XDTS</Button><Button tip="A row for every frame, for a spreadsheet" onClick={() => save(sheetTable(p, i), 'text/csv', '.csv')}>Table</Button><Button tip="A page to print, six seconds to a sheet of paper" onClick={() => save(sheetPage(p, i), 'text/html', '.html')}>To print</Button><Button tip="Time the drawings of this scene as an XDTS file says" onClick={() => input.current!.click()}>Bring in</Button>
      <input ref={input} type="file" hidden accept=".xdts" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void f.text().then(bring).catch((x) => s.note(x instanceof Error ? x.message : String(x))); }} /></div></details>
  </aside>;
}

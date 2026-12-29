import { useEffect, useState } from 'preact/hooks';
import { sample } from '../engine/anim.ts';
import { TRANSFORM_PROPS } from '../engine/types.ts';
import { download, fileName } from '../export/other.ts';
import { EXTENSION } from '../storage/package.ts';
import { FLAT, type ToolName, type Ui } from '../studio.ts';
import { Button, Icon, studio, useStudio } from './common.tsx';
import { Crew, Script } from './Crew.tsx';
import { Dialogs } from './Dialogs.tsx';
import { copy, deleteSelected, duplicateLayer, editLayer, group, inView, newCel, paste, pick, setProp, step as stepCel, toggleKey } from './edit.ts';
import { Inspector } from './Inspector.tsx';
import { SharedPill, SignIn, YouPill } from './House.tsx';
import { LeftPanel } from './Panels.tsx';
import { Stage } from './Stage.tsx';
import { ToolOptions } from './Draw.tsx';
import { Sheet } from './Sheet.tsx';
import { Timeline } from './Timeline.tsx';

const TOOLS: [ToolName, string, string][] = [['select', 'Select and move', 'V'], ['pencil', 'Pencil', 'P'], ['ink', 'Ink', 'B'], ['marker', 'Marker', 'M'], ['eraser', 'Eraser', 'E'], ['fill', 'Fill: draw around the shape', 'F'], ['pour', 'Paint bucket: fill the area between lines', 'G'], ['line', 'Change lines that are drawn', 'L'], ['bend', 'Bend a drawing by its spine', 'S'], ['drop', 'Take a colour from the picture', 'I']];

export async function saveFile() { try { download(await studio.pack(), fileName(studio.project.name, EXTENSION)); studio.did('pack', studio.project.name); } catch { studio.note('The film file could not be made.', 'error'); } }

export function App() { return useStudio().outside ? <SignIn /> : <Desk />; }
function Desk() {
  const s = useStudio(), ui = s.ui, [view, setView] = useState<'stage' | 'left' | 'right'>('stage'), online = useOnline();
  useEffect(() => {
    // After a click with a pointer, give the keyboard back to the stage, so Space plays instead of pressing the button again.
    const release = (e: PointerEvent) => { const b = (e.target as HTMLElement).closest?.('.app > :not(dialog) button'); if (b) setTimeout(() => (b as HTMLElement).blur()); };
    window.addEventListener('keydown', keys); window.addEventListener('pointerup', release);
    return () => { window.removeEventListener('keydown', keys); window.removeEventListener('pointerup', release); };
  }, []);
  useEffect(() => { if (view === 'left' && ui.layerId) setView('stage'); }, [ui.layerId]);
  const drop = (e: DragEvent) => { if (e.dataTransfer?.files.length) { e.preventDefault(); void s.importFiles([...e.dataTransfer.files]); } };
  return <div class={`app view-${view}`} onDragOver={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()} onDrop={drop}>
    <header class="top">
      <button type="button" class="brand" onClick={() => s.set({ dialog: 'films' })} title="Your films"><Icon name="menu" /><b>Films</b></button>
      <input class="film-name" aria-label="Film name" value={s.project.name} onInput={(e) => s.store.update('Rename film', (d) => { d.name = e.currentTarget.value; }, 'fname')} />
      <span class={`save ${s.saveState}`} role="status">{{ saved: 'Saved here', saving: 'Saving…', failed: 'Not saved: this browser’s storage is full or blocked' }[s.saveState]}</span>
      <SharedPill /><span class="grow" />
      {!online && <span class="pill" title="Everything but generation and online models works">Offline</span>}
      {s.settings.store.where !== 'browser' && <StorePill />}
      <button type="button" class={`pill dot ${s.gatewayState.status}`} title="mm-gateway" onClick={() => s.set({ dialog: 'settings' })}><i />Gateway</button>
      {s.bridge !== 'off' && <button type="button" class="pill dot on" title="MCP clients can work on this film" onClick={() => s.set({ dialog: 'settings' })}><i />MCP</button>}
      <YouPill />
      <Button icon="undo" tip={`Undo${s.store.past.length ? `: ${s.store.past.at(-1)!.label}` : ''} (Ctrl+Z)`} disabled={!s.store.past.length || s.store.grouping} onClick={() => s.store.undo()} /><Button icon="redo" tip="Redo (Ctrl+Shift+Z)" disabled={!s.store.future.length || s.store.grouping} onClick={() => s.store.redo()} />
      <Button icon="settings" tip="Settings" onClick={() => s.set({ dialog: 'settings' })} /><Button icon="help" tip="How to make a film" onClick={() => s.set({ dialog: 'help' })} />
      <Button icon="film" tip="Delivery, and all that stands around a film" onClick={() => s.set({ dialog: 'production' })}>{s.dispatch.run ? `Making ${Math.round((s.dispatch.run.done / Math.max(1, s.dispatch.run.total)) * 100)}%` : 'Production'}</Button>
      <Button icon="eye" tip="Review the film before you send it" onClick={() => { if (!s.desk.busy && s.desk.subject.kind === 'file') s.desk.choose({ kind: 'film' }); s.set({ dialog: 'review' }); }}>Review</Button>
      <Button icon="export" kind="primary" onClick={() => s.set({ dialog: 'export' })}>Export</Button>
    </header>
    <nav class="mobile-tabs">{([['left', 'Library'], ['stage', 'Stage'], ['right', 'Details']] as const).map(([k, n]) => <button key={k} type="button" class={view === k ? 'on' : ''} onClick={() => setView(k)}>{n}</button>)}</nav>
    <LeftPanel />
    <main>
      <div class="tools" role="toolbar" aria-label="Tools">
        {TOOLS.map(([t, label, key]) => <Button key={t} icon={t} tip={`${label} (${key})`} on={ui.tool === t} onClick={() => s.set({ tool: t })} />)}
        <Button icon="note" tip="Write a note on the picture (T)" on={ui.tool === 'note'} onClick={() => s.set({ tool: ui.tool === 'note' ? 'select' : 'note' })} />
        <Button icon="camera" tip="Show the camera’s frame (C)" on={ui.showCamera} onClick={() => s.set({ showCamera: !ui.showCamera, ...(!ui.showCamera && { camera: true, layerId: null, clipId: null, right: 'inspect' as const }) })} />
      </div>
      <div class="tool-row"><ToolOptions /></div>
      <div class="desk-row"><Stage />{ui.sheet && <Sheet />}</div>
    </main>
    <aside class="panel right" aria-label="Details">
      <nav class="tabs" role="tablist">{([['inspect', 'settings', 'Details'], ['crew', 'crew', 'AI crew'], ['script', 'text', 'Script']] as [Ui['right'], string, string][]).map(([id, icon, label]) => <button key={id} type="button" role="tab" aria-selected={ui.right === id} class={ui.right === id ? 'on' : ''} onClick={() => s.set({ right: id })}><Icon name={icon} size={17} /><span>{label}</span>{id === 'crew' && (s.approvals.length > 0 || s.team?.waiting) && <em>!</em>}</button>)}</nav>
      <div class="scroll">{ui.right === 'inspect' ? <Inspector /> : ui.right === 'crew' ? <Crew /> : <Script />}</div>
    </aside>
    <Timeline />
    <Dialogs />
    {ui.toast && <div class={`toast ${ui.toast.kind}`} role={ui.toast.kind === 'error' ? 'alert' : 'status'}>{ui.toast.text}{ui.toast.action && <button type="button" onClick={() => { ui.toast!.action!.run(); s.set({ toast: null }); }}>{ui.toast.action.label}</button>}<Button icon="close" kind="quiet" tip="Close" onClick={() => s.set({ toast: null })} /></div>}
  </div>;
}

/** Is the material safe on the person's server? */
function StorePill() {
  const s = useStudio(), k = s.keeper, n = k?.left ?? 0, state = !k ? 'unreachable' : k.state === 'saved' ? 'on' : k.state === 'working' ? 'checking' : 'unreachable';
  const text = !k ? 'Sign in to server' : k.state === 'saved' ? 'On server' : k.state === 'working' ? (n ? `Saving ${n}` : 'On server') : k.state === 'refused' ? 'Server says no' : k.state === 'full' ? 'Server is full' : n ? `${n} waiting` : 'Server away';
  return <button type="button" class={`pill dot ${state}`} title={!k ? s.storeWhy : k.state === 'saved' ? 'All material is on your WebDAV server' : k.state === 'working' ? 'Saving material on your WebDAV server' : `${k.why} Your work is safe in this browser, and goes to the server later.`} onClick={() => s.set({ dialog: 'settings' })}><i />{text}</button>;
}

function useOnline() {
  const [on, set] = useState(navigator.onLine !== false);
  useEffect(() => { const f = () => set(navigator.onLine !== false); window.addEventListener('online', f); window.addEventListener('offline', f); return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); }; }, []);
  return on;
}

function keys(e: KeyboardEvent) {
  const s = studio, el = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !['checkbox', 'radio', 'range', 'color'].includes((el as HTMLInputElement).type) || el.isContentEditable;
  const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  if (mod && key === 's') { e.preventDefault(); void saveFile(); return; }
  if (typing || s.ui.dialog) return;
  const done = (fn: () => void) => { e.preventDefault(); fn(); };
  if (mod) {
    if (key === 'z') done(() => (e.shiftKey ? s.store.redo() : s.store.undo())); else if (key === 'y') done(() => s.store.redo()); else if (key === 'd') done(duplicateLayer); else if (key === 'g') done(group);
    else if (key === 'c' || key === 'x') { if (!String(getSelection() ?? '') && copy(key === 'x')) e.preventDefault(); } else if (key === 'v') { if (paste(e.shiftKey)) e.preventDefault(); } else if (key === 'a' && s.ui.tool === 'line') done(() => pick((inView()?.strokes ?? []).map((_, i) => i)));
    return;
  }
  if (e.altKey && key.startsWith('arrow') && s.layer && !s.layer.locked) {
    const step = e.shiftKey ? 20 : 2, x = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0, y = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0, t = s.layer.transform;
    done(() => { if (x) setProp(s.layer!, 'x', sample(t.x, s.ui.frame) + x); if (y) setProp(s.layer!, 'y', sample(t.y, s.ui.frame) + y); }); return;
  }
  if (e.altKey) return;
  // Enter and Space belong to a focused button; only the stage and the page itself play with Space.
  if (key === ' ') { if (el.tagName !== 'BUTTON' && el.tagName !== 'SUMMARY') done(() => s.play(e.shiftKey ? 'film' : 'scene')); return; }
  const step = e.shiftKey ? 10 : 1;
  switch (key) {
    case 'arrowleft': done(() => s.seek(s.ui.frame - step)); break;
    case 'arrowright': done(() => s.seek(s.ui.frame + step)); break;
    case 'home': done(() => s.seek(0)); break;
    case 'end': done(() => s.seek(s.scene.duration - 1)); break;
    case 'delete': case 'backspace': done(deleteSelected); break;
    case 'n': done(() => newCel(e.shiftKey)); break;
    case 'k': if (s.layer) done(() => toggleKey(s.layer!, [...TRANSFORM_PROPS], false)); break;
    case 'h': if (s.layer) done(() => editLayer(s.layer!.id, 'Show or hide', (l) => { l.visible = !l.visible; })); break;
    case 'c': done(() => s.set({ showCamera: !s.ui.showCamera })); break;
    case '[': done(() => s.set({ size: Math.max(1, Math.round(s.ui.size * 0.8)) })); break;
    case ']': done(() => s.set({ size: Math.min(120, Math.max(s.ui.size + 1, Math.round(s.ui.size * 1.25))) })); break;
    case 't': done(() => s.set({ tool: 'note' })); break;
    case ',': case '<': done(() => stepCel(-1)); break;
    case '.': case '>': done(() => stepCel(1)); break;
    case '0': done(() => s.set({ board: FLAT })); break;
    case '+': case '=': done(() => s.set({ board: { ...s.ui.board, zoom: Math.min(40, s.ui.board.zoom * 1.25) } })); break;
    case '-': case '_': done(() => s.set({ board: { ...s.ui.board, zoom: Math.max(0.1, s.ui.board.zoom / 1.25) } })); break;
    case 'r': done(() => s.set({ board: { ...s.ui.board, turn: (s.ui.board.turn + (e.shiftKey ? -15 : 15) + 360) % 360 } })); break;
    case 'x': done(() => s.set({ board: { ...s.ui.board, flip: !s.ui.board.flip } })); break;
    case 'escape': done(() => { if (s.ui.picked) { s.set({ picked: null }); return; } if (s.ui.sel) { s.set({ sel: null }); return; } if (s.ui.tool !== 'select') s.set({ tool: 'select' }); else s.select(null); }); break;
    default: { const t = TOOLS.find(([, , k]) => k.toLowerCase() === key); if (t) done(() => s.set({ tool: t[0] })); }
  }
}

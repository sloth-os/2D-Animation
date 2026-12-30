import { SOURCE } from '../about.ts';
import type { ButtonHTMLAttributes, ComponentChildren } from 'preact';
import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { sample } from '../engine/anim.ts';
import { FONTS } from '../engine/fonts.ts';
import { paint } from '../engine/motion/theme.ts';
import type { Anim } from '../engine/types.ts';
import { Studio } from '../studio.ts';

export const studio = new Studio();
/** Redraw this component whenever anything in the studio changes. */
export function useStudio() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => studio.subscribe(() => bump(undefined as never)), []);
  return studio;
}

const PATHS: Record<string, string> = {
  chart: 'M4 4v16h16M9 16v-5M13 16V7M17 16v-3', diagram: 'M4 5h6v5H4zM14 14h6v5h-6zM10 7.500h4a3 3 0 013 3V14', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5', formula: 'M17 5H7l6 7-6 7h10', curve: 'M4 4v16h16M5 16c4 0 4-9 8-9 3 0 3 6 7 6', screen: 'M3 5h18v14H3zM3 9h18M6 7h.010M8.500 7h.010', number: 'M9 4L7 20M17 4l-2 16M4 9h16M4 15h16', theme: 'M12 3a9 9 0 100 18c1.500 0 2-1 1.500-2.200-.600-1.500.400-2.800 2-2.800H18a3 3 0 003-3c0-5.500-4-10-9-10zM8 10v.100M12 7.500v.100M16 10v.100',
  play: 'M7 4.5v15l12-7.5z', pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', stop: 'M6 6h12v12H6z', first: 'M6 5v14M19 5l-9 7 9 7z', last: 'M18 5v14M5 5l9 7-9 7z', prev: 'M15 5l-8 7 8 7', next: 'M9 5l8 7-8 7',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3', plus: 'M12 5v14M5 12h14', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z', eyeOff: 'M3 3l18 18M10 6a9 9 0 012-.2c6 0 10 6.2 10 6.2a18 18 0 01-3 3.500M6 7.500A18 18 0 002 12s4 6.500 10 6.500c1.300 0 2.500-.300 3.600-.800', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3', unlock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 016.600-1.600',
  select: 'M5 3l14 8-6 1.500L10 19z', pencil: 'M4 20l1-5L16 4l4 4L9 19zM13.500 6.500l4 4', ink: 'M12 3l5 9-5 9-5-9zM12 12v9', marker: 'M7 3h10v8l-3 4v6h-4v-6l-3-4z', eraser: 'M8 20h12M5 15l9-10 6 6-8 9H9z', fill: 'M4 12l8-8 8 8-8 8zM20 16s2 2.500 2 4a2 2 0 01-4 0c0-1.500 2-4 2-4z',
  camera: 'M3 7h11v10H3zM14 11l7-4v10l-7-4', film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4', crew: 'M8 11a3 3 0 100-6 3 3 0 000 6zM16 11a3 3 0 100-6 3 3 0 000 6zM2.500 19c0-3 2.500-5 5.500-5s5.500 2 5.500 5M14.500 14.300c3.500-1 7 1.200 7 4.700',
  export: 'M12 15V4M7.500 8L12 3.500 16.500 8M5 14v6h14v-6', settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100', help: 'M9 9a3 3 0 114.500 2.600c-1 .600-1.500 1.200-1.500 2.400M12 17.500v.100M12 3a9 9 0 100 18 9 9 0 000-18z',
  note: 'M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5',
  minus: 'M5 12h14', pan: 'M8 12V6.500a1.500 1.500 0 013 0V11V4.500a1.500 1.500 0 013 0V11V5.500a1.500 1.500 0 013 0V12v-3.500a1.500 1.500 0 013 0V15c0 4-2.500 6-6 6-3 0-4.500-1-6-3.500L4.500 14c-.800-1.400 1-2.600 2-1.400z', turn: 'M20 12a8 8 0 11-2.500-5.800M20 3v4.500h-4.500', line: 'M4 18C8 4 14 22 20 6M10 9.500h4v4h-4z', pour: 'M5 11l7-7 8 8-7 7zM5 11h14M12 4L9.500 1.500M21 15s1.500 2.200 1.500 3.500a1.500 1.500 0 01-3 0C19.500 17.200 21 15 21 15z', bend: 'M6 20c0-6 2-7 6-8s6-3 6-8M6 20h.010M12 12h.010M18 4h.010', drop: 'M14 6l4 4M12 8l4 4-8 8H4v-4zM15 5l2-2a1.800 1.800 0 012.600 0l1.400 1.400a1.800 1.800 0 010 2.600l-2 2', group: 'M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 8h5v5H8zM11 11h5v5h-5z', between: 'M4 6v12M20 6v12M9 9v6M12 9v6M15 9v6', sheet: 'M4 4h16v16H4zM4 9h16M4 14h16M10 4v16M15 4v16', wave: 'M3 12c3-6 6 6 9 0s6 6 9 0',
  close: 'M6 6l12 12M18 6L6 18', mic: 'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4', spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', key: 'M12 5l7 7-7 7-7-7z', loop: 'M5 12V9a3 3 0 013-3h9M14 3l3 3-3 3M19 12v3a3 3 0 01-3 3H7M10 21l-3-3 3-3', onion: 'M9 6a6 6 0 100 12A6 6 0 009 6zM15 6a6 6 0 110 12', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.500v.100', sound: 'M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 010 6', menu: 'M4 7h16M4 12h16M4 17h16', check: 'M5 12.500l4.500 4.500L19 7', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', text: 'M5 6h14M12 6v13', shapes: 'M4 13h7v7H4zM16.500 13a3.500 3.500 0 100 7 3.500 3.500 0 000-7zM12 3l4 7H8z', flip: 'M12 4v16M9 8l-5 8h5zM15 8l5 8h-5z',
};
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const solid = name === 'play' || name === 'pause' || name === 'stop';
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={solid ? 'currentColor' : 'none'} stroke="currentColor" stroke-width={solid ? 0 : 1.8} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
type ButtonProps = ButtonHTMLAttributes & { icon?: string; tip?: string; on?: boolean; kind?: 'primary' | 'quiet' | 'danger'; children?: ComponentChildren };
export function Button({ icon, tip, on, kind, children, class: cls, ...rest }: ButtonProps) {
  return <button type="button" title={tip} aria-label={children ? undefined : tip} aria-pressed={on === undefined ? undefined : on} class={`btn ${kind ?? ''} ${children ? '' : 'only-icon'} ${on ? 'on' : ''} ${cls ?? ''}`} {...rest}>{icon && <Icon name={icon} />}{children}</button>;
}

export function Num({ label, value, onChange, step = 1, min, max, suffix, digits = 0 }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string; digits?: number }) {
  const [text, setText] = useState<string | null>(null), shown = String(Math.round(value * 10 ** digits) / 10 ** digits);
  const commit = (raw: string) => { const v = Number(raw.replace(',', '.')); if (raw.trim() && Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))); };
  return <label class="field num"><span>{label}</span><span class="box"><input type="number" value={text ?? shown} step={step} min={min} max={max}
    onInput={(e) => { setText(e.currentTarget.value); commit(e.currentTarget.value); }} onBlur={() => setText(null)} />{suffix && <i>{suffix}</i>}</span></label>;
}
export function Text({ label, value, onChange, area, placeholder, type = 'text', rows = 3, hint }: { label: string; value: string; onChange: (v: string) => void; area?: boolean; placeholder?: string; type?: 'text' | 'password' | 'url'; rows?: number; hint?: string }) {
  return <label class="field"><span>{label}</span>{area ? <textarea rows={rows} value={value} placeholder={placeholder} onInput={(e) => onChange(e.currentTarget.value)} /> : <input type={type as 'text'} value={value} placeholder={placeholder} autocomplete="off" spellcheck={type === 'text'} onInput={(e) => onChange(e.currentTarget.value)} />}{hint && <small>{hint}</small>}</label>;
}
export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[] | Record<T, string> | { id: T; name: string }[]; onChange: (v: T) => void }) {
  const list = Array.isArray(options) ? (options as (T | { id: T; name: string })[]).map((o) => (typeof o === 'string' ? { id: o, name: nice(o) } : o)) : Object.entries(options as Record<T, string>).map(([id, name]) => ({ id: id as T, name: name as string }));
  return <label class="field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.currentTarget.value as T)}>{list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>;
}
/** A theme colour such as @accent as the colour it stands for now. */
const plain = (value: string) => paint(studio.project.theme, value);
export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label class="field color"><span>{label}</span><input type="color" value={/^#[0-9a-f]{6}$/i.test(plain(value)) ? plain(value) : '#000000'} onInput={(e) => onChange(e.currentTarget.value)} /></label>;
}
export function Check({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return <label class="field check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.currentTarget.checked)} /><span>{label}{hint && <small>{hint}</small>}</span></label>;
}
/** A number that can be animated: the diamond sets or clears a key at the current frame. */
export function AnimNum({ label, anim, frame, onChange, onKey, ...rest }: { label: string; anim: Anim; frame: number; onChange: (v: number) => void; onKey: (has: boolean) => void; step?: number; min?: number; max?: number; digits?: number; suffix?: string }) {
  const has = anim.keys.some((k) => k.frame === frame), moving = anim.keys.length > 0;
  return <div class="anim"><Num label={label} value={sample(anim, frame)} onChange={onChange} {...rest} /><button type="button" class={`diamond ${has ? 'here' : moving ? 'moving' : ''}`} title={has ? `Remove the ${label.toLowerCase()} key here` : `Set a ${label.toLowerCase()} key here`} aria-label={has ? `Remove the ${label} key here` : `Set a ${label} key here`} onClick={() => onKey(has)}><Icon name="key" size={14} /></button></div>;
}
/** The studio's letters, and those that came with the film. */
export const lettersOf = (p: { assets: { id: string; name: string; kind: string }[] }) => [...Object.keys(FONTS).map((id) => ({ id, name: nice(id) })), ...p.assets.filter((a) => a.kind === 'font').map((a) => ({ id: `font-${a.id}`, name: a.name }))];
/** Start a sentence with a capital and leave the rest alone. */
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const nice = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').toLowerCase() : s);

export function Dialog({ title, children, wide, onClose, footer }: { title: string; children: ComponentChildren; wide?: boolean; onClose: () => void; footer?: ComponentChildren }) {
  // Only a press that begins outside closes it: a line drawn past the edge must not.
  const ref = useRef<HTMLDialogElement>(null), outside = useRef(false);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal?.(); return () => d.close?.(); }, []);
  return <dialog ref={ref} class={wide ? 'wide' : ''} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { outside.current = e.target === ref.current; }} onClick={(e) => { if (e.target === ref.current && outside.current) onClose(); }}>
    <div class="sheet"><header><h2>{title}</h2><Button icon="close" tip="Close" kind="quiet" onClick={onClose} /></header><div class="body">{children}</div>{footer && <footer>{footer}</footer>}</div>
  </dialog>;
}

/** Under which license the studio is, and where its source lies: the open license asks to show both to everybody who uses it. */
export function LicenseLine() {
  const source = useStudio().companion?.source ?? SOURCE, link = (to: string, text: string) => <a href={to} target="_blank" rel="noopener">{text}</a>;
  return <p class="hint">2D Animation Studio, © 2026 sloth-os. {source ? <>Free under the {link('./license.txt', 'GNU AGPL, version 3')}, with no warranty. {link(source, 'Its source')}.</> : <>{link('./license.txt', 'License')}.</>} What you make with it is yours. {link('./third-party.txt', 'Work by others')} in it.</p>;
}

/** Follow a pointer from press to release. */
export function drag(e: PointerEvent, move: (dx: number, dy: number, e: PointerEvent) => void, end?: (moved: boolean) => void) {
  e.preventDefault();
  const x = e.clientX, y = e.clientY; let moved = false;
  const go = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; if (!moved && Math.hypot(m.clientX - x, m.clientY - y) < 3) return; moved = true; move(m.clientX - x, m.clientY - y, m); };
  const stop = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); end?.(moved); };
  window.addEventListener('pointermove', go); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
}

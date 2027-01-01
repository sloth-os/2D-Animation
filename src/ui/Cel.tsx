import type { Draft } from 'immer';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LEGS, SHOES, SLEEVES, TOPS, type CelLook } from '../engine/cel/body.ts';
import { CELS } from '../engine/cel/clean.ts';
import { CUTS, EARS } from '../engine/cel/head.ts';
import { portrait, PORTRAIT_POSES } from '../engine/cel/portrait.ts';
import type { Fighter } from '../engine/space/act.ts';
import { put } from '../engine/space/paint.ts';
import { Check, Color, drag, nice, Num, Select } from './common.tsx';

/** One drawn person, in a small picture of their own. */
export function CelPicture({ cel, build, wide, tall, yaw, near, pose }: { cel: CelLook; build: Fighter['build']; wide: number; tall: number; yaw?: number; near?: boolean; pose?: keyof typeof PORTRAIT_POSES }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current!, r = Math.min(2, devicePixelRatio || 1); c.width = wide * r; c.height = tall * r; const x = c.getContext('2d')!; x.setTransform(r, 0, 0, r, (wide * r) / 2, (tall * r) / 2); put(x, portrait(cel, build, [wide, tall], { yaw, near, pose })); }, [cel, build, wide, tall, yaw, near, pose]);
  return <canvas ref={ref} style={{ width: `${wide}px`, height: `${tall}px` }} aria-hidden="true" />;
}
type Loose = 'sash' | 'cape' | 'bag' | 'scarf' | 'gloves';
const LOOSE: [Loose, string, string][] = [['sash', 'Sash', '#35525c'], ['cape', 'Cape', '#b8413f'], ['bag', 'Satchel', '#8a5a3c'], ['scarf', 'Scarf', '#d8483c'], ['gloves', 'Gloves', '#6b4a34']];

/** How a person looks who is drawn like in an animated film: pick somebody to start from, then change face, hair and clothes. */
export function CelEditor({ fighter: f, pick, set }: { fighter: Fighter; pick: (key: string) => void; set: (label: string, fn: (c: Draft<CelLook>) => void, merge?: string) => void }) {
  const [yaw, turn] = useState(-25), [near, close] = useState(false), [pose, stand] = useState<keyof typeof PORTRAIT_POSES>('stand'), c = f.cel;
  const people = <div class="cel-people">{Object.entries(CELS).map(([k, v]) => <button type="button" key={k} title={v.label} onClick={() => pick(k)}><CelPicture cel={v.cel} build={v.build} wide={58} tall={84} /><span>{v.label}</span></button>)}</div>;
  if (!c) return people; const h = c.head, w = c.wear, hue = (label: string, value: string, fn: (x: Draft<CelLook>, v: string) => void) => <Color label={label} value={value} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && set('Change a colour', (x) => fn(x, v), `cel-${label}`)} />, num = (label: string, value: number, min: number, max: number, fn: (x: Draft<CelLook>, v: number) => void) => <Num label={label} digits={2} step={0.05} min={min} max={max} value={value} onChange={(v) => set(`Change ${label.toLowerCase()}`, (x) => fn(x, v), `cel-${label}`)} />;
  return <div class="cel-editor">
    <div class="cel-stage" onPointerDown={(e) => { const from = yaw; drag(e, (dx) => turn(Math.round(from + dx * 0.8))); }}><CelPicture cel={c} build={f.build} wide={248} tall={248} yaw={yaw} near={near} pose={pose} /></div>
    <p class="hint">Drag the picture to turn {f.name} round.</p>
    <div class="chips"><button type="button" class={near ? 'on' : ''} onClick={() => close(!near)}>Close up</button>{(Object.keys(PORTRAIT_POSES) as (keyof typeof PORTRAIT_POSES)[]).map((k) => <button type="button" key={k} class={pose === k ? 'on' : ''} onClick={() => stand(k)}>{nice(k)}</button>)}</div>
    <details><summary>Start from somebody else</summary>{people}</details>
    <h4>Face and hair</h4>
    <div class="hues">{hue('Skin', h.skin, (x, v) => { x.head.skin = v; })}{hue('Hair', h.hair, (x, v) => { x.head.hair = v; })}{hue('Eyes', h.eyes, (x, v) => { x.head.eyes = v; })}{h.tie && hue('Hair band', h.tie, (x, v) => { x.head.tie = v; })}</div>
    <div class="two"><Select label="Hair" value={h.cut} options={CUTS} onChange={(v) => set('Change hair', (x) => { x.head.cut = v; })} /><Select label="Ears" value={h.ears} options={EARS} onChange={(v) => set('Change ears', (x) => { x.head.ears = v; })} /></div>
    <div class="two">{num('Age', h.age, 0, 1, (x, v) => { x.head.age = v; })}{num('Wild hair', h.wild, 0, 1, (x, v) => { x.head.wild = v; })}</div>
    <div class="two">{num('Eye size', h.eye.size, 0.5, 1.6, (x, v) => { x.head.eye.size = v; })}{num('Eye slant', h.eye.slant, -1, 1, (x, v) => { x.head.eye.slant = v; })}</div>
    <div class="two">{num('Face width', h.wide, -1, 1, (x, v) => { x.head.wide = v; })}{num('Brows', h.brow.thick, 0, 3, (x, v) => { x.head.brow.thick = v; })}</div>
    <h4>Clothes</h4>
    <div class="hues">{hue('Top', w.color, (x, v) => { x.wear.color = v; })}{hue('Trim', w.trim, (x, v) => { x.wear.trim = v; })}{hue('Collar inside', w.inner, (x, v) => { x.wear.inner = v; })}{hue('Legs', w.bottom, (x, v) => { x.wear.bottom = v; })}{hue('Shoes', w.shoe, (x, v) => { x.wear.shoe = v; })}{hue('Soles', w.sole, (x, v) => { x.wear.sole = v; })}</div>
    <div class="two"><Select label="Top" value={w.top} options={TOPS} onChange={(v) => set('Change the top', (x) => { x.wear.top = v; })} /><Select label="Sleeves" value={w.sleeve} options={SLEEVES} onChange={(v) => set('Change sleeves', (x) => { x.wear.sleeve = v; })} /></div>
    <div class="two"><Select label="Legs" value={w.legs} options={LEGS} onChange={(v) => set('Change trousers', (x) => { x.wear.legs = v; })} /><Select label="Shoes" value={w.shoes} options={SHOES} onChange={(v) => set('Change shoes', (x) => { x.wear.shoes = v; })} /></div>
    <div class="two">{num('Length', w.long, 0, 1, (x, v) => { x.wear.long = v; })}{num('Shoulders', c.shoulders, 0.7, 1.4, (x, v) => { x.shoulders = v; })}</div>
    {LOOSE.map(([k, label, color]) => <div class="two" key={k}><Check label={label} value={!!w[k]} onChange={(v) => set(`Change ${label.toLowerCase()}`, (x) => { if (v) x.wear[k] = color; else delete x.wear[k]; })} />{w[k] ? hue(label, w[k]!, (x, v) => { x.wear[k] = v; }) : <span />}</div>)}
    <div class="two"><Check label="Tail" value={!!w.tail} onChange={(v) => set('Change the tail', (x) => { if (v) x.wear.tail = { kind: 'fox', color: x.head.hair, tip: '#fbf3e2' }; else delete x.wear.tail; })} />{w.tail ? hue('Tail', w.tail.color, (x, v) => { x.wear.tail!.color = v; }) : <span />}</div>
    <div class="two"><Check label="Light of the place" value={!!c.air} onChange={(v) => set('Change the light', (x) => { if (v) x.air = { color: '#6a7fc0', much: 0.3 }; else delete x.air; })} />{c.air ? hue('Light', c.air.color, (x, v) => { x.air!.color = v; }) : <span />}</div>
    {c.air && num('How much light', c.air.much, 0, 1, (x, v) => { x.air!.much = v; })}
    <h4>Shade</h4>
    <div class="two">{num('Shade', c.lit?.shade ?? 0, 0, 1, (x, v) => { if (v > 0 || x.lit?.rim) x.lit = { ...x.lit, shade: v }; else delete x.lit; })}<Check label="Bright edge" value={!!c.lit?.rim} onChange={(v) => set('Change the bright edge', (x) => { if (v) x.lit = { shade: x.lit?.shade ?? 0, rim: { color: '#fff0c8', much: 0.7 } }; else if (x.lit?.shade) delete x.lit.rim; else delete x.lit; })} /></div>
    {c.lit?.rim && <div class="two">{hue('Edge colour', c.lit.rim.color, (x, v) => { x.lit!.rim!.color = v; })}{num('How bright', c.lit.rim.much, 0, 1, (x, v) => { x.lit!.rim!.much = v; })}</div>}
    <p class="hint">Shade lies on the side away from the light of the scene, so it goes round as the camera does.</p>
  </div>;
}

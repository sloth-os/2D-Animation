import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bringFigure, readFigure } from '../src/engine/space/bring.ts';
import { cleanSpace, newFighter, newSpace } from '../src/engine/space/clean.ts';
import { figures, looseOf, openFigure, packFigure, type Dots, type Figure } from '../src/engine/space/figure.ts';
import { momentsAt, newShot, putSpace, spaceAt, spaceStrokes, type Space } from '../src/engine/space/index.ts';
import { len, sub } from '../src/engine/space/vec.ts';
import { openGltf } from '../src/engine/space/gltf.ts';
import { man } from '../scripts/models.ts';

const look = async (b: Uint8Array): Promise<Dots> => { const i = await loadImage(Buffer.from(b)), c = createCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height) as unknown as Dots; };
const scene = (o: Partial<Space> = {}, model = 'man'): Space => { const s = cleanSpace(newSpace(640, 360, { fighters: [{ ...newFighter({ id: 'a', at: [-0.8, 0], facing: 90 }), model }, newFighter({ id: 'b', at: [0.8, 0], facing: -90 })], beats: [{ id: '1', frame: 24, who: 'a', to: 'b', do: 'cross' }], shots: [newShot({ id: 's' })], ...o }), 640, 360); return Object.freeze(s); };

describe('a character from another program', () => {
  let f: Figure; beforeAll(async () => { f = await readFigure(man({ vrm: true }), 'Man', look); figures.set('man', f); }); afterAll(() => figures.drop('man'));
  it('is measured as it was built', () => { expect(f.height).toBeCloseTo(2, 3); expect(f.spans.upper).toBeCloseTo(0.15, 3); expect(f.spans.fore).toBeCloseTo(0.14, 3); expect(f.spans.thigh).toBeCloseTo(0.23, 3); expect(f.spans.shin).toBeCloseTo(0.22, 3); expect(f.paints).toEqual(['#7f3333']); expect(f.chains.length).toBe(1); });
  it('says what its maker allows', () => { expect(f.terms.join(' ')).toContain('Made by Nobody.'); expect(f.terms.join(' ')).toContain('does not allow very violent scenes'); expect(f.terms.join(' ')).toContain('wants to be named'); });
  it('comes back the same from its small form', () => { const g = openFigure(packFigure(f)); expect(g.bones).toEqual(f.bones); expect(Math.max(...Array.from(f.at, (v, i) => Math.abs(v - g.at[i])))).toBeLessThan(1e-4); expect([...g.tri]).toEqual([...f.tri]); expect(() => openFigure(packFigure(f).slice(0, 200))).toThrow(); });
  it('is found by its shape when its joints have no telling names, and says so when nothing fits', async () => { let n = 0; const g = await readFigure(man({ names: () => `Bone.${n++}` }), 'x', look); for (const k of ['upper', 'fore', 'thigh', 'shin'] as const) expect(g.spans[k]).toBeCloseTo(f.spans[k], 3); expect(g.bones.find((b) => b.part === 'upper_l')!.p[0]).toBeGreaterThan(0); expect(() => openGltf(new Uint8Array(40))).toThrow('not a GLB'); });
  it('keeps its flat colours and drops the grain of its pictures', async () => { const c = createCanvas(64, 64), x = c.getContext('2d'); for (let i = 0; i < 4096; i++) { const u = i % 64, v = Math.floor(i / 64), n = ((i * 7919) % 5) - 2; x.fillStyle = u < 32 ? `rgb(${40 + n},${90 + n},${200 + n})` : `rgb(${240 + n},${190 + n},${150 + n})`; x.fillRect(u, v, 1, 1); } const g = await readFigure(man({ paint: c.toBuffer('image/png') }), 'x', look); expect(g.paints.length).toBe(2); });
  it('fights with its own limbs, and its blow lands', () => {
    const s = scene(), m = momentsAt(s, 24).get('a')!.body, H = m.size, a = m.arms[1]; expect(len(sub(a.shoulder, a.elbow))).toBeCloseTo(0.15 * H, 3); expect(len(sub(a.elbow, a.wrist))).toBeCloseTo(0.14 * H, 3); const foe = momentsAt(s, 24).get('b')!.body, hand = Math.min(...m.arms.map((q) => len(sub(q.wrist, foe.head)))); expect(hand).toBeLessThan(0.24 * H);
    for (const k of [0, 1]) expect(m.legs[k].ankle[1]).toBeGreaterThan(0.02);
  });
  it('is drawn as flat shapes and ink that can be put on paper', () => {
    const s = scene(), marks = spaceAt(s, 12), own = marks.filter((m) => m.who === 'a'), areas = own.filter((m) => 'polys' in m), lines = own.filter((m) => 'line' in m); expect(areas.length).toBeGreaterThan(8); expect(lines.length).toBeGreaterThan(4); expect(new Set(areas.map((m) => m.color)).size).toBeLessThan(6);
    const c = createCanvas(640, 360), x = c.getContext('2d'); x.translate(320, 180); putSpace(x as never, own); const d = x.getImageData(0, 0, 640, 360).data; let red = 0, all = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { all++; if (d[i] > d[i + 2] * 1.2) red++; } expect(all).toBeGreaterThan(1500); expect(red / all).toBeGreaterThan(0.6);
    const st = spaceStrokes(own); expect(st.some((q) => q.tool === 'fill')).toBe(true); expect(st.some((q) => q.tool === 'ink')).toBe(true); expect(JSON.stringify(st)).not.toContain('null');
  });
  it('is hidden by what stands before it, limb by limb', () => { const s = scene({ things: [{ id: 't', name: 'Wall', kind: 'wall', at: [-0.8, 0, 1.2], size: [2, 1.2, 0.3], turn: 0, color: '#888888', firm: true }], shots: [newShot({ id: 's', view: 'free', at: [0, 1.2, 6], look: [0, 1, 0] })] }), marks = spaceAt(s, 5), at = marks.findIndex((m) => m.who === 't'), last = marks.map((m) => m.who).lastIndexOf('a'); expect(at).toBeGreaterThan(-1); expect(last).toBeLessThan(at); });
  it('has hair that lags behind, and a mouth that opens', () => { const s = scene(), b = momentsAt(s, 24).get('a')!.body, [q] = looseOf(f, b); expect(q.links).toBe(3); expect(q.root[1]).toBeGreaterThan(b.neck[1]); expect(f.looks.aa.i.length).toBe(24); });
  it('gives way to our own figure while it is not there', () => { const s = scene({}, 'gone'); expect(spaceAt(s, 5).filter((m) => m.who === 'a').length).toBeGreaterThan(20); });
  it('brings the movements that came with it, also without a body', async () => { const all = await bringFigure(man({ move: true }), 'Man', look); expect(all.takes.map((t) => t.name)).toEqual(['Wave']); expect(all.figure).not.toBeNull(); const only = await bringFigure(man({ move: true, bare: true }), 'Man', look); expect(only.figure).toBeNull(); expect(only.takes[0].frames.length).toBe(25); await expect(bringFigure(man({ bare: true }), 'x', look)).rejects.toThrow('neither'); });
});

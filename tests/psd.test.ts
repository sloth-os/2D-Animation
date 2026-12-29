import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { newLayer, newScene } from '../src/engine/defaults.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { readPsd, type Dots } from '../src/psd/read.ts';
import { told } from '../src/psd/film.ts';
import { pieces } from '../src/psd/sheets.ts';
import { packLine, trimmed, writePsd } from '../src/psd/write.ts';

const box = (w: number, h: number, c: [number, number, number, number]): Dots => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) data.set(c, i); return { width: w, height: h, data }; };
const noise = (w: number, h: number): Dots => { const d = box(w, h, [0, 0, 0, 255]); let r = 7; for (let i = 0; i < d.data.length; i++) if (i % 4 !== 3) { r = (r * 16807) % 2147483647; d.data[i] = i % 32 < 16 ? r : 9; } return d; };
const doc = (red: [number, number, number, number] = [200, 0, 0, 255], x = 10) => writePsd({ width: 100, height: 50, whole: box(100, 50, [1, 2, 3, 255]), sheets: [{ name: 'Set', dots: noise(100, 50) }, { name: 'Mina', opacity: 0.5, children: [{ name: 'Arm Ünï', x, y: 5, dots: box(20, 10, red) }, { name: 'Head', x: 40, y: 5, dots: box(8, 8, [0, 90, 0, 128]), blend: 'multiply' }] }, { name: 'Notes', visible: false, x: 2, y: 2, dots: box(3, 3, [0, 0, 255, 255]) }] });
describe('Photoshop files', () => {
  it('packs lines the way Photoshop reads them', () => {
    for (const line of [[], [5], [5, 5], [5, 5, 5], [1, 2, 3, 3, 3, 4], Array.from({ length: 300 }, (_, i) => i % 7), Array(400).fill(9), [...Array(129).fill(1), 2, 2, 3]].map((l) => Uint8Array.from(l))) { const p = packLine(line), out: number[] = []; for (let i = 0; i < p.length;) { const n = p[i++]; if (n < 128) { out.push(...p.subarray(i, i + n + 1)); i += n + 1; } else { out.push(...Array(257 - n).fill(p[i++])); } } expect(out).toEqual([...line]); }
  });
  it('writes layers and groups, and reads them back dot for dot', () => {
    const d = readPsd(doc()); expect([d.width, d.height, d.odd]).toEqual([100, 50, []]); expect(d.nodes.map((n) => [n.name, n.visible, n.children?.map((c) => c.name)])).toEqual([['Set', true, undefined], ['Mina', true, ['Arm Ünï', 'Head']], ['Notes', false, undefined]]); expect([...d.nodes[0].dots!.data]).toEqual([...noise(100, 50).data]);
    const [arm, head] = d.nodes[1].children!; expect([arm.x, arm.y, arm.dots!.width, head.blend]).toEqual([10, 5, 20, 'multiply']); expect([...head.dots!.data.slice(0, 4)]).toEqual([0, 90, 0, 128]); expect(d.nodes[1].opacity).toBeCloseTo(0.5, 2); expect(() => readPsd(doc().subarray(0, 900))).toThrow(/ends too early/); expect(() => readPsd(new Uint8Array(40))).toThrow(/not a Photoshop file/);
  });
  it('takes every layer, or every group as one, and paints what is clipped onto what holds it', () => {
    const d = readPsd(doc()), a = pieces(d, 'layers').pieces; expect(a.map((p) => [p.path, p.visible, Math.round(p.opacity * 100)])).toEqual([['Set', true, 100], ['Mina/Arm Ünï', true, 50], ['Mina/Head', true, 50], ['Notes', false, 100]]); const g = pieces(d, 'groups').pieces; expect(g.map((p) => p.path)).toEqual(['Set', 'Mina', 'Notes']); expect([g[1].x, g[1].y, g[1].dots.width, g[1].dots.height]).toEqual([10, 5, 38, 10]);
    d.nodes[1].children![1].clip = true; d.nodes[1].children![1].x = 25; const c = pieces(d, 'layers').pieces; expect(c.map((p) => p.path)).toEqual(['Set', 'Mina/Arm Ünï', 'Notes']); const at = (x: number, y: number) => [...c[1].dots.data.slice((y * 20 + x) * 4, (y * 20 + x) * 4 + 4)]; expect(at(0, 0)).toEqual([200, 0, 0, 255]); expect(at(16, 2)[0]).toBe(100); expect(at(16, 2)[3]).toBe(255); expect(trimmed(box(4, 4, [0, 0, 0, 0]))).toBeNull();
  });
  it('puts the layers into the film, and takes over only what the artist changed later', async () => {
    const h = await Headless.open(join(mkdtempSync(join(tmpdir(), 'psd-')), 'a.2dfilm')); h.store.update('x', (d) => { d.width = 200; d.height = 100; }); const one = await h.bring(doc(), 'mina.psd', { how: 'layers' }); expect(one.placed).toBe(4); const s = () => h.store.project.scenes.find((x) => x.id === one.scene)!, arm = () => s().layers.find((l) => l.name === 'Arm Ünï')!; expect(s().name).toBe('mina'); expect([arm().transform.x.value, arm().transform.y.value, arm().transform.opacity.value]).toEqual([40, 20, 0.5]); expect(arm().content).toMatchObject({ width: 40, height: 20 }); expect(s().layers[3].visible).toBe(false);
    expect(sanitize(JSON.parse(JSON.stringify(h.store.project))).assets.map((a) => a.sheet)).toEqual(h.store.project.assets.map((a) => a.sheet)); expect(told(await h.bring(doc(), 'mina.psd'), 'mina.psd')).toBe('Nothing in mina.psd is new.');
    h.store.update('x', (d) => { const l = d.scenes.find((x) => x.id === one.scene)!.layers.find((x) => x.name === 'Arm Ünï')!; l.name = 'My arm'; l.transform.x.keys = [{ frame: 0, value: 40, ease: 'linear' }, { frame: 10, value: 90, ease: 'linear' }] as never; l.transform.scaleX.value = 2; }); const n = h.store.project.assets.length, two = await h.bring(doc([0, 200, 0, 255], 20), 'mina.psd'); expect(two).toMatchObject({ changed: ['Arm Ünï'], fresh: [], gone: [], same: 3 }); expect(h.store.project.assets).toHaveLength(n); const now = s().layers.find((l) => l.name === 'My arm')!; expect(now.transform.x.keys.map((k) => k.value)).toEqual([80, 130]); h.store.undo(); expect(arm()).toBeUndefined(); expect(s().layers.find((l) => l.name === 'My arm')!.transform.x.keys[0].value).toBe(40); h.store.redo();
    const three = await h.bring(writePsd({ width: 100, height: 50, whole: box(100, 50, [0, 0, 0, 255]), sheets: [{ name: 'Set', dots: noise(100, 50) }, { name: 'Tree', x: 1, y: 1, dots: box(5, 5, [1, 1, 1, 255]) }] }), 'mina.psd', { how: 'layers' }); expect(three).toMatchObject({ fresh: ['Tree'], same: 1, placed: 1 }); expect(three.gone).toHaveLength(3); expect(s().layers.map((l) => l.name).slice(0, 2)).toEqual(['Set', 'Tree']); h.close();
  });
  it('gives a moment of a scene out with every layer by itself, which together are the picture', async () => {
    const h = await Headless.open(join(mkdtempSync(join(tmpdir(), 'psd-')), 'b.2dfilm')); h.store.update('x', (d) => { d.width = 200; d.height = 100; d.scenes = [newScene(d, { background: '#336699', duration: 24 })]; const add = (name: string, x: number, fill: string, more = {}) => d.scenes[0].layers.push(newLayer(name, { type: 'shape', kind: 'rect', width: 60, height: 40, radius: 0, fill, stroke: '', strokeWidth: 0 } as never, x, 50, more)); add('Red', 60, '#cc0000'); add('Shade', 90, '#808080', { blend: 'multiply' }); add('Off', 100, '#00ff00', { visible: false }); d.scenes[0].layers[0].transform.opacity.value = 0.5; });
    const d = readPsd(await h.layered(0, 5)); expect(d.nodes.map((n) => [n.name, n.visible, n.blend, Math.round(n.opacity * 10)])).toEqual([['Paper', true, 'normal', 10], ['Red', true, 'normal', 5], ['Shade', true, 'multiply', 10], ['Off', false, 'normal', 10]]);
    const all = pieces({ ...d, nodes: [{ ...d.nodes[0], name: 'All', dots: null, children: d.nodes }] }, 'groups').pieces[0].dots, film = await h.renderFrame(0, 5, 200); expect(film.data.length).toBeGreaterThan(100); const px = (x: number, y: number) => [...all.data.slice((y * 200 + x) * 4, (y * 200 + x) * 4 + 3)]; expect(px(5, 5)).toEqual([0x33, 0x66, 0x99]); const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(3)); near(px(40, 50), [128, 51, 77]); near(px(80, 50), [64, 26, 38]); near(px(110, 50), [26, 51, 77]); h.close();
  });
  it.skipIf(!!spawnSync('ffmpeg', ['-version']).error)('delivers them when somebody asks', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'psd-')), h = await Headless.open(join(dir, 'c.2dfilm')); h.store.update('x', (d) => { d.width = 160; d.height = 90; d.scenes = [newScene(d, { name: 'One', duration: 3 })]; d.scenes[0].layers.push(newLayer('A/b', { type: 'shape', kind: 'rect', width: 60, height: 40, radius: 0, fill: '#cc0000', stroke: '', strokeWidth: 0 } as never, 60, 50, { blend: 'screen' })); }); const { destination } = await import('../src/deliver/destinations.ts'), r = await h.deliver(join(dir, 'out'), { to: destination('social'), height: 90, with: ['psd', 'layers'] }); expect(r.files.map((f) => f.name)).toEqual(expect.arrayContaining(['layers/*.psd', 'layers'])); expect(readPsd(new Uint8Array(await readFile(join(dir, 'out/layers/010_One.psd')))).nodes).toHaveLength(2); expect((await readFile(join(dir, 'out/layers/010_One/01_A-b_screen.mov'))).length).toBeGreaterThan(1000); h.close();
  }, 30000);
});

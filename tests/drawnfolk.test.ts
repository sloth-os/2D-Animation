import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { LEGS, SHOES, SLEEVES, TOPS, type CelLook } from '../src/engine/cel/body.ts';
import { CELS, cleanCel } from '../src/engine/cel/clean.ts';
import { CUTS, EARS } from '../src/engine/cel/head.ts';
import { crescent, sunOn } from '../src/engine/cel/light.ts';
import { portrait, PORTRAIT_POSES } from '../src/engine/cel/portrait.ts';
import { MOODS, strong } from '../src/engine/face/look.ts';
import { newProject } from '../src/engine/defaults.ts';
import { renderScene } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import type { Space } from '../src/engine/space/index.ts';
import { eye, unit, type V2 } from '../src/engine/space/vec.ts';
import { put, type Light, type Mark } from '../src/engine/space/paint.ts';
import { context, host } from './help.ts';

const W = 200, H = 280, points = (m: Mark[]) => m.flatMap((k) => ('polys' in k ? k.polys.flat() : 'line' in k ? k.line : []));
const picture = (m: Mark[]) => { const c = createCanvas(W, H), x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H); x.translate(W / 2, H / 2); put(x as never, m); return x.getImageData(0, 0, W, H).data; };
const near = (d: Uint8ClampedArray, hex: string, far = 14) => { const q = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - q[0]) + Math.abs(d[i + 1] - q[1]) + Math.abs(d[i + 2] - q[2]) < far) n++; return n / (d.length / 4); };
const res = { createCanvas: (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never }; }, image: () => null, video: () => null };

describe('people drawn for film', () => {
  it('are drawn from every side in every pose, inside the picture, without a broken point', () => {
    for (const [k, v] of Object.entries(CELS)) for (let yaw = 0; yaw < 360; yaw += 45) for (const pose of Object.keys(PORTRAIT_POSES) as (keyof typeof PORTRAIT_POSES)[]) { const p = points(portrait(v.cel, v.build, [W, H], { yaw, pose })); expect(p.length, `${k} ${yaw} ${pose}`).toBeGreaterThan(300); expect(p.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < H && Math.abs(y) < H), `${k} ${yaw} ${pose}`).toBe(true); }
  });
  it('wear what they are told, in flat colours', () => {
    const v = { ...CELS.courier, cel: { ...CELS.courier.cel, lit: undefined } }, from = picture(portrait(v.cel, v.build, [W, H])); expect(near(from, v.cel.wear.color)).toBeGreaterThan(0.06); expect(near(from, v.cel.head.hair)).toBeGreaterThan(0.02); expect(near(from, v.cel.wear.bottom)).toBeGreaterThan(0.02);
    // From behind there is no face and no eye.
    const back = picture(portrait(v.cel, v.build, [W, H], { yaw: 180, near: true })), front = picture(portrait(v.cel, v.build, [W, H], { yaw: 0, near: true })); expect(near(front, v.cel.head.skin)).toBeGreaterThan(0.06); expect(near(back, v.cel.head.skin)).toBeLessThan(0.02); expect(near(front, v.cel.head.eyes)).toBeGreaterThan(0.002); expect(near(back, v.cel.head.eyes)).toBe(0);
    for (const top of TOPS) for (const sleeve of SLEEVES) for (const legs of LEGS) { const c: CelLook = { ...v.cel, wear: { ...v.cel.wear, top, sleeve, legs, shoes: SHOES[legs.length % SHOES.length], cape: '#aa3333', sash: '#224422', scarf: '#aa8833', gloves: '#553322', tail: { kind: 'fox', color: '#dd8844', tip: '#ffffff' } } }; expect(points(portrait(c, v.build, [W, H], { yaw: 200 })).every(([x, y]) => Number.isFinite(x + y))).toBe(true); }
  }, 30000);
  it('have every head of hair, every ear and every mood', () => {
    const v = CELS.runner, seen = new Set<string>(); for (const cut of CUTS) for (const ears of EARS) { const m = portrait({ ...v.cel, head: { ...v.cel.head, cut, ears } }, v.build, [W, H], { near: true }); expect(points(m).every(([x, y]) => Number.isFinite(x + y))).toBe(true); seen.add(Buffer.from(picture(m)).toString('base64')); } 
    // Under a mop, a bob, a tail and long hair, ears of a person are hidden: there it looks as without.
    expect(seen.size).toBe(CUTS.length * EARS.length - 4);
    const faces = new Set(Object.values(MOODS).map((m) => strong(m, 1)).map((look) => Buffer.from(picture(portrait(v.cel, v.build, [W, H], { near: true, look }))).toString('base64'))); expect(faces.size).toBeGreaterThan(Object.keys(MOODS).length * 0.9);
  }, 30000);
  it('are kept as they are, and whatever is wrong becomes plain', () => {
    for (const v of Object.values(CELS)) expect(cleanCel(JSON.parse(JSON.stringify(v.cel)))).toEqual(v.cel); const c = cleanCel({ head: { skin: 'red', age: 9, cut: 'x' }, wear: { top: 7, cape: '#12' }, stout: 'a' }); expect(c.head.age).toBe(1); expect(c.head.cut).toBe('mop'); expect(c.wear.cape).toBeUndefined(); expect(c.stout).toBe(1);
  });
  it('fight, and their clothes lag behind them', async () => {
    const { ok, store } = host(newProject()); await ok('update_scene', { scene: 1, seconds: 3 });
    await ok('stage_fight', { scene: 1, fighters: [{ name: 'Ada', drawn: { like: 'courier', top_colour: '#3366cc', shade: 0, edge_light: '#ffeecc', bag: 'none', mark: 'flame' }, height: 1.3 }, { name: 'Bo', drawn: { like: 'swordsman' } }], beats: [{ at: 1, who: 'Ada', does: 'front_kick', to: 'Bo' }], sounds: false });
    const c = () => store.project.scenes[0].layers.find((l) => l.content.type === 'space')!.content as Space; let [a, b] = c().fighters; expect(a.cel!.wear.color).toBe('#3366cc'); expect(a.cel!.lit).toEqual({ shade: 0, rim: { color: '#ffeecc', much: 0.7 } }); expect(a.cel!.wear.bag).toBeUndefined(); expect(a.cel!.head.mark!.kind).toBe('flame'); expect(a.build.height).toBe(1.3); expect(a.build.heads).toBe(CELS.courier.build.heads); expect(b.build.height).toBe(CELS.swordsman.build.height);
    const x = context(), at = (f: number) => { renderScene(x, store.project, 0, f, res, { scale: 320 / store.project.width }); return Buffer.from(x.getImageData(0, 0, 320, 180).data); }; expect(near(new Uint8ClampedArray(at(6)), '#3366cc', 40)).toBeGreaterThan(0.002); expect(at(24).equals(at(24))).toBe(true); expect(at(24).equals(at(30))).toBe(false);
    await ok('change_fight', { scene: 1, change_fighters: [{ name: 'Ada', drawn: { hair: '#112233', cape: '#aa2200' } }, { name: 'Bo', drawn: { like: 'none' } }] }); [a, b] = c().fighters; expect(a.cel!.head.hair).toBe('#112233'); expect(a.cel!.wear.cape).toBe('#aa2200'); expect(a.cel!.wear.color).toBe('#3366cc'); expect(a.build.height).toBe(1.3); expect(b.cel).toBeUndefined(); expect((sanitize(JSON.parse(JSON.stringify(store.project)) as never).scenes[0].layers.find((l) => l.content.type === 'space')!.content as Space).fighters[0].cel).toEqual(a.cel);
    await ok('change_fight', { scene: 1, add_fighters: [{ name: 'Cy', drawn: {} }] }); expect(c().fighters[2].cel).toBeDefined();
  }, 30000);
  it('have shade away from the light, and a bright edge towards it', () => {
    const disc: V2[] = Array.from({ length: 48 }, (_, i) => [Math.cos(i / 48 * 6.2832) * 100, Math.sin(i / 48 * 6.2832) * 100]), got = crescent(disc, [1, 0], 20); expect(got).toHaveLength(1); for (const [x, y] of got[0]) { expect(x).toBeGreaterThan(-25); expect(Math.hypot(x, y)).toBeLessThan(100.5); } expect(Math.min(...got[0].filter((v) => Math.abs(v[1]) < 8).map((v) => v[0]))).toBeCloseTo(80, -1); expect(crescent(disc.slice().reverse(), [1, 0], 20)).toHaveLength(1); expect(crescent(disc.slice(0, 4), [1, 0], 20)).toEqual([]);
    const { cel, build } = CELS.courier, flat = { ...cel, lit: undefined }, hue = (m: Mark[]) => new Set(m.map((q) => ('polys' in q ? q.color : ''))), marks = (c: CelLook) => portrait(c, build, [300, 300], { near: true, yaw: 0 }); const a = hue(marks(flat)), b = hue(marks(cel)), c = hue(marks({ ...cel, lit: { shade: 0.5, rim: { color: '#ff00ff', much: 1 } } })); expect(b.size).toBeGreaterThan(a.size); expect(c.size).toBeGreaterThan(b.size); expect(cleanCel({ ...cel, lit: { shade: 7, rim: { color: 'x', much: 9 } } }).lit).toEqual({ shade: 1, rim: { color: '#fff4d8', much: 1 } }); expect(cleanCel(flat).lit).toBeUndefined();
    // The light stands still while somebody turns the camera: from the other side the shade changes sides.
    const e1 = eye([0, 1, 4], [0, 1, 0], 50, 0, 300), e2 = eye([0, 1, -4], [0, 1, 0], 50, 0, 300), l: Light = { to: unit([1, 0.3, 0]), shade: '#223355', deep: 0.4, edge: 0 }, s1 = sunOn({ shade: 0.5 }, l, e1, [0, 1, 0], 0.3)!, s2 = sunOn({ shade: 0.5 }, l, e2, [0, 1, 0], 0.3)!; expect(s1.way[0] * s2.way[0]).toBeLessThan(0); expect(s1.way[1]).toBeGreaterThan(0); expect(sunOn(undefined, l, e1, [0, 1, 0], 0.3)).toBeNull();
  });
});

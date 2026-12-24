import { describe, expect, it } from 'vitest';
import { sample, setKey, setValue, anim } from '../src/engine/anim.ts';
import { DEFAULT_LOOK, newClip, newLayer, newProject, newScene, newCharacter } from '../src/engine/defaults.ts';
import { filmLength, locate, spans } from '../src/engine/film.ts';
import { mouthFromText, sampleMouth } from '../src/engine/lipsync.ts';
import { fromWav, mixdown, toWav, voiceLevel } from '../src/engine/mix.ts';
import { PROPS } from '../src/engine/props.ts';
import { pick, renderFilm } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { makeMusic, makeSfx, MOODS, SFX } from '../src/engine/synth.ts';
import { simplify } from '../src/engine/strokes.ts';
import { backHeight } from '../src/engine/animal.ts';
import { drawCharacter } from '../src/engine/character.ts';
import { ACTIONS, EASES, EXPRESSIONS, SPECIES, type Action, type Look } from '../src/engine/types.ts';
import { packFilm, unpackFilm } from '../src/storage/package.ts';
import { subtitles } from '../src/export/other.ts';
import { sampleFilm } from '../src/sample.ts';
import { context, nothing } from './help.ts';
import { createCanvas } from '@napi-rs/canvas';

const loud = (c: Float32Array) => c.reduce((n, v) => Math.max(n, Math.abs(v)), 0);

describe('keys', () => {
  it('meets every key and holds outside them, for every ease', () => {
    for (const kind of EASES) { const a = anim(0); setKey(a, 10, 5, kind); setKey(a, 20, 9); expect([sample(a, 0), sample(a, 10), sample(a, 20), sample(a, 99)]).toEqual([5, 5, 9, 9]); expect(Number.isFinite(sample(a, 15))).toBe(true); }
  });
  it('sets the still value until something moves', () => { const a = anim(1); setValue(a, 5, 3, false); expect(a).toEqual({ value: 3, keys: [] }); setValue(a, 5, 4, true); expect(a.keys).toHaveLength(1); });
});
describe('film time', () => {
  const p = newProject(); p.scenes = [newScene(p, { duration: 48 }), newScene(p, { duration: 48, transition: { type: 'crossfade', frames: 12 } }), newScene(p, { duration: 24 })];
  it('overlaps scenes that dissolve', () => { expect(spans(p).map((s) => [s.start, s.end])).toEqual([[0, 48], [36, 84], [84, 108]]); expect(filmLength(p)).toBe(108); });
  it('finds both scenes during the overlap', () => { expect(locate(p, 40)).toMatchObject({ index: 1, local: 4, leaving: { index: 0, local: 40 } }); expect(locate(p, 84)).toMatchObject({ index: 2, leaving: null }); });
});
describe('sound', () => {
  it('makes every effect and mood, the same each time, without clipping', () => {
    for (const k of Object.keys(SFX)) { const a = makeSfx(k, 3); expect(loud(a.channels[0]), k).toBeGreaterThan(0.02); expect(loud(a.channels[0]), k).toBeLessThanOrEqual(1); }
    for (const k of Object.keys(MOODS)) { const a = makeMusic(k, 3, 3), b = makeMusic(k, 3, 3); expect(loud(a.channels[0]), k).toBeGreaterThan(0.02); expect(a.channels[0]).toEqual(b.channels[0]); }
  });
  it('mixes a clip where its scene is, and a part equals the same part of the whole', () => {
    const p = newProject(); p.scenes = [newScene(p, { duration: 24 }), newScene(p, { duration: 24 })];
    p.audio = [newClip({ track: 'sfx', sceneId: p.scenes[1].id, start: 0, duration: 12, source: { type: 'sfx', name: 'pop', seed: 1 } } as never)];
    const all = mixdown(p, () => null), part = mixdown(p, () => null, 24, 48);
    expect(loud(all.channels[0].subarray(0, 24 * 2000))).toBe(0); expect(loud(part.channels[0])).toBeGreaterThan(0.01);
    expect(Math.abs(part.channels[0][3000] - all.channels[0][24 * 2000 + 3000])).toBeLessThan(1e-3);
  });
  it('writes WAV that reads back', () => { const a = makeSfx('pop', 1), b = fromWav(toWav(a))!; expect(b.sampleRate).toBe(a.sampleRate); expect(b.channels[0].length).toBe(a.channels[0].length); expect(Math.abs(b.channels[0][500] - a.channels[0][500])).toBeLessThan(1e-3); });
  it('opens the mouth for words and shuts it at the end', () => { const m = mouthFromText('Look, the light went out!', 2); expect(m.some((c) => c.open > 0.4)).toBe(true); expect(sampleMouth(m, 2.5).open).toBeLessThan(0.05); });
});
describe('pictures', () => {
  it('draws every prop, action, expression and kind of character', () => {
    const p = newProject(); p.characters = SPECIES.map((species) => newCharacter(species, { species })); const s = newScene(p); p.scenes = [s];
    for (const kind of Object.keys(PROPS)) s.layers.push(newLayer(kind, { type: 'prop', kind, colors: [], width: PROPS[kind].size[0], height: PROPS[kind].size[1], seed: 1 } as never, 400, 300));
    for (const c of p.characters) for (const [i, action] of ACTIONS.entries()) s.layers.push(newLayer(c.name, { type: 'character', characterId: c.id, facing: 'left', actions: [{ frame: 0, action }], expressions: [{ frame: 0, expression: EXPRESSIONS[i % EXPRESSIONS.length] }] }, 100 + i * 60, 600));
    const ctx = context(); renderFilm(ctx, p, 10, { ...(nothing as object), createCanvas: (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas, ctx: canvas.getContext('2d') }; } } as never, { scale: 0.25 });
    expect(new Set(ctx.getImageData(0, 0, 320, 180).data).size).toBeGreaterThan(20);
  });
  it('draws on, whatever colour a file holds', () => { const p = newProject(); for (const kind of Object.keys(PROPS)) p.scenes[0].layers.push(newLayer(kind, { type: 'prop', kind, colors: ['nonsense', 'red', ''], width: 200, height: 200, seed: 1 } as never, 400, 300)); expect(() => renderFilm(context(), p, 3, { ...(nothing as object), createCanvas: (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas, ctx: canvas.getContext('2d') }; } } as never)).not.toThrow(); });
  it('picks the layer on top', () => { const p = newProject(), s = p.scenes[0]; const box = (n: string) => newLayer(n, { type: 'shape', shape: 'rect', width: 200, height: 200, fill: '#ff0000', stroke: '#000000', strokeWidth: 0, corner: 0 } as never, 300, 300); s.layers = [box('under'), box('over')]; expect(pick(p, s, 0, 300, 300)?.name).toBe('over'); expect(pick(p, s, 0, 900, 600)).toBeNull(); });
  it('fills in what a film from an earlier version lacks', () => { const p = newProject(), old = structuredClone(p) as any; delete old.scenes[0].camera.shake; const now = sanitize(old); expect(now.id).toBe(p.id); expect(now.scenes[0].camera.shake).toEqual({ value: 0, keys: [] }); });
  it('simplifies a line without moving its ends', () => { const pts: number[] = []; for (let i = 0; i <= 100; i++) pts.push(i, 0, 1); const s = simplify(pts, 0.5); expect(s.length).toBeLessThan(30); expect(s.slice(0, 2)).toEqual([0, 0]); expect(s.slice(-3, -1)).toEqual([100, 0]); });
});
describe('film files', () => {
  it('come back the same, with their material', async () => { const film = await sampleFilm(), asset = { id: 'a1', name: 'x', kind: 'image', mime: 'image/png', size: 3, provenance: { origin: 'imported' }, createdAt: '2026-01-01' }; film.assets.push(asset as never); const back = unpackFilm(packFilm(film, new Map([['a1', new Uint8Array([1, 2, 3])]]))); expect(JSON.parse(JSON.stringify(back.project))).toEqual(film); expect([...back.material.get('a1')!]).toEqual([1, 2, 3]); expect(back.missing).toEqual([]); });
  it('refuse what is not a film, and repair what is broken', () => {
    expect(() => unpackFilm(new Uint8Array([1, 2, 3, 4]))).toThrow(/could not be opened/);
    const bad = sanitize({ format: '2d-animation', name: 5, fps: -3, width: 1e9, scenes: [{ duration: 'x', layers: [null, { content: { type: 'evil' } }, { content: { type: 'text', text: 'hi' } }] }], audio: 'no', characters: [{ look: { species: 'dragon' } }] });
    expect(bad.scenes[0].duration).toBeGreaterThan(0); expect(bad.scenes[0].layers).toHaveLength(1); expect(bad.width).toBeLessThanOrEqual(8192); expect(bad.fps).toBeGreaterThan(0); expect(bad.audio).toEqual([]);
    expect(sanitize({ format: '2d-animation' }).scenes.length).toBeGreaterThan(0); expect(() => sanitize(null)).toThrow(/not a 2D/); expect(() => sanitize({ format: '2d-animation', version: 9 })).toThrow();
  });
  it('gives subtitles in film time', async () => { const srt = subtitles(await sampleFilm()); expect(srt).toMatch(/^1\r?\n00:00:\d\d,\d{3} --> 00:00:\d\d,\d{3}/); });
});

describe('animals', () => {
  const draw = (look: Partial<Look>, action: Action, t = 0.4) => {
    const c = createCanvas(420, 420), x = c.getContext('2d'); x.translate(210, 380); x.scale(0.6, 0.6);
    drawCharacter(x as never, { look: { ...DEFAULT_LOOK, ...look }, facing: 'right', frame: Math.round(t * 24), fps: 24, actions: [{ frame: 0, action }], expressions: [], mouth: null, seed: 1 });
    const d = x.getImageData(0, 0, 420, 420).data; let top = 420, bottom = 0, n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) { const y = (i >> 2) / 420 | 0; n++; if (y < top) top = y; if (y > bottom) bottom = y; }
    return { top, bottom, n };
  };
  it('stand on the ground on all fours, and lie down to sleep', () => {
    for (const species of ['cat', 'dog', 'bear', 'rabbit', 'donkey', 'rooster'] as const) {
      const look = { species, stance: 'fours' as const }, up = draw(look, 'idle'), down = draw(look, 'sleep');
      expect(Math.abs(up.bottom - 380), species).toBeLessThan(6); expect(down.top, species).toBeGreaterThan(up.top + 10);
      for (const action of ACTIONS) expect(draw(look, action).n, `${species} ${action}`).toBeGreaterThan(1500);
    }
  });
  it('are as tall as their back says, so that one can stand on another', () => {
    const donkey = { ...DEFAULT_LOOK, species: 'donkey', stance: 'fours' } as Look; expect(backHeight(donkey)).toBeGreaterThan(150); expect(backHeight({ ...donkey, stance: 'upright', species: 'person' })).toBe(0);
  });
});

it('turns quiet voices up and loud ones down to about the same', () => {
  const voice = (loud: number) => { const x = new Float32Array(48000); for (let i = 0; i < 40000; i++) x[i] = loud * Math.sin(i / 20) * (Math.sin(i / 3000) > 0 ? 1 : 0); return { sampleRate: 48000, channels: [x] }; };
  const heard = [0.05, 0.2, 0.4].map((v) => v * voiceLevel(voice(v))); expect(Math.max(...heard) / Math.min(...heard)).toBeLessThan(1.1); expect(voiceLevel(voice(0))).toBe(1);
});

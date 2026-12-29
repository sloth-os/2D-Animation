import { createCanvas } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deliver, textless, type PictureJob } from '../src/deliver/deliver.ts';
import { destination } from '../src/deliver/destinations.ts';
import { pairs, takeTranslations, translationTable, variant, variantName } from '../src/deliver/variants.ts';
import { apart, brandFaults, brandTheme, mend } from '../src/engine/brand.ts';
import { newBlock, newCharacter, newClip, newLayer, newProject, newScene } from '../src/engine/defaults.ts';
import { family } from '../src/engine/fonts.ts';
import { THEMES } from '../src/engine/motion/theme.ts';
import { layerCorners, renderFilm, type Resources } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { inLanguage, missing, tooLong } from '../src/engine/tongue.ts';
import type { Content, Project } from '../src/engine/types.ts';
import { inView, SHAPES_OF_VIEW, shotOf, type View } from '../src/engine/view.ts';
import { host } from './help.ts';

const res: Resources = { createCanvas: (w, h) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never }; }, image: () => null, video: () => null };
const text = (words: string, size = 60, more: Partial<Extract<Content, { type: 'text' }>> = {}): Content => ({ type: 'text', text: words, font: 'sans', size, color: '#ffffff', align: 'center', weight: 700, outline: '', effect: 'none', width: 0, ...more });
const shape = (fill: string, width = 100, height = 60): Content => ({ type: 'shape', kind: 'rect', width, height, fill, stroke: '', strokeWidth: 0, sides: 4, radius: 0 });
const upright: View = { id: 'v', ...SHAPES_OF_VIEW[1] };

/** Two people at the two ends of a wide picture, who speak one after the other. */
function talk(): Project {
  const p = newProject({ width: 1280, height: 720, fps: 24 }), a = newCharacter('Ann'), b = newCharacter('Ben'); p.characters = [a, b]; p.scenes = [newScene(p, { name: 'Talk', duration: 240 })];
  const place = (name: string, id: string, x: number) => newLayer(name, { type: 'character', characterId: id, facing: 'right', actions: [], expressions: [] }, x, 560); p.scenes[0].layers = [place('Ann', a.id, 200), place('Ben', b.id, 1080)];
  p.audio = [newClip({ id: 'a1', track: 'dialogue', sceneId: p.scenes[0].id, characterId: a.id, start: 0, duration: 96, text: 'Is it far?', source: { type: 'silent' } }), newClip({ id: 'b1', track: 'dialogue', sceneId: p.scenes[0].id, characterId: b.id, start: 130, duration: 100, text: 'Not very.', source: { type: 'silent' } })]; return p;
}

describe('another picture shape', () => {
  it('goes from one speaker to the other, gently, and never leaves the picture', () => {
    const p = talk(), s = shotOf(p, upright, 0); expect(s.mode).toBe('follow'); expect(s.width).toBeCloseTo(405, 0); const at = (f: number) => s.x[f] + s.width / 2; expect(Math.abs(at(40) - 202.5)).toBeLessThan(40); expect(Math.abs(at(200) - 1077.5)).toBeLessThan(40);
    let most = 0; for (let f = 1; f < 240; f++) { most = Math.max(most, Math.abs(s.x[f] - s.x[f - 1])); expect(s.x[f]).toBeGreaterThanOrEqual(-0.01); expect(s.x[f] + s.width).toBeLessThanOrEqual(1280.01); } expect(most).toBeLessThan(90); expect(Math.abs(s.x[30] - s.x[60])).toBeLessThan(1);
    expect(shotOf(p, upright, 0)).toBe(s); const moved = shotOf(p, { ...upright, scenes: { [p.scenes[0].id]: { mode: 'follow', shift: 1 } } }, 0); expect(moved.x[40]).toBeGreaterThan(s.x[40] + 200); expect(shotOf(p, { ...upright, scenes: { [p.scenes[0].id]: { mode: 'whole' } } }, 0).mode).toBe('whole');
  });
  it('jumps where the camera cuts', () => { const p = talk(), c = p.scenes[0].camera; c.zoom = { value: 1, keys: [{ frame: 0, value: 1, ease: 'hold' }, { frame: 120, value: 2, ease: 'hold' }] } as never; c.x = { value: 640, keys: [{ frame: 0, value: 640, ease: 'hold' }, { frame: 120, value: 1000, ease: 'hold' }] } as never; const s = shotOf(p, upright, 0); expect(Math.abs(s.x[119] - s.x[110])).toBeLessThan(2); expect(Math.abs(s.x[120] - s.x[119])).toBeGreaterThan(50); });
  it('sets titles, cards and charts out anew, inside the picture and apart from each other', () => {
    const p = newProject({ width: 1280, height: 720, fps: 24 }); p.scenes = [newScene(p, { name: 'Cards', duration: 48 })]; const s = p.scenes[0];
    s.layers = [newLayer('Paper', shape('#112233', 1280, 720), 640, 360), newLayer('Title', text('Three reasons to come and see it', 70), 640, 90), ...[0, 1, 2].flatMap((i) => [newLayer(`Card ${i}`, shape('#ffffff', 340, 300), 240 + i * 400, 420), newLayer(`Word ${i}`, text('Fast', 40), 240 + i * 400, 420)])];
    const shot = shotOf(p, upright, 0); expect(shot.mode).toBe('anew'); const q = shot.over!, box = (n: string) => { const l = q.scenes[0].layers.find((x) => x.name === n)!, c = layerCorners(q, q.scenes[0], l, 20)!; return { l: Math.min(...c.map((x) => x[0])), r: Math.max(...c.map((x) => x[0])), t: Math.min(...c.map((x) => x[1])), b: Math.max(...c.map((x) => x[1])) }; }, all = ['Title', 'Card 0', 'Card 1', 'Card 2'].map(box);
    for (const b of all) { expect(b.l).toBeGreaterThanOrEqual(0); expect(b.r).toBeLessThanOrEqual(1080); expect(b.t).toBeGreaterThan(1920 * 0.08); expect(b.b).toBeLessThan(1920 * 0.82); } for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(all[i].r <= all[j].l + 1 || all[j].r <= all[i].l + 1 || all[i].b <= all[j].t + 1 || all[j].b <= all[i].t + 1).toBe(true);
    const w = box('Word 1'), c = box('Card 1'); expect((w.l + w.r) / 2).toBeCloseTo((c.l + c.r) / 2, 0); expect(shot.below.scenes[0].layers.map((l) => l.name)).toEqual(['Paper']);
    s.layers = [newLayer('Chart', { ...newBlock('chart'), width: 1000, height: 500 } as Content, 640, 380)]; s.background = '#000000'; const chart = shotOf({ ...p, scenes: [{ ...s }] }, upright, 0).over!.scenes[0].layers[0].content as { width: number; height: number }; expect(chart.height).toBeGreaterThan(chart.width);
  });
  it('is drawn at its own size, with captions, and is never saved', () => {
    const p = talk(); p.captions = true; const q = inView(p, upright), c = createCanvas(270, 480); renderFilm(c.getContext('2d') as never, q, 60, res, { scale: 0.25 }); expect([q.width, q.height]).toEqual([1080, 1920]); const d = c.getContext('2d').getImageData(0, 0, 270, 480).data; let dark = 0; for (let y = 380; y < 430; y++) for (let x = 60; x < 210; x++) if (d[(y * 270 + x) * 4] < 110) dark++; expect(dark).toBeGreaterThan(500);
    p.views = [upright]; const saved = sanitize(JSON.parse(JSON.stringify(inView(p, upright)))); expect(saved.framing).toBeUndefined(); expect(saved.views).toEqual([upright]); expect(sanitize({ ...JSON.parse(JSON.stringify(p)), views: [{ width: 'x' }, { width: 1e9, height: 10, name: 'Odd', scenes: { 'a<b': { mode: 'follow' } } }] }).views).toMatchObject([{ width: 4096, height: 64, name: 'Odd' }]);
    const t = textless(inView({ ...p, scenes: [{ ...p.scenes[0], layers: [...p.scenes[0].layers, newLayer('T', text('Hi'), 640, 100)] }] }, upright)); expect(t.framing!.master.scenes[0].layers).toHaveLength(2); expect(t.captions).toBe(false);
  });
});

describe('another language', () => {
  const film = () => { const p = talk(); p.scenes[0].layers.push(newLayer('Title', text('Far'), 640, 80)); return p; };
  it('goes to a translator as a table and comes back', () => {
    const p = film(), title = p.scenes[0].layers[2].id, table = translationTable(p, ['de']); expect(table).toContain(`${title},1,Title,,10,Far,`); expect(table).toContain('a1,1,spoken,Ann,4,Is it far?,');
    const back = table.replace('Is it far?,', 'Is it far?,"Ist es weit, sag?"').replace(',Far,', ',Far,Donaudampfschiff'); expect(takeTranslations(p, back)).toEqual({ languages: ['de'], changed: 2 }); expect(takeTranslations(p, back).changed).toBe(0); expect(() => takeTranslations(p, 'a,b\n1,2')).toThrow(/Key/);
    const q = inLanguage(p, 'de'); expect(q.language).toBe('de'); expect(q.audio.map((c) => c.text)).toEqual(['Ist es weit, sag?', 'Not very.']); expect(q.audio[0].source).toEqual(p.audio[0].source); const t = q.scenes[0].layers[2].content as Extract<Content, { type: 'text' }>; expect(t.text).toBe('Donaudampfschiff'); expect(t.size).toBeLessThan(60); expect(missing(p, p.tongues![0]).map((e) => e.key)).toEqual(['b1']); expect(sanitize(JSON.parse(JSON.stringify(p))).tongues).toEqual(p.tongues);
  });
  it('gets voices of its own, and says which run over', () => {
    const p = film(); p.tongues = [{ code: 'fr', dub: true, words: {}, lines: { a1: { text: 'C’est loin ?', assetId: 'x', duration: 150, volume: 1.5 }, b1: { text: 'Pas très.' } } }]; const q = inLanguage(p, 'fr'); expect(q.audio[0]).toMatchObject({ duration: 150, volume: 1.5, source: { type: 'asset', assetId: 'x' } }); expect(q.audio[0].mouth.length).toBeGreaterThan(2); expect(q.audio[1].source.type).toBe('silent'); expect(tooLong(p, p.tongues[0])).toEqual([{ key: 'a1', over: 0.83, text: 'C’est loin ?' }]); expect(inLanguage(p, 'xx')).toBe(p);
  });
  it('is written by the crew, key by key', async () => {
    const { ok, run, store } = host(film()); expect((await ok('get_translation', { language: 'de' })).missing).toHaveLength(3); expect((await ok('set_translation', { language: 'de', dub: true, entries: [{ key: 'a1', text: 'Ist es weit?' }] })).missing).toHaveLength(2); expect(store.project.tongues![0].dub).toBe(true);
    expect((await run('set_translation', { language: 'de', entries: [{ key: 'zz', text: 'x' }] })).text).toMatch(/nothing with the key/); expect((await run('set_translation', { language: 'en' })).isError).toBe(true); expect((await run('voice_translation', { language: 'de', line: 'b1' })).text).toMatch(/no words in de/);
  });
  it('goes out with every size', async () => {
    const p = film(); p.views = [{ ...upright, name: 'Upright 9:16' }]; p.tongues = [{ code: 'de', dub: false, words: {}, lines: { a1: { text: 'Ist es weit?' } } }]; const all = pairs([null, 'v'], [null, 'de']); expect(all.map((v) => variantName(p, v))).toEqual(['As it is', 'de', 'Upright 9:16', 'Upright 9:16 de']);
    const jobs: PictureJob[] = [], files: string[] = []; await deliver(variant(p, all[3]), { to: destination('social') }, { sound: () => null, put: async (n) => { files.push(n); }, picture: async (j) => { jobs.push(j); } }); expect([jobs[0].width, jobs[0].height]).toEqual([1080, 1920]); expect(jobs[0].name).toMatch(/_de_Upright-9-16_1080x1920_/); expect(jobs[0].project.captions).toBe(true); expect(() => variant(p, { view: 'zz', tongue: null })).toThrow();
  });
});

describe('a brand', () => {
  const brand = { name: 'Harbor', colors: [{ name: 'Sea', value: '#0b5fff' }, { name: 'Ink', value: '#0a1a33' }], fonts: ['sans'], avoid: ['cheap'], always: ['Terms apply'] };
  const film = () => { const p = newProject({ width: 1280, height: 720, fps: 24 }); p.scenes = [newScene(p, { name: 'One', duration: 48, background: '#0a1a33' })]; p.scenes[0].layers = [newLayer('Title', text('Cheap, not cheapest', 60, { font: 'comic', color: '#ff0000' }), 640, 300)]; p.brand = structuredClone(brand); return p; };
  it('finds colours, letters and words that are not theirs, and a logo that is missing', () => {
    const p = film(); p.brand!.logo = { assetId: 'logo', seconds: 2, least: 0.2, clear: 0.25 }; const said = brandFaults(p).map((f) => `${f.what} ${f.text}`); expect(said).toHaveLength(5); expect(said[0]).toContain('#ff0000'); expect(said.join('\n')).toMatch(/comic[^]*says “cheap”[^]*Terms apply[^]*never seen/);
    p.scenes[0].layers.push(newLayer('Logo', { type: 'image', assetId: 'logo', width: 100, height: 40 }, 60, 30, { start: 24 })); expect(brandFaults(p).filter((f) => f.what === 'logo').map((f) => f.text)).toEqual(['The logo is seen for 1.0 seconds; the brand asks for 2', 'The logo is 8% of the picture’s width; the brand asks for 20%']); expect(apart('#0b5fff', '#0c60ff')).toBeLessThan(1); expect(apart('#0b5fff', '#ff0000')).toBeGreaterThan(20);
  });
  it('mends colours and letters, and makes a theme that can be read', () => {
    const p = film(); expect(mend(p)).toBe(2); expect(brandFaults(p).map((f) => f.what)).toEqual(['words', 'words']); const t = brandTheme(brand, THEMES.clean); expect([t.bg, t.text, t.accent, t.font]).toEqual(['#ffffff', '#111111', '#0b5fff', 'sans']);
    expect(sanitize(JSON.parse(JSON.stringify(p))).brand).toEqual(brand); expect(sanitize({ ...JSON.parse(JSON.stringify(p)), brand: { name: 'X', colors: [{ value: 'red;' }], fonts: ['a b"'], logo: { assetId: '<' } } }).brand).toEqual({ name: 'X', colors: [], fonts: [], avoid: [], always: [] });
  });
  it('is written down and checked by the crew, and shows in a delivery', async () => {
    const p = film(); delete p.brand; const { ok, run } = host(p); expect((await run('check_brand')).text).toMatch(/no brand yet/); expect((await ok('set_brand', { name: 'Harbor', colors: brand.colors, fonts: ['sans'] })).off_brand).toBe(2); expect((await ok('check_delivery', { to: 'social' })).look_at.join()).toMatch(/off the brand/); expect(await ok('check_brand', { mend: true })).toEqual({ changed: 2, faults: [] }); expect((await run('set_brand', { name: 'x', fonts: ['nope'] })).isError).toBe(true);
    const seen = await ok('set_views', { shapes: [{ name: 'Square', width: 1080, height: 1080, scenes: [{ scene: 1, show: 'whole' }] }] }); expect(seen[0].scenes).toEqual(['1: whole']); expect(family('font-ast_1')).toContain('"font-ast_1"'); expect(family('nope"')).not.toContain('nope');
  });
});
it('sets every ready-made example out upright without a fault', () => { for (const f of ['data', 'explainer', 'promo', 'demo', 'motion', 'the-last-lamp']) { const p = sanitize(JSON.parse(readFileSync(`examples/${f}.json`, 'utf8'))); for (const v of SHAPES_OF_VIEW.slice(1)) p.scenes.forEach((s, i) => { const shot = shotOf(p, { id: 'v', ...v }, i); expect(shot.x).toHaveLength(s.duration); expect([...shot.x, ...shot.y].every(Number.isFinite)).toBe(true); }); } }, 20000);

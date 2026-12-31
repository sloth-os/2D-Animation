import { createCanvas } from '@napi-rs/canvas';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { faceInNode } from '../src/pose/node.ts';
import { alive, lookAt, voiced } from '../src/engine/face/act.ts';
import { cleanHead, cleanLooks, headForLook, HEADS } from '../src/engine/face/clean.ts';
import { feelings, hearLine, loudness, playLine } from '../src/engine/face/feel.ts';
import { HAIRS } from '../src/engine/face/hair.ts';
import { drawHead, headMarks, PLAIN_HEAD } from '../src/engine/face/head.ts';
import { blend, fit, LOOK_KEYS, LOOK_LIMITS, mirrored, mixLook, MOOD_GROUPS, MOOD_NAMES, MOODS, PLAIN, SIGNS, strong, type FaceKey, type Look } from '../src/engine/face/look.ts';
import { keysFrom, lookFrom, Steady } from '../src/engine/face/read.ts';
import { soundsOf } from '../src/engine/face/sounds.ts';
import { cueOf, hear, heardSounds, matchSounds, mouthOf, spoken } from '../src/engine/face/speech.ts';
import { tongueOf } from '../src/engine/face/tongues.ts';
import { arrive, laidOver } from '../src/engine/face/where.ts';
import { LINES as SPOKEN } from '../films/tongues/lines.ts';
import { DEFAULT_LOOK } from '../src/engine/defaults.ts';
import { mouthFromText } from '../src/engine/lipsync.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import type { Content } from '../src/engine/types.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

const said = (w: string, lang?: string) => soundsOf(w, lang).map((s) => s.s).join(' ');
const key = (frame: number, over: number, look: Partial<Look>, more: Partial<FaceKey> = {}): FaceKey => ({ frame, over, ease: 'inOut', look: fit({ ...PLAIN, ...look }), ...more });

it('takes words apart into the sounds that a mouth makes', () => {
  expect(said('mama')).toBe('M A M A'); expect(said('fish')).toBe('F I SH'); expect(said('photo')).toMatch(/^F O D O/); expect(said('knee')).toBe('D I'); expect(said('through')).toMatch(/^TH R U/); expect(said('one')).toMatch(/^W/);
  expect(said('schön', 'de')).toMatch(/^SH/); expect(said('vogel', 'de')).toMatch(/^F O/); expect(said('eau', 'fr')).toBe('O'); expect(said('さくら', 'ja')).toMatch(/^S A K U R? ?L? ?A/); expect(said('мама', 'ru')).toBe('M A M A'); expect(said('안녕', 'ko')).toContain('A'); expect(soundsOf('...')).toEqual([]);
});

it('shuts the lips for every M, B and P, however fast it is said, and keeps what is felt', () => {
  const cues = mouthFromText('Mama, maybe Bob bumped a big pump.', 1.6), at = cues.filter((c) => c.s === 'M'); expect(at.length).toBeGreaterThan(8); for (const c of at) expect(mouthOf(cues, c.t).open).toBeLessThan(0.05);
  const f = [cueOf(0, 'A'), cueOf(0.1, 'F'), cueOf(0.2, 'A')]; expect(mouthOf(f, 0.1).bite + mouthOf(f, 0.1).teeth).toBeGreaterThan(0.5); expect(mouthOf([cueOf(0, 'S'), cueOf(0.12, 'S')], 0.05).open).toBeLessThan(0.25);
  // A rounded sound is seen coming.
  const oo = [cueOf(0, 'D'), cueOf(0.12, 'U')], ee = [cueOf(0, 'D'), cueOf(0.12, 'I')]; expect(mouthOf(oo, 0.03).round).toBeGreaterThan(mouthOf(ee, 0.03).round); const mumble = mouthOf([cueOf(0, 'A')], 0.02, { jaw: 0.3, lips: 1 }), shout = mouthOf([cueOf(0, 'A')], 0.02, { jaw: 1.6, lips: 1 }); expect(shout.open).toBeGreaterThan(mumble.open * 1.5);
  const happy = spoken(fit(MOODS.happy), mouthOf([cueOf(0, 'A')], 0.02)), sad = spoken(fit(MOODS.sad), mouthOf([cueOf(0, 'A')], 0.02)); expect(happy.smile).toBeGreaterThan(0.3); expect(sad.smile).toBeLessThan(-0.2); expect(happy.open).toBeGreaterThan(0.25); expect(happy.joy).toBeCloseTo(fit(MOODS.happy).joy);
  const v = voiced(fit(MOODS.furious), { open: 0.5, round: 0, stress: 1, mouth: mouthOf([cueOf(0, 'O')], 0.02) }); expect(v.frown).toBeGreaterThan(0.5); expect(v.open).toBeGreaterThan(0.1);
});

/** A made-up voice: two tones of a throat for a vowel, noise for a hiss, nothing for shut lips. */
function voice(parts: [string, number][], rate = 16000) {
  const TONES: Record<string, [number, number]> = { A: [750, 1250], I: [290, 2300], U: [320, 800], O: [480, 900] }, out: number[] = []; let seed = 7, hold = 0; const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1, mem = new Map<string, [number, number]>();
  for (const [s, secs] of parts) for (let i = 0; i < secs * rate; i++) { const edge = Math.min(1, i / (0.012 * rate), (secs * rate - i) / (0.012 * rate)); if (s === 'S') { const n = noise(); out.push((n - hold) * 0.12 * edge); hold = n; continue; } if (!TONES[s]) { out.push(0); continue; }
    // A pulse a hundred and twenty times a second rings two hollows.
    const pulse = i % Math.round(rate / 120) === 0 ? 1 : 0; let y = pulse; for (const f of TONES[s]) { const k = `${s}${f}`, r = Math.exp((-Math.PI * 90) / rate), [a, b] = mem.get(k) ?? [0, 0], v = y * 0.6 + 2 * r * Math.cos((2 * Math.PI * f) / rate) * a - r * r * b; mem.set(k, [v, a]); y = v * 0.25; } out.push(y * 0.9 * edge); }
  return { channels: [Float32Array.from(out)], sampleRate: rate };
}
it('hears where each sound of the words is in a recording', () => {
  const pcm = voice([['-', 0.3], ['S', 0.2], ['I', 0.3], ['-', 0.08], ['A', 0.35], ['-', 0.3]]), cues = matchSounds(pcm, 'see ma')!, t = (s: string) => cues.find((c) => c.s === s)!.t; expect(cues).toBeTruthy(); expect(t('S')).toBeGreaterThan(0.2); expect(t('S')).toBeLessThan(0.5); expect(t('I')).toBeGreaterThan(0.42); expect(t('I')).toBeLessThan(0.72); expect(Math.abs(t('M') - 0.84)).toBeLessThan(0.12); expect(t('A')).toBeGreaterThan(0.8); expect(t('A')).toBeLessThan(1.15);
  const free = heardSounds(pcm), near = (a: number, b: number) => free.filter((c) => c.t >= a && c.t < b).map((c) => c.s); expect(near(0.28, 0.5).some((s) => s === 'S' || s === 'SH' || s === 'F')).toBe(true); expect(near(0.5, 0.82)).toContain('I'); expect(near(0.86, 1.2)).toContain('A'); expect(heardSounds({ channels: [new Float32Array(16000)], sampleRate: 16000 }).filter((c) => c.s !== 'rest')).toEqual([]);
});

it('lets a change run over the face: eyes first, the mouth later, and draws together before a start', () => {
  const keys = [key(0, 0, {}), key(24, 12, { x: 1, smile: 1, brows: 1, turn: 60 }, { flow: 1 })], mid = lookAt(keys, 29, false); expect(mid.x).toBeGreaterThan(mid.smile + 0.15); expect(mid.x).toBeGreaterThan(mid.turn / 60); const all = lookAt([keys[0], { ...keys[1], flow: 0 }], 30, false); expect(all.x).toBeCloseTo(all.smile, 5); expect(lookAt(keys, 60, false)).toMatchObject({ x: 1, smile: 1, turn: 60 });
  const jump = [key(0, 0, { open: 0.2 }), key(24, 10, { brows: 1, open: 0.8 }, { take: 1 })], path = Array.from({ length: 40 }, (_, i) => lookAt(jump, 14 + i, false)); expect(Math.min(...path.map((l) => l.brows))).toBeLessThan(-0.05); expect(path.at(-1)!.brows).toBeCloseTo(1, 1);
  // A large turn blinks, and somebody who is alive never stands quite still.
  expect(Math.min(...Array.from({ length: 13 }, (_, i) => lookAt(keys, 24 + i, true).lids))).toBeLessThan(0.7); const live = Array.from({ length: 240 }, (_, i) => alive(PLAIN, i / 24, 3, 1)); expect(Math.min(...live.map((l) => l.lids))).toBeLessThan(0.2); expect(new Set(live.map((l) => l.x.toFixed(2))).size).toBeGreaterThan(3); expect(alive(PLAIN, 2, 3, 0)).toEqual(PLAIN);
});

it('knows its moods, and mixes, strengthens and mirrors them', () => {
  expect(MOOD_NAMES.length).toBe(53); expect(MOOD_GROUPS.flatMap((g) => g.moods).sort()).toEqual([...MOOD_NAMES].sort()); for (const m of MOOD_NAMES) for (const k of LOOK_KEYS) { const v = fit(MOODS[m])[k]; expect(v).toBeGreaterThanOrEqual(LOOK_LIMITS[k][0]); expect(v).toBeLessThanOrEqual(LOOK_LIMITS[k][1]); }
  const both = blend([{ mood: 'happy', much: 0.7 }, { mood: 'sad', much: 0.6 }]); expect(both.brows).not.toBeCloseTo(fit(MOODS.happy).brows); expect(strong(MOODS.happy, 0.5).smile).toBeCloseTo((MOODS.happy.smile ?? 0) * 0.5, 2); expect(mirrored(fit({ turn: 20, x: 0.4, smile: 0.5 }))).toMatchObject({ turn: -20, x: -0.4, smile: 0.5 }); expect(mixLook(PLAIN, fit({ smile: 1 }), 0.5).smile).toBeCloseTo(0.5);
});

it('draws every head from every side, with every mood, hair and sign', () => {
  const at = { x: 100, y: 100, tall: 100, sec: 1.2 }, sound = (h: typeof PLAIN_HEAD, l: Look, more = {}) => { const m = headMarks(h, l, { ...at, ...more }); expect(m.length).toBeGreaterThan(8); expect(/NaN|null,null|Infinity/.test(JSON.stringify(m))).toBe(false); return m; };
  for (const { head } of Object.values(HEADS)) for (const turn of [-90, -35, 0, 60]) sound(head, fit({ turn, nod: 12, smile: 0.5, open: 0.6 })); for (const yaw of [120, 180, -150]) sound(PLAIN_HEAD, PLAIN, { yaw }); for (const m of MOOD_NAMES) sound(HEADS.girl.head, fit(MOODS[m])); for (const hairStyle of HAIRS) sound({ ...PLAIN_HEAD, hairStyle }, fit({ turn: 30 })); for (const s of SIGNS) sound(PLAIN_HEAD, PLAIN, { sign: { sign: s, since: 0.4 } });
  // From behind no eyes are seen.
  const count = (yaw: number) => sound(PLAIN_HEAD, PLAIN, { yaw }).length; expect(count(180)).toBeLessThan(count(0));
  expect(cleanHead(JSON.parse(JSON.stringify(HEADS.villain.head)))).toEqual(HEADS.villain.head); expect(cleanHead({ skin: 'url(x)', eye: { size: 99 }, hairStyle: 'nope' })!.eye.size).toBeLessThan(2); expect(headForLook({ ...DEFAULT_LOOK, species: 'cat', skin: '#112233' })).toMatchObject({ ears: 'cat', skin: '#112233' });
  const looks = cleanLooks([{ frame: 5, over: 4, look: { smile: 9, turn: 500 }, take: 7, sign: 'vein' }, { frame: 'x' }, 3]); expect(looks![0]).toMatchObject({ frame: 5, sign: 'vein' }); expect(looks![0].look.smile).toBe(1); expect(looks![0].look.turn).toBe(90);
});

it('reads what a line feels, and plays both who speaks and who listens', () => {
  const m = (t: string) => feelings(t).map((f) => f.mood); expect(m('Oh, thank goodness, you are safe. I was so worried!')).toEqual(['surprised', 'relieved', 'worried']); expect(m('I am not afraid of you!')).toEqual(['determined']); expect(m('GET OUT!')).toEqual(['angry']); expect(feelings('GET OUT!')[0].much).toBeGreaterThan(feelings('Get out.')[0].much); expect(m('The bus stops here.')).toEqual(['plain']); expect(feelings('?!')).toEqual([]); const all = 'Wait... you kept it? I love you.', f = feelings(all); expect(f[0].from).toBe(0); expect(f.at(-1)!.to).toBe(all.length); expect(f[0].trails).toBe(true); expect(f[1].asks).toBe(true);
  const line = { text: all, mouth: mouthFromText(all, 3), seconds: 3, fps: 24, start: 48, to: { x: 0.5, turn: 12 } }, me = playLine(line), you = hearLine({ ...line, to: { x: -0.5, turn: -12 } }); for (const keys of [me, you]) { expect(keys.length).toBeGreaterThan(2); for (let i = 1; i < keys.length; i++) expect(keys[i].frame).toBeGreaterThan(keys[i - 1].frame); } expect(me[0].frame).toBeLessThan(48); expect(you[0].frame).toBeGreaterThan(48); expect(me[1].look.turn).toBeGreaterThanOrEqual(0); expect(you[0].look.turn).toBeLessThan(0);
  const loud = loudness({ channels: [Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i * 0.2) * (i < 24000 ? 0.1 : 0.6))], sampleRate: 16000 }); expect(loud(0, 1.4)).toBeLessThan(0.85); expect(loud(1.6, 3)).toBeGreaterThan(1.15); expect(playLine({ ...line, loud: () => 0.7 })[1].look.brows).not.toBe(me[1].look.brows);
  const had = [key(0, 2, {}), key(20, 2, {}), key(90, 2, {})]; expect(laidOver(had, [key(10, 1, {}), key(30, 1, {})]).map((k) => k.frame)).toEqual([0, 10, 30, 90]); const k2 = [...had]; arrive(k2, 50, 24, { smile: 1 }); expect(k2.map((k) => k.frame + k.over)).toContain(50); arrive(k2, 50, 24, { open: 1 }); expect(k2).toHaveLength(4); expect(k2[2].look).toMatchObject({ smile: 1, open: 1 });
});

it('turns a real face into ours, and many pictures into few keys', async () => {
  // It reads a drawn face, so no picture of anybody is needed here.
  const model = await faceInNode(), see = async (o: Partial<Look>) => { const c = createCanvas(480, 480), x = c.getContext('2d'); x.fillStyle = '#cfd8dd'; x.fillRect(0, 0, 480, 480); drawHead(x as never, { ...HEADS.hero.head, eye: { ...HEADS.hero.head.eye, style: 'real' } }, fit({ ...PLAIN, ...o }), { x: 240, y: 240, tall: 300, sec: 0.5 }); const got = await model.see(x.getImageData(0, 0, 480, 480) as never, true); expect(got).toBeTruthy(); return got!; };
  const still = await see({}), turned = await see({ turn: 25 }), glad = await see({ smile: 1, open: 0.4 }); expect(still.at).toHaveLength(478); expect(Math.abs(lookFrom(still).turn)).toBeLessThan(5); expect(lookFrom(turned).turn).toBeGreaterThan(14); expect(lookFrom(turned, { mirror: true }).turn).toBeLessThan(-14); expect(lookFrom(turned, { head: false }).turn).toBe(0); expect(lookFrom(glad).smile).toBeGreaterThan(0.6); expect(await model.see({ data: new Uint8ClampedArray(200 * 200 * 4).fill(120), width: 200, height: 200 }, true)).toBeNull();
  const played = Array.from({ length: 96 }, (_, i) => fit({ ...PLAIN, turn: 30 * Math.sin(i / 15), smile: i > 40 ? 0.8 : 0, open: i % 16 < 8 ? 0.4 : 0 })), fine = keysFrom(played, 1), slow = played.map((l) => ({ ...l, open: 0 })), rough = keysFrom(slow, 0.1); expect(rough.length).toBeLessThan(fine.length / 2); expect(fine.length).toBeLessThan(96); for (let i = 0; i < 96; i++) expect(Math.abs(lookAt(fine, i, false).turn - played[i].turn)).toBeLessThan(4); expect(keysFrom([null, null])).toEqual([]);
  const calm = new Steady(), shaky = Array.from({ length: 60 }, (_, i) => calm.next(fit({ ...PLAIN, brows: 0.3 + (i % 2 ? 0.03 : -0.03) }), 1 / 24).brows).slice(20); expect(Math.max(...shaky) - Math.min(...shaky)).toBeLessThan(0.05);
});

it('does it all through the tools, on people, puppets and figures, and keeps it in the file', async () => {
  const h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'faces-')), 'a.2dfilm')), run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(r.text); return JSON.parse(r.text); }, layer = (n: string) => h.store.project.scenes[0].layers.find((l) => l.name === n)!;
  await t('add_character', { name: 'Mia', hair: '#202030' }); await t('add_character', { name: 'Tom' }); await t('add_character', { name: 'Bot', species: 'robot' }); await t('add_character', { name: 'Dot', simple_face: true }); const cast = (n: string) => h.store.project.characters.find((c) => c.name === n)!; expect(cast('Mia').look.face!.hair).toBe('#202030'); expect(cast('Bot').look.face).toBeUndefined(); expect(cast('Dot').look.face).toBeUndefined();
  await t('design_face', { who: 'Mia', like: 'woman', hair_style: 'bun', glasses: '#333333', hat: 'cap', eye_size: 1.2 }); expect(cast('Mia').look.face).toMatchObject({ hairStyle: 'bun', glasses: '#333333', hat: { kind: 'cap' } }); await t('design_face', { who: 'Mia', hat: 'none', glasses: 'none' }); expect(cast('Mia').look.face!.hat).toBeUndefined(); expect(cast('Mia').look.face!.glasses).toBeNull(); await t('update_character', { character: 'Mia', skin: '#aa8866' }); expect(cast('Mia').look.face!.skin).toBe('#aa8866');
  for (const [n, x] of [['Mia', 400], ['Tom', 900]] as const) await t('place_character', { scene: 1, character: n, x, y: 700 }); await t('place_character', { scene: 1, character: 'Dot', x: 1100, y: 700 }); expect((await run('act_face', { scene: 1, layer: 'Dot', cues: [{ at: 0, mood: 'sad' }] })).text).toContain('simple round face'); expect((await run('act_face', { scene: 1, layer: 'Nobody', cues: [{ at: 0 }] })).text).toContain('Mia, Tom');
  await t('act_face', { scene: 1, layer: 'Mia', cues: [{ at: 0.5, mood: 'happy', and_mood: 'sad', strength: 0.8, turn: 60, wink: 1 }, { at: 1.5, mood: 'shocked', take: 0.8, signs: true }] }); const looks = () => (layer('Mia').content as Extract<Content, { type: 'character' }>).looks!; expect(looks()).toHaveLength(2); expect(looks()[0].look).toMatchObject({ turn: 60, lidsBy: 1 }); expect(looks()[1]).toMatchObject({ take: 0.8 }); expect(looks()[1].look.turn).toBe(60);
  const line = 'Wait... you kept it? After all these years?'; await t('add_dialogue', { scene: 1, character: 'Mia', text: line, at: 0.6 }); expect((await t('check_film')).issues?.length ?? 0).toBeGreaterThanOrEqual(0); const played = await t('play_line', { scene: 1 }); expect(played.faces.map((f: { who: string }) => f.who).sort()).toEqual(['Mia', 'Tom']); expect(played.lines[0].feels[0]).toContain('thoughtful'); const tom = (layer('Tom').content as Extract<Content, { type: 'character' }>).looks!; expect(tom[0].look.turn).toBeLessThan(0); expect(looks()[1].look.turn).toBeGreaterThanOrEqual(0); expect((await run('play_line', { scene: 1, line: 'xyz' })).text).toContain('No line');
  const fit1 = await t('fit_speech', { line: 'you kept', jaw: 0.5, sounds: [{ at: 0, sound: 'O', strength: 1.3 }] }), clip = () => h.store.project.audio[0]; expect(fit1.sounds).toMatch(/^0\.00 O/); expect(clip().manner).toEqual({ jaw: 0.5, lips: 1 }); await t('fit_speech', { line: 'you kept', again: true }); expect(clip().mouth[0].s).not.toBe('O');
  await t('stage_fight', { scene: 1, name: 'Arena', fighters: [{ name: 'Ren', at: [-1, 0] }, { name: 'Kai', at: [1, 0] }] }); expect((await run('act_face', { scene: 1, layer: 'Ren', cues: [{ at: 0, mood: 'angry' }] })).text).toContain('design_face'); await t('design_face', { scene: 1, who: 'Ren', like: 'hero' }); await t('act_face', { scene: 1, layer: 'Ren', cues: [{ at: 1, mood: 'furious', sign: 'vein' }] }); const ren = () => (layer('Arena').content as Extract<Content, { type: 'space' }>).fighters[0]; expect(ren().looks![0]).toMatchObject({ frame: 24, sign: 'vein' });
  const sheet = await t('make_face_sheet', { character: 'Tom' }); expect(sheet.faces).toBe(12); expect(h.store.project.scenes.at(-1)!.layers).toHaveLength(24); expect((await run('copy_face', { asset: 'none', scene: 1, layer: 'Mia' })).text).toContain('no material'); const again = sanitize(JSON.parse(JSON.stringify(h.store.project))); expect(again.scenes[0].layers.map((l) => l.content)).toEqual(h.store.project.scenes[0].layers.map((l) => l.content)); expect(again.characters).toEqual(h.store.project.characters);
  const frames = looks().map((k) => k.frame); await t('update_film', { fps: 48 }); expect(looks().map((k) => k.frame)).toEqual(frames.map((f) => f * 2)); expect(ren().looks![0].frame).toBe(24); await h.renderFrame(0, 60, 320);
  // A drawn face is copied from a picture onto somebody else.
  const c = createCanvas(480, 480), x = c.getContext('2d'); x.fillStyle = '#cfd8dd'; x.fillRect(0, 0, 480, 480); drawHead(x as never, { ...HEADS.hero.head, eye: { ...HEADS.hero.head.eye, style: 'real' } }, fit({ ...PLAIN, smile: 1, open: 0.4, turn: 20 }), { x: 240, y: 240, tall: 300, sec: 0.5 }); const pic = await h.add(c.toBuffer('image/png'), { name: 'Face', kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } }); await t('copy_face', { asset: pic.id, scene: 1, layer: 'Tom', at: 3 }); const copied = (layer('Tom').content as Extract<Content, { type: 'character' }>).looks!.find((k) => k.frame === 144)!; expect(copied.look.smile).toBeGreaterThan(0.5); expect(copied.look.turn).toBeGreaterThan(10);
});

/** Whether every number in it is a real number. */
const whole = (v: unknown): boolean => { if (typeof v === 'number') return Number.isFinite(v); if (v === null) return false; if (typeof v !== 'object') return true; for (const k in v) if (!whole((v as Record<string, unknown>)[k])) return false; return true; };
it.each(['elder', 'woman', 'hero'] as const)('never loses the corner of a mouth, however the head of the %s is turned', (n) => { for (let i = 0; i < 260; i++) { const m = headMarks(HEADS[n].head, fit({ turn: -80 + i * 0.617, nod: (i % 23) - 11, smile: Math.sin(i), open: (i % 7) / 7, upper: (i % 5) / 5, bite: i % 11 ? 0 : 0.7 }), { x: 0, y: 0, tall: 90, sec: 1 }); expect(whole(m)).toBe(true); } });

it('nods and leans the same way in a room as on paper, blinks once for a turn, and keeps a beard on the side that is seen', async () => {
  const { headSolids } = await import('../src/engine/space/face.ts'), { cleanSpace, newFighter, newSpace } = await import('../src/engine/space/clean.ts'), { newShot, spaceAt } = await import('../src/engine/space/index.ts'); expect(headSolids).toBeTypeOf('function');
  const mid = (o: Partial<Look>) => { const f = { ...newFighter({ id: 'a', cast: 'racer', at: [0, 0], facing: 0 }), head: { ...HEADS.girl.head, eyes: '#12f034' }, looks: [key(0, 0, o)] }, s = cleanSpace(newSpace(400, 400, { fighters: [f] as never, beats: [{ id: 'b', frame: 0, who: 'a', do: 'stand', long: 900, faces: 0 }] as never, shots: [newShot({ id: 's', view: 'free', at: [0, 1.6, 1.8], look: [0, 1.6, 0], lens: 50 })], show: 'fighters' }), 400, 400), pts = JSON.stringify(spaceAt(s, 30)).match(/"polys":\[\[\[[^\]]*\][^}]*?"color":"#[0-9a-f]*"/g) ?? [], eye = pts.filter((p) => { const c = p.match(/#([0-9a-f]{6})/)?.[1]; if (!c) return false; const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)); return g > r * 1.8 && g > b * 1.6 && g > 60; }).flatMap((p) => [...p.matchAll(/\[(-?[\d.]+),(-?[\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])])); expect(eye.length).toBeGreaterThan(5); return [0, 1].map((i) => eye.reduce((a, p) => a + p[i], 0) / eye.length); };
  const calm = mid({}), down = mid({ nod: 25 }), up = mid({ nod: -20 }), lean = mid({ tilt: 20 }); expect(down[1]).toBeGreaterThan(calm[1] + 2); expect(up[1]).toBeLessThan(calm[1] - 2); expect(lean[0]).toBeGreaterThan(calm[0] + 1);
  const keys = [key(0, 0, {}), key(24, 10, { turn: 40 }, { flow: 0.5 }), key(36, 10, { turn: 0 }, { flow: 0.5 }), key(90, 10, { turn: 40 }, { flow: 0.5 })], shut = Array.from({ length: 110 }, (_, i) => lookAt(keys, i, true).lids < 0.5); expect(shut.filter((v, i) => v && !shut[i - 1])).toHaveLength(2);
  const wide = (yaw: number) => { const m = headMarks({ ...HEADS.elder.head, hair: '#ffffff' }, PLAIN, { x: 0, y: 0, tall: 100, sec: 1, yaw }); return m.length; }; expect(wide(180)).toBeLessThan(wide(60));
});

it('reads feelings and sounds in ten languages, and guesses the language when nobody says it', () => {
  const lines: [string, string, string][] = [['de', 'Ich habe solche Angst.', 'scared'], ['de', 'Ich bin nicht traurig.', 'content'], ['fr', "Je suis désolé. C'est ma faute.", 'sad'], ['es', 'Te quiero mucho, abuela.', 'loving'], ['es', 'No tengo miedo.', 'determined'], ['it', 'Non capisco niente.', 'confused'], ['pt', 'Estou com tanta saudade de você.', 'sad'], ['ru', 'Я тебя люблю.', 'loving'], ['ja', '怖くない！', 'determined'], ['ja', 'ごめんなさい。', 'guilty'], ['zh', '我好害怕。', 'scared'], ['zh', '我不怕你！', 'determined'], ['ko', '너무 무서워요.', 'scared'], ['en', 'I am so proud of you.', 'proud'], ['en', 'No!', 'excited'], ['en', 'Come on, Dad.', 'plain']];
  for (const [lang, text, mood] of lines) { expect([text, tongueOf(text)]).toEqual([text, lang]); expect([text, feelings(text)[0].mood]).toEqual([text, mood]); }
  expect(feelings('Basta, spegni subito la musica!', 'plain', 'it')).toMatchObject([{ mood: 'angry' }]); expect(feelings('Stop it! Go away!').map((f) => f.mood)).toEqual(['angry']);
  const of = (t: string, l?: string) => soundsOf(t, l).map((s) => s.s).join(' '); expect(of('妈', 'zh')).toBe('M A'); expect(of('我好', 'zh')).toBe('W O K A U'); expect(of('學', 'zh')).toBe('SH U E'); expect(soundsOf('手紙が', 'ja').map((s) => !!s.any)).toEqual([true, true, true, true, false, false]);
  // Where a Japanese line has a sign that can be said in many ways, what is heard there counts.
  const rate = 16000, tone = (f1: number, f2: number, s: number) => Float32Array.from({ length: rate * s }, (_, i) => { const t = i / rate; let v = 0; for (let h = 1; h < 28; h++) { const f = 130 * h; v += Math.sin(2 * Math.PI * f * t) * (Math.exp(-(((f - f1) / 110) ** 2)) + 0.6 * Math.exp(-(((f - f2) / 160) ** 2))); } return v * 0.1 * Math.min(1, t * 30, (s - t) * 30); }), quiet = new Float32Array(rate * 0.2), parts = [quiet, tone(300, 2300, 0.3), tone(780, 1250, 0.3), quiet], pcm = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let n = 0; for (const p of parts) { pcm.set(p, n); n += p.length; }
  const cues = matchSounds({ channels: [pcm], sampleRate: rate }, '家あ')!, at = (t: number) => cues.filter((c) => c.t <= t).at(-1)!.s; expect(['I', 'E']).toContain(at(0.35)); expect(at(0.68)).toBe('A');
});

it.each(['de', 'ja', 'zh', 'ko'])('puts the sounds of a real voice where they are heard, in %s', async (lang) => {
  const h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'voice-')), 'a.2dfilm')), a = await h.add(await readFile(`films/tongues/material/${lang}.mp3`), { name: lang, kind: 'audio', mime: 'audio/mpeg' } as never), pcm = h.sound(a.id)!, all = hear(pcm), cues = matchSounds(pcm, SPOKEN[lang], lang)!, at = all.map((_, i) => { const t = i * pcm.channels[0].length / pcm.sampleRate / all.length; return cues.filter((c) => c.t <= t).at(-1)!.s!; }), mean = (of: readonly string[], what: 'hiss' | 'loud') => { const l = all.filter((_, i) => of.includes(at[i])).map((s) => s[what]); expect(l.length).toBeGreaterThan(0); return l.reduce((a, v) => a + v, 0) / l.length; };
  expect(mean(['S', 'SH'], 'hiss')).toBeGreaterThan(0.85); expect(mean(['A', 'E', 'I', 'O', 'U'], 'hiss')).toBeLessThan(0.05); expect(mean(['A', 'E', 'I', 'O', 'U'], 'loud')).toBeGreaterThan(mean(['M'], 'loud') + 0.2); expect(mean(['rest'], 'loud')).toBeLessThan(0.1);
});

it('lets hands go to the face, on both kinds of figure, but not the one that holds a weapon', async () => {
  const { momentsAt } = await import('../src/engine/space/index.ts'), { withHands } = await import('../src/engine/space/face.ts'), { cleanSpace, newFighter, newSpace } = await import('../src/engine/space/clean.ts'), { drawCharacter } = await import('../src/engine/character.ts'), { handsAt, HANDS } = await import('../src/engine/face/hands.ts');
  expect(cleanLooks([{ frame: 0, look: {}, hands: 'mouth' }, { frame: 9, look: {}, hands: 'nonsense' }]).map((k) => k.hands)).toEqual(['mouth', undefined]);
  const keys = [key(0, 0, {}), { ...key(24, 6, {}), hands: 'mouth' as const }, key(60, 6, {})]; expect(handsAt(keys, 10)).toBeNull(); expect(handsAt(keys, 48)).toMatchObject({ to: 'mouth', k: 1 }); expect(handsAt(keys, 64)!.k).toBeLessThan(1); expect(handsAt(keys, 90)).toBeNull();
  const s = cleanSpace(newSpace(400, 400, { fighters: [{ ...newFighter({ id: 'a', cast: 'racer', at: [0, 0], facing: 0 }), head: HEADS.girl.head }] as never, beats: [{ id: 'b', frame: 0, who: 'a', do: 'stand', long: 900, faces: 0 }] as never, show: 'fighters' }), 400, 400), body = momentsAt(s, 30).get('a')!.body, far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const h of HANDS.slice(1)) { const now = { from: 'none' as const, to: h, k: 1, sec: 2 }, got = withHands(body, now, PLAIN, [false, false]).body; expect(got.arms.some((a, i) => far(a.wrist, body.arms[i].wrist) > 0.1)).toBe(true); for (const [i, a] of got.arms.entries()) { expect(a.wrist.every(Number.isFinite)).toBe(true); expect(far(a.shoulder, a.elbow)).toBeCloseTo(far(body.arms[i].shoulder, body.arms[i].elbow), 2); } const armed = withHands(body, now, PLAIN, [false, true]).body; expect(armed.arms[1]).toBe(body.arms[1]); }
  const over = withHands(body, { from: 'none', to: 'mouth', k: 1, sec: 1 }, PLAIN, [false, false]).body; expect(far(over.arms[1].wrist, body.head)).toBeLessThan(body.headTall * 0.95);
  const shot = (hands?: (typeof HANDS)[number], facing: 'left' | 'right' = 'right') => { const c = createCanvas(300, 460), g = c.getContext('2d'); g.translate(150, 440); drawCharacter(g as never, { look: { ...DEFAULT_LOOK, face: HEADS.girl.head }, facing, frame: 48, fps: 24, actions: [], expressions: [], mouth: null, seed: 1, looks: [{ ...key(0, 0, {}), ...(hands && { hands }) }] }); return Buffer.from(g.getImageData(0, 0, 300, 460).data.buffer); }, bare = shot(); for (const h of HANDS.slice(1)) for (const way of ['left', 'right'] as const) expect(shot(h, way).equals(way === 'right' ? bare : shot(undefined, way))).toBe(false);
  const line = { text: 'Oh no! What have you done? This was my only one.', mouth: [], seconds: 4, fps: 24, start: 0 }, does = (l: FaceKey[]) => [...new Set(l.flatMap((k) => k.hands ?? []))]; expect(does(playLine(line))).toEqual([]); expect(does(playLine({ ...line, hands: true }))).toEqual(['cheeks']); expect(does(playLine({ ...line, hands: true, not: 'cheeks' }))).toEqual([]); const hears = hearLine({ ...line, hands: true, much: 1.3 }); expect(does(hears)).toEqual(['mouth']); expect(hears.at(-1)!.hands).toBeUndefined();
});

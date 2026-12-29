import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { cues, captionFaults, CAPTIONS, setLines, toImsc, toScc, toSrt, toVtt } from '../src/deliver/captions.ts';
import { cutOf, toEdl, toOtio, toXml } from '../src/deliver/cut.ts';
import { deliver, fileBase, textless, type PictureJob } from '../src/deliver/deliver.ts';
import { DESTINATIONS, destination } from '../src/deliver/destinations.ts';
import { csv } from '../src/deliver/papers.ts';
import { master, slowed, stem, stems, toBroadcastWav } from '../src/deliver/sound.ts';
import { fromTimecode, oneHour, rateOf, toTimecode } from '../src/deliver/timecode.ts';
import { newCharacter, newClip, newLayer, newProject, newScene } from '../src/engine/defaults.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import type { Pcm, Project } from '../src/engine/types.ts';
import { Mov, Pieces } from '../src/export/mov.ts';
import { openFolder } from '../src/export/deliver.ts';
import { encodeProres, same } from '../src/export/prores.ts';
import { loudness, truePeak } from '../src/review/loudness.ts';
import { host } from './help.ts';

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const tone = (seconds: number, hertz: number, loud: number): Pcm => { const c = Float32Array.from({ length: seconds * 48000 }, (_, i) => loud * Math.sin((2 * Math.PI * hertz * i) / 48000)); return { sampleRate: 48000, channels: [c, c] }; };
/** Two scenes with a crossfade, two people and a narrator, music and a noise. */
function film(): Project {
  const p = newProject({ name: 'Ünder the Fir', width: 320, height: 180, fps: 24 }), [a, b] = [newCharacter('Oda'), newCharacter('Mr Crumb')];
  p.characters = [a, b]; p.scenes = [newScene(p, { name: 'One', duration: 72, note: 'Oda waves & leaves' }), newScene(p, { name: 'Two', duration: 96 })]; p.scenes[1].transition = { type: 'crossfade', frames: 12 };
  p.scenes[0].layers.push(newLayer('Title', { type: 'text', text: 'Hello', font: 'sans', size: 40, color: '#ffffff', align: 'center', weight: 700, outline: '', effect: 'none', width: 0 }, 160, 90));
  const line = (text: string, start: number, duration: number, who: string | null, assetId: string) => newClip({ name: text, track: 'dialogue', sceneId: null, start, duration, text, characterId: who, source: { type: 'asset', assetId } });
  p.audio = [line('Once upon a time.', 6, 36, null, 'n'), line('Is anybody here?', 48, 30, a.id, 'a'), line('Only me, the baker, and my warm bread.', 80, 66, b.id, 'b'), newClip({ name: 'Song', track: 'music', sceneId: null, start: 0, duration: 156, source: { type: 'asset', assetId: 'm' } }), newClip({ name: 'Door', track: 'sfx', sceneId: null, start: 40, duration: 12, source: { type: 'sfx', name: 'door', seed: 1 } })];
  return p;
}
const SOUNDS: Record<string, Pcm> = { n: tone(3, 300, 0.2), a: tone(3, 420, 0.3), b: tone(4, 200, 0.25), m: tone(8, 660, 0.12) }, lookup = (id: string) => SOUNDS[id] ?? null;

describe('timecode', () => {
  it('counts as television does', () => {
    const drop = rateOf(30, 'ntsc'), film = rateOf(24, 'ntsc');
    expect([1799, 1800, 17981, 17982, 107892].map((f) => toTimecode(f, drop))).toEqual(['00:00:59;29', '00:01:00;02', '00:09:59;29', '00:10:00;00', '01:00:00;00']);
    for (let f = 0; f < 200000; f += 37) expect(fromTimecode(toTimecode(f, drop), drop)).toBe(f);
    expect(toTimecode(86400, film)).toBe('01:00:00:00'); expect(oneHour(drop)).toBe(107892); expect(rateOf(25, 'ntsc')).toEqual({ num: 25, den: 1 }); expect(fromTimecode('1:2', film)).toBeNull();
  });
});

describe('sound for a destination', () => {
  it('reaches the loudness that is asked for, and the stems add up to the mix', () => {
    const p = film();
    for (const d of [DESTINATIONS['tv-america'], DESTINATIONS.social, DESTINATIONS.streaming]) {
      const m = master(p, lookup, d.loud); expect(Math.abs(m.measured - d.loud.target)).toBeLessThan(0.3); expect(truePeak(m.mix)).toBeLessThanOrEqual(d.loud.peak + 0.05);
      const four = stems(p).filter((s) => ['dialogue', 'narration', 'music', 'effects'].includes(s.id)).map((s) => stem(p, lookup, s, m.shape)); expect(four).toHaveLength(4);
      let off = 0; for (let i = 0; i < m.mix.channels[0].length; i += 7) off = Math.max(off, Math.abs(m.mix.channels[0][i] - four.reduce((n, s) => n + s.channels[0][i], 0))); expect(off).toBeLessThan(1e-5);
    }
    expect(stems(p).map((s) => s.id)).toEqual(['dialogue', 'narration', 'music', 'effects', 'm-and-e', 'mix-minus-narration', 'voice-oda', 'voice-mr-crumb']);
  });
  it('slows sound by a thousandth without a change in what is heard', () => {
    const a = tone(2, 1000, 0.5), b = slowed(a, 1.001); expect(b.channels[0].length).toBe(96096); expect(Math.abs(loudness(a) - loudness(b))).toBeLessThan(0.05);
    const wav = toBroadcastWav(a, { title: 'A', start: 3600, when: new Date(0) }), v = new DataView(wav.buffer); expect(v.getUint32(20 + 338, true)).toBe(3600 * 48000); expect(wav.length).toBe(12 + 8 + 602 + 8 + 16 + 8 + 96000 * 6);
  });
});

describe('captions', () => {
  it('breaks long lines, names who speaks, and says what is heard', () => {
    expect(setLines('Only me, the baker, and all of my very warm bread', 32)).toEqual(['Only me, the baker,', 'and all of my very warm bread']); expect(setLines('Donaudampfschifffahrtsgesellschaftskapitän', 32).every((l) => l.length <= 32)).toBe(true); expect(setLines('今日はとても寒いので、みんなで温かいパンを食べましょう。', 32)).toHaveLength(2);
    const list = cues(film(), CAPTIONS.television), said = list.map((c) => c.lines.join('|')); expect(said[0]).toBe('Once upon a time.'); expect(said.some((l) => l.startsWith('ODA: Is anybody'))).toBe(true); expect(list.every((c) => c.lines.length <= 2 && c.lines.every((l) => l.length <= 32))).toBe(true);
    for (let i = 1; i < list.length; i++) expect(list[i].from).toBeGreaterThanOrEqual(list[i - 1].to); expect(captionFaults([{ from: 0, to: 12, lines: ['A great many words in half a second'], who: null }], CAPTIONS.web, 24)).toHaveLength(1);
  });
  it('writes every kind of file', () => {
    const list = cues(film(), CAPTIONS.web), r = rateOf(24, 'ntsc'); expect(toSrt(list, r)).toContain('00:00:00,250 --> '); expect(toVtt(list, r)).toMatch(/^WEBVTT/); const x = toImsc(list, r, { language: 'en', title: 'A & B' }); expect(x).toContain('ttp:frameRateMultiplier="1000 1001"'); expect(x).toContain('A &amp; B'); expect(x).toContain('begin="6f"');
    const scc = toScc(cues(film(), CAPTIONS.television), r); expect('text' in scc && scc.text).toMatch(/^Scenarist_SCC V1.0\n\n0(0:59|1:00):/); expect(toScc([{ from: 0, to: 24, lines: ['こんにちは'], who: null }], r)).toHaveProperty('why');
  });
  it.skipIf(!ffmpeg)('is read back from line 21 as it was written', () => {
    const dir = mkdtempSync(join(tmpdir(), 'scc-')), list = cues(film(), CAPTIONS.television), scc = toScc(list, rateOf(24, 'ntsc')) as { text: string }; writeFileSync(join(dir, 'a.scc'), scc.text);
    const read = execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'a.scc'), '-f', 'srt', '-']).toString().replace(/<[^>]+>|\{[^}]+\}|\\h/g, ''); for (const c of list) for (const l of c.lines) expect(read).toContain(l);
  });
});

describe('the cut', () => {
  const c = cutOf(film(), rateOf(24, 'film'));
  it('puts a dissolve in the middle of what two shots share', () => {
    expect(c.length).toBe(156); expect(c.shots.map((s) => [s.at, s.from, s.to, s.length])).toEqual([[0, 0, 66, 72], [66, 6, 96, 96]]); expect(c.shots[1].mix).toEqual({ type: 'crossfade', before: 6, after: 6 }); expect(c.tracks.map((t) => t.name)).toEqual(['Narration', 'Oda', 'Mr Crumb', 'Effects', 'Music']);
  });
  it('writes it for editing programs', () => {
    const o = JSON.parse(toOtio(c)); expect(o.global_start_time.value).toBe(86400); expect(o.tracks.children[0].children.map((x: any) => x.OTIO_SCHEMA)).toEqual(['Clip.2', 'Transition.1', 'Clip.2']); expect(o.tracks.children[0].children[2].source_range.start_time.value).toBe(86406);
    expect(toEdl(c)).toContain('002  SH002    V     D    012 01:00:00:00 01:00:04:00 01:00:02:12 01:00:06:12'); const x = toXml(c); expect(x).toContain('<start>-1</start><end>156</end><in>0</in><out>96</out>'); expect(x).toContain('Oda waves &amp; leaves');
  });
});

describe('a delivery', () => {
  it('makes what a destination asks for and says how it measures', async () => {
    const files = new Map<string, Uint8Array>(), jobs: PictureJob[] = [], p = film(); p.job = { code: 'AB-1', version: 'v3', client: 'Fir' };
    const r = await deliver(p, { to: destination('tv-america'), when: new Date(0) }, { sound: lookup, put: async (n, b) => { files.set(n, b); }, picture: async (j) => { jobs.push(j); } });
    expect(fileBase(p)).toBe('AB-1_Under-the-Fir_v3_en'); expect(jobs.map((j) => j.name)).toEqual(['AB-1_Under-the-Fir_v3_en_1920x1080_23976_ProRes422HQ.mov', 'AB-1_Under-the-Fir_v3_en_TEXTLESS_1920x1080_23976_ProRes422HQ.mov']); expect(jobs[1].project.scenes[0].layers).toHaveLength(0); expect(jobs[0].start).toBe(86400 - 90 * 24); expect(r.start).toBe('00:58:30:00');
    // The sound in the file is as long as its pictures: 90 seconds of leader and 156 pictures, at 24000/1001.
    expect(jobs[0].tracks[0].pcm.channels[0].length).toBe(Math.round(((90 * 24 + 156) * 1001 * 48000) / 24000)); expect([...files.keys()].filter((f) => f.endsWith('.wav'))).toHaveLength(9); expect(r.checks.filter((c) => c.ok === false)).toEqual([]); expect(new TextDecoder().decode(files.get([...files.keys()].find((f) => f.endsWith('cue-sheet.csv'))!))).toContain('01:00:00:00,01:00:06:12');
    expect(textless(p).captions).toBe(false); expect(csv([['=1+1', 'a,b']])).toBe('\ufeff\'=1+1,"a,b"\r\n');
  });
  it('says what is wrong before anything is made', async () => {
    const p = film(); p.fps = 25; p.audio.push(newClip({ name: 'x', track: 'dialogue', sceneId: null, start: 140, duration: 10, text: 'Nobody has said this yet.', source: { type: 'silent' } })); const { ok, h } = host(p); h.sound = lookup; const r = await ok('check_delivery', { to: 'tv-america' });
    expect(r.look_at.join(' ')).toMatch(/no recording yet/); expect(r.look_at.join(' ')).toMatch(/another rate/); await expect(ok('deliver_film', { to: 'social' })).rejects.toThrow(/Production/);
    expect(await ok('set_job', { client: 'Fir Pictures', language: 'pt-BR' })).toEqual({ client: 'Fir Pictures', language: 'pt-BR' }); const { job, language } = sanitize(JSON.parse(JSON.stringify(h.store.project))); expect({ job, language }).toEqual({ job: { client: 'Fir Pictures' }, language: 'pt-BR' });
  });
  it.skipIf(!ffmpeg)('writes real files: ten bits, marked colours, a clock, sound as long as the picture', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'deliver-')), h = await Headless.open(join(dir, 'none.2dfilm')), p = film(); p.audio = p.audio.filter((c) => c.source.type !== 'asset');
    await h.deliver(dir, { to: destination('tv-europe'), height: 180, without: ['stems', 'papers'] }, { project: p }); h.close();
    const name = readdirSync(dir).find((f) => f.endsWith('HQ.mov') && !f.includes('TEXTLESS'))!, s = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', join(dir, name)]).toString()).streams;
    expect(s[0]).toMatchObject({ codec_name: 'prores', profile: 'HQ', pix_fmt: 'yuv422p10le', color_space: 'bt709', color_primaries: 'bt709', nb_frames: '406', r_frame_rate: '25/1' }); expect(s[0].tags.timecode).toBe('00:59:50:00'); expect(s[1].codec_name).toBe('pcm_s24le'); expect(Math.abs(s[0].duration - s[1].duration)).toBeLessThan(0.001);
  }, 60000);
});

describe('ProRes from the browser', () => {
  it('goes on at the end of a file after it wrote something further up', async () => {
    // As the browser's own files behave: a write without a place goes on where the last one ended.
    let file = Buffer.alloc(0), at = 0; const handle = { getFileHandle: async () => ({ createWritable: async () => ({ write: async (c: any) => { const b = Buffer.from(c.data ?? c), p = c.position ?? at, next = Buffer.alloc(Math.max(file.length, p + b.length)); file.copy(next); b.copy(next, p); file = next; at = p + b.length; }, close: async () => {} }) }) };
    const f = await (await openFolder(handle as never, null)).put('a.mov'); await f.write(Buffer.from('0000film')); await f.at(0, Buffer.from('size')); await f.write(Buffer.from('mark')); await f.close(); expect(file.toString()).toBe('sizefilmmark');
  });
  it('knows a picture that stays the same, dot for dot', () => { const a = Uint32Array.from({ length: 900 }, (_, i) => i * 77), b = a.slice(); expect(same(a, b)).toBe(true); b[899]++; expect(same(a, b)).toBe(false); expect(same(a, a.subarray(1))).toBe(false); });
  const w = 200, h = 118, data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, ring = Math.hypot(x - 100, y - 59) < 40; data[i] = ring ? 230 : x; data[i + 1] = ring ? 60 : y * 2; data[i + 2] = ring ? 40 : 128; data[i + 3] = x < 20 ? 0 : x < 60 ? (x - 20) * 6 : 255; }
  it.skipIf(!ffmpeg)('is read by ffmpeg as the picture that went in, see-through parts and all', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'prores-'));
    for (const [flavour, clear, best] of [['prores', false, 30], ['prores4444', true, 40]] as const) {
      const s = new Pieces(), mov = await Mov.open(s, { width: w, height: h, num: 24000, den: 1001, fourcc: flavour === 'prores' ? 'apch' : 'ap4h', clear, tracks: [{ name: 'Mix', pcm: tone(1, 500, 0.2) }], start: 86400, drop: false, frames: 24 }); for (let i = 0; i < 24; i++) await mov.picture(encodeProres({ data, width: w, height: h }, flavour, clear)); await mov.close();
      const file = join(dir, `${flavour}.mov`); writeFileSync(file, Buffer.from(await s.blob('video/quicktime').arrayBuffer()));
      const about = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]).toString()).streams; expect(about[0]).toMatchObject({ codec_name: 'prores', width: w, height: h, nb_frames: '24', r_frame_rate: '24000/1001' }); expect(about[0].tags.timecode).toBe('01:00:00:00'); expect(about[1]).toMatchObject({ codec_name: 'pcm_s24be', nb_frames: '48048' });
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e8 }); let sum = 0, n = 0, far = 0;
      for (let i = 0; i < raw.length; i += 4) { if (clear) far = Math.max(far, Math.abs(raw[i + 3] - data[i + 3])); for (let k = 0; k < 3; k++) { sum += (raw[i + k] - data[i + k]) ** 2; n++; } } expect(10 * Math.log10((255 * 255) / (sum / n))).toBeGreaterThan(best); expect(far).toBeLessThanOrEqual(1);
    }
    expect(readFileSync(join(dir, 'prores.mov')).subarray(4, 12).toString('latin1')).toBe('ftypqt  ');
  }, 30000);
});

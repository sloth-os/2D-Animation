/**
 * The Last Bamboo: a five-minute fight of two pandas. Every picture is a drawing from an image model; all movement comes
 * from the studio's own tools: drawings that take turns, a camera, speed lines, ink frames, freezes and shaking.
 *   node films/pandas/film.ts                       put the film together from the material
 *   node films/pandas/film.ts --make --budget 15    make missing drawings, voices and music (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *     --pictures MODEL  one image model for every drawing    --shots a,b  only these shots    --retakes FILE  what to draw again
 *   node films/pandas/film.ts --render out.mp4 [--height 720] [--from 58 --to 90]   --frames DIR [--every 0.25] [--only name]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFilm } from '../../src/engine/check.ts';
import { spans } from '../../src/engine/film.ts';
import { Director } from '../director.ts';
import { BLOWS, sheetName } from './blows.ts';
import { edit } from './edit.ts';
import { DRAWINGS, EXTRA, type Who } from './drawings.ts';
import { sheets, STYLE } from './look.ts';
import { score } from './score.ts';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined), url = process.env.MM_GATEWAY_URL;
const d = await Director.open(value('film') ?? '/tmp/pandas.2dfilm', value('material') ?? join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: has('make'), budget: Number(value('budget') ?? 15), pictures: value('pictures') ?? (has('make') ? undefined : 'any') });
/** What to make again, and with which words. It is kept beside the film, so that the film is the same every time. */
const notes = value('retakes') ?? join(here, 'retakes.json'), again: { takes?: Record<string, number>; places?: Record<string, string>; drawings?: Record<string, string[]> } = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
d.takes = again.takes ?? {};
for (const [id, prompt] of Object.entries(again.places ?? {})) EXTRA[id][0] = prompt;
for (const [id, keys] of Object.entries(again.drawings ?? {})) DRAWINGS[id].keys = keys;
// What earlier rounds of the same run have spent counts too.
const tally = value('tally'); if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });
await d.do('update_film', { name: 'The Last Bamboo', width: 1920, height: 1080, fps: 24, style: STYLE, captions: false });
await sheets(d);
await d.do('update_film', { style: 'one finished drawing from a hand-drawn 2D anime feature film: strong tapered black ink outlines, flat cel shading in two tones, painted gouache backgrounds, dramatic rim light, bold dynamic composition, expressive key animation. Drawn, never 3D, never photographic. One single picture that fills the whole frame: no panels, no border, no lettering, no sound-effect words, no speech bubbles, no watermark' });
for (const [name, [prompt, like]] of Object.entries(EXTRA)) await d.set(name, prompt, like, true);

/** The model sheets that a drawing must follow, and how the prompt speaks of them. */
const CAST: Record<Who, [string, string][]> = {
  '': [], b: [['bao', 'BAO, the small white panda with the red scarf and the teal jacket']], k: [['kuro', 'KURO, the huge panda with the scarred, violet left eye, the long charcoal coat and iron bracers']],
  bk: [['bao', 'BAO, the small white panda with the red scarf and the teal jacket'], ['kuro', 'KURO, the huge panda, twice as broad, with the scarred, violet left eye, the long charcoal coat and iron bracers']],
  c: [['cubs', 'the cast LITTLE BAO, LITTLE KURO and the MASTER']], m: [],
};
const only = value('shots')?.split(','), jobs = Object.entries(DRAWINGS).filter(([id]) => !only || only.includes(id));
await Promise.all(Array.from({ length: d.generate ? Number(process.env.AT_ONCE) || 6 : 1 }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const [id, { place, who, keys }] = job, cast = CAST[who], once = who === 'bk' ? ' Exactly one BAO and exactly one KURO.' : who === 'b' ? ' Exactly one panda.' : who === 'k' ? ' Exactly one panda.' : '';
    for (const [i, key] of keys.entries()) {
      const before = `${id}-${i}`, first = i === 0, refs = first ? [...cast.map(([k]) => k), place] : [before, ...cast.map(([k]) => k)], sheet = (n: number) => cast.map(([, text], k) => `Picture ${n + k} is the model sheet of ${text}.`).join(' ');
      const made = await d.set(`${id}-${i + 1}`, first
        ? `${sheet(1)} Picture ${cast.length + 1} shows the place, its light and its weather. Draw this shot, from its own new camera angle: ${key}.${once}`
        : `Picture 1 is the previous drawing of an animated shot. ${sheet(2)} Draw the next drawing of the same shot, an instant later, from the very same camera, with the same background, light and size of the figures. What has changed: ${key}.${once}`, refs, true);
      if (!made && d.generate) break; // The next one is drawn from this one.
    }
  }
}));
// The sheets of the big blows are bought by poses.ts, and only read here.
const make = d.generate; d.generate = false; for (const id of Object.keys(BLOWS)) for (const i of BLOWS[id].sheets.keys()) await d.set(sheetName(id, i + 1), '', undefined, true);
d.missing = d.missing.filter((x) => !x.includes('changed') || !/-s\d |^blow-/.test(x)); d.generate = make;
await edit(d);

const p = d.h.store.project, all = spans(p), total = all.at(-1)!.end / 24, at = (name: string) => { const i = p.scenes.findIndex((s) => s.name === name); if (i < 0) throw new Error(`There is no shot "${name}".`); return all[i].start / 24; };
// The music is written for these cuts, so it is worked out again whenever the timing changes.
{
  const cuts = p.scenes.map((x, i) => [x.name, all[i].start]), key = createHash('sha1').update(JSON.stringify(cuts) + readFileSync(join(here, 'score.ts'), 'utf8')).digest('hex').slice(0, 10), file = join(tmpdir(), `pandas-score-${key}.mp3`);
  if (!existsSync(file)) {
    const { left, right } = score(at, total), raw = new Float32Array(left.length * 2); for (let i = 0; i < left.length; i++) { raw[2 * i] = left[i]; raw[2 * i + 1] = right[i]; }
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0', '-b:a', '224k', file], { input: Buffer.from(raw.buffer), maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(`The music could not be written: ${r.stderr}`);
  }
  const made = await d.h.add(new Uint8Array(readFileSync(file)), { name: 'Score', kind: 'audio', mime: 'audio/mpeg', provenance: { origin: 'rendered' } });
  await d.do('add_sound', { asset: made.id, track: 'music', at: 0, seconds: total, volume: 0.62 });
}
for (const i of checkFilm(d.h.store.project)) if (i.level === 'problem') console.log(`${i.scene ?? ''} ${i.text}`);
if (has('list')) all.forEach((x, i) => console.log(`${(x.start / 24).toFixed(1).padStart(6)}  ${p.scenes[i].name} (${(p.scenes[i].duration / 24).toFixed(1)} s)`));
console.log(`${total.toFixed(1)} s, ${p.scenes.length} shots. Spent now: $${d.spent.toFixed(3)}. Paid so far: $${Object.values(d.manifest).reduce((n, m) => n + (m.cost_usd ?? 0), 0).toFixed(3)}.${d.missing.length ? ` Missing ${d.missing.length}: ${d.missing.slice(0, 12).join(', ')}.` : ''}`);
await d.h.flush();
if (has('frames')) { const { mkdirSync, writeFileSync } = await import('node:fs'), dir = value('frames')!, only = value('only')?.split(','); mkdirSync(dir, { recursive: true }); for (const [i, s] of d.h.store.project.scenes.entries()) if (!only || only.includes(s.name)) for (let f = 0; f < s.duration; f += Math.round(Number(value('every') ?? 0.5) * 24)) writeFileSync(join(dir, `${String(i + 1).padStart(3, '0')}-${String(f).padStart(4, '0')}.jpg`), Buffer.from((await d.h.renderFrame(i, f, 480)).data, 'base64')); }
if (value('sound')) { const { mixdown, toWav } = await import('../../src/engine/mix.ts'); (await import('node:fs')).writeFileSync(value('sound')!, toWav(mixdown(d.h.store.project, (id) => d.h.sound(id)))); }
if (value('render')) await d.h.render(value('render')!, Number(value('height') ?? 1080));
d.h.close();
if (d.failed.length) process.exitCode = 1;

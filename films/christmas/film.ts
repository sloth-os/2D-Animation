/**
 * Buys the drawings of The Long Red Scarf in stages, so that somebody can look before the next stage builds on them:
 * places and cast, then the main poses, then the drawings halfway between them, then those halfway between all of these.
 *   node films/christmas/film.ts --make --budget 5 [--shots a,b]    (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 * What to make is in retakes.json: { stage, only, takes, places, sheets, views }. scenes.ts puts the film together.
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { PAINTED, WALL } from './look.ts';
import { LINES, LOOK, MORE_CAST, NAMES, PLACES, SHOTS, sheetName } from './shots.ts';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined), url = process.env.MM_GATEWAY_URL, make = has('make');
const d = await Director.open(value('film') ?? '/tmp/christmas.2dfilm', value('material') ?? join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: make, budget: Number(value('budget') ?? 5), pictures: value('pictures') ?? (make ? undefined : 'any') });
type Stage = 'places' | 'keys' | 'halves' | 'quarters';
const notes = value('retakes') ?? join(here, 'retakes.json'), again: { stage?: Stage | Stage[]; only?: string[]; takes?: Record<string, number>; places?: Record<string, string>; sheets?: Record<string, Record<string, string[]>>; views?: Record<string, string> } = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
d.takes = again.takes ?? {};
for (const [id, text] of Object.entries(again.places ?? {})) { if (MORE_CAST[id]) MORE_CAST[id][0] = text; else PLACES[id][0] = text; }
for (const [id, text] of Object.entries(again.views ?? {})) SHOTS[id].view = text;
for (const [id, all] of Object.entries(again.sheets ?? {})) for (const [n, poses] of Object.entries(all)) SHOTS[id].sheets[Number(n) - 1] = poses;
const tally = value('tally'); if (tally && existsSync(tally)) d.spent = Number(readFileSync(tally, 'utf8')) || 0;
process.on('exit', () => { if (tally) writeFileSync(tally, String(d.spent)); });
const stages = [again.stage ?? 'places'].flat(), only = again.only ?? value('shots')?.split(','), wanted = (id: string) => !only || only.includes(id), WHERE = ['Top left', 'Top right', 'Bottom left', 'Bottom right'];
/** Runs jobs side by side, as many as the provider likes. */
const pool = async (jobs: (() => Promise<unknown>)[]) => { const left = [...jobs]; await Promise.all(Array.from({ length: make ? Number(process.env.AT_ONCE) || 6 : 1 }, async () => { for (let j = left.shift(); j; j = left.shift()) await j(); })); };
/** What the trial or an earlier stage has made: it is read here and never bought again. */
const read = async (key: string) => { if (!d.has(key)) return null; return d.keep(key); };

await d.do('update_film', { name: 'The Long Red Scarf', width: 1920, height: 1080, fps: 24, style: LOOK, captions: false });
for (const k of ['cast', 'sammy', 'roise', 'valley', 'room', 'porch', 'pass']) await read(k);
if (stages.includes('places')) {
  await d.set('pip', ...MORE_CAST.pip, true); await pool(['vixen', 'goat', 'folk'].map((k) => () => d.set(k, ...MORE_CAST[k], true)));
  await d.do('update_film', { style: PAINTED }); const todo = Object.keys(PLACES).filter((k) => PLACES[k][0]);
  // A place that is painted after another one waits for it.
  while (todo.length) { const ready = todo.filter((k) => { const like = PLACES[k][1]; return !like || !todo.includes(like); }); await pool(ready.map((k) => () => d.set(k, PLACES[k][0], PLACES[k][1], true))); for (const k of ready) todo.splice(todo.indexOf(k), 1); }
  await d.do('add_scene', { name: 'Voices', seconds: 60 });
  for (const [key, [who, text, speed]] of Object.entries(LINES)) { const r = await d.do('add_dialogue', { scene: 'Voices', text, at: 0 }); await d.voice(key, r.sound, { voice: who, ...(speed && { speed }) }, text); }
} else for (const k of ['pip', 'vixen', 'goat', 'folk']) await read(k);

const SHEET = { width: 2144, height: 1206 }, GRID = 'four drawings in a grid of two by two, each exactly a quarter of the picture, with no lines, frames or numbers between them';
await d.do('update_film', { ...SHEET, style: `an animation sheet: ${GRID}. ${LOOK}` });
const TRIAL = ['tree', 'gift', 'thread'];
if (stages.includes('keys')) await pool(Object.entries(SHOTS).filter(([id]) => wanted(id) && !TRIAL.includes(id)).map(([id, s]) => async () => {
  for (const [i, poses] of s.sheets.entries()) {
    const cast = s.who.map((w, k) => `Picture ${k + 1} is the model sheet of ${NAMES[w]}.`).join(' '), before = i ? ` Picture ${s.who.length + 1} is the sheet before this one: go on from its bottom right drawing, with the same view and the same sizes.` : '';
    const made = await d.set(sheetName(id, i + 1), `${cast}${before} Draw four drawings of one continuous shot, one after another, in a grid of two by two, ${WALL}. ${s.view}. Each quarter is the whole picture of the shot, in wide format. The camera, the place and the size of everything are the same in all four. Nobody appears twice in one drawing, and only who is named here appears. ${poses.map((p, k) => `${WHERE[k]}: ${p}.`).join(' ')}`, [...s.who, ...(i ? [sheetName(id, i)] : [])], true);
    if (!made && make) break;
  }
}));
for (const stage of (['halves', 'quarters'] as const).filter((x) => stages.includes(x))) {
  type Pen = ReturnType<ReturnType<typeof createCanvas>['getContext']>;
  const W = SHEET.width / 2, H = SHEET.height / 2, copy = async (x: Pen, key: string, k: number, to: number) => { const im = await loadImage(Buffer.from(d.h.material.get(d.known(key)!)!)), w = im.width / 2, h = im.height / 2; x.drawImage(im, (k % 2) * w, Math.floor(k / 2) * h, w, h, (to % 2) * W, Math.floor(to / 2) * H, W, H); };
  const between = (key: string, a: string, b: string) => d.set(key, `Picture 1 and picture 2 are two animation sheets of the same shot, each with ${GRID}. Every quarter of picture 2 shows the same moment a little later than the same quarter of picture 1. Draw a new sheet of the same kind, ${WALL}: every quarter holds the one drawing that comes exactly halfway in time between that quarter of picture 1 and that quarter of picture 2, as an inbetweener in an animation studio draws it. Every head, eye, ear, paw, foot, cloth and thing is halfway along its move, on a natural arc. What is the same in both stays exactly the same, in the same place, size and colour. One clear drawing in each quarter, never a double image, nobody twice`, [a, b], true);
  const jobs = Object.entries(SHOTS).filter(([id, s]) => wanted(id) && (s.between ?? 3) > (stage === 'halves' ? 0 : 1)).flatMap(([id, s]) => s.sheets.map((_, i) => async () => {
    const n = s.sheets.length, key = sheetName(id, i + 1), next = `${key}-next`; for (let q = 1; q <= n; q++) await read(sheetName(id, q)); if (!d.known(key)) return;
    // The sheet that follows, moved on by one drawing: what each quarter leads to.
    if (!d.known(next)) { const c = createCanvas(SHEET.width, SHEET.height), x = c.getContext('2d'); for (let k = 0; k < 4; k++) { const at = i * 4 + k + 1, to = at < n * 4 ? at : s.loop ? 0 : at - 1; await copy(x, sheetName(id, Math.floor(to / 4) + 1), to % 4, k); } await d.lend(next, c.toBuffer('image/webp', 95)); }
    if (stage === 'halves') await between(`${key}-h`, key, next);
    else if (await read(`${key}-h`)) { await between(`${key}-q`, key, `${key}-h`); await between(`${key}-t`, `${key}-h`, next); }
  }));
  await pool(jobs);
}
console.log(`Spent now: $${d.spent.toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`); await d.h.flush(); d.h.close(); if (d.failed.length) process.exitCode = 1;

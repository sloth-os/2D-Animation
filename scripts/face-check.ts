/**
 * Works on faces in Chrome as an animator does: takes hold of a head, picks a feeling, lets a line act itself, changes a sound, designs a head,
 * and acts in front of the camera. The camera is a film of a drawn face, so nobody has to sit there, and the film says what must come out.
 *
 * Run: npm run build && npm start, then node scripts/face-check.ts http://localhost:5178
 */
import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { produce } from 'immer';
import { chromium } from 'playwright-core';
import { newCharacter, newClip, newLayer, newProject } from '../src/engine/defaults.ts';
import { HEADS } from '../src/engine/face/clean.ts';
import { drawHead } from '../src/engine/face/head.ts';
import { fit, PLAIN } from '../src/engine/face/look.ts';
import { mouthFromText } from '../src/engine/lipsync.ts';

/** Three seconds of a drawn face: calm, then it smiles and turns to the right of the picture, then back. */
function camera(file: string) {
  const w = 480, h = 360, f = openSync(file, 'w'), c = createCanvas(w, h), x = c.getContext('2d'), head = { ...HEADS.hero.head, eye: { ...HEADS.hero.head.eye, style: 'real' as const } }; writeSync(f, `YUV4MPEG2 W${w} H${h} F24:1 Ip A1:1 C420jpeg\n`);
  for (let i = 0; i < 72; i++) {
    const on = Math.max(0, Math.min(1, (i - 14) / 10)) * Math.max(0, Math.min(1, (66 - i) / 8)); x.fillStyle = '#cfd8dd'; x.fillRect(0, 0, w, h); drawHead(x as never, head, fit({ ...PLAIN, smile: on, open: on * 0.4, turn: on * 24 }), { x: w / 2, y: h / 2, tall: 235, sec: 0.5 });
    const d = x.getImageData(0, 0, w, h).data, out = Buffer.alloc((w * h * 3) / 2); for (let j = 0; j < w * h; j++) out[j] = 0.299 * d[j * 4] + 0.587 * d[j * 4 + 1] + 0.114 * d[j * 4 + 2];
    for (let v = 0; v < h / 2; v++) for (let u = 0; u < w / 2; u++) { const j = (v * 2 * w + u * 2) * 4, r = d[j], g = d[j + 1], b = d[j + 2], k = v * (w / 2) + u; out[w * h + k] = 128 - 0.169 * r - 0.331 * g + 0.5 * b; out[w * h * 1.25 + k] = 128 + 0.5 * r - 0.419 * g - 0.081 * b; }
    writeSync(f, 'FRAME\n'); writeSync(f, out);
  } closeSync(f);
}
const film = join(tmpdir(), 'face.y4m'); camera(film);
const base = process.argv[2] ?? 'http://localhost:5178', browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${film}`] }), page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = []; mkdirSync('out', { recursive: true });
page.setDefaultTimeout(15_000); page.on('pageerror', (e) => errors.push(e.stack ?? e.message)); let step = 'opening'; const shots: string[] = [], shot = async (n: string) => { const path = `out/face-${n}.png`; await page.screenshot({ path }); shots.push(path); }, say = (s: string) => { step = s; }, need = (ok: unknown, what: string) => { if (!ok) throw new Error(what); };
const mia = newCharacter('Mia'), tom = newCharacter('Tom'); mia.look.face = HEADS.woman.head; tom.look.face = HEADS.hero.head; const line = 'Wait... you kept it? After all these years?';
const project = produce(newProject({ name: 'Faces' }), (d) => { d.characters.push(mia, tom); const s = d.scenes[0]; s.duration = 144; for (const [i, c] of [mia, tom].entries()) { const l = newLayer(c.name, { type: 'character', characterId: c.id, facing: i ? 'left' : 'right', actions: [{ frame: 0, action: 'idle' }], expressions: [{ frame: 0, expression: 'neutral' }] }, i ? 880 : 400, 1150); l.transform.scaleX.value = l.transform.scaleY.value = 2.2; s.layers.push(l); } d.audio.push(newClip({ track: 'dialogue', source: { type: 'silent' }, sceneId: s.id, start: 14, duration: 72, text: line, characterId: mia.id, mouth: mouthFromText(line, 3), name: 'Her line' })); });
/** What the stage shows, as one number for every small square of a part of it. */
const seen = (x0: number, x1: number) => page.locator('.stage > canvas').evaluate((c, [a, b]) => { const k = c as HTMLCanvasElement, w = Math.round(k.width * (b - a)), d = k.getContext('2d')!.getImageData(Math.round(k.width * a), 0, w, k.height).data, out: number[] = []; for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const i = (Math.floor((y / 40) * k.height) * w + Math.floor((x / 40) * w)) * 4; out.push(d[i] + d[i + 1] + d[i + 2]); } return out; }, [x0, x1]), other = (a: number[], b: number[]) => a.filter((v, i) => Math.abs(v - b[i]) > 40).length;
const left = () => seen(0.1, 0.5), right = () => seen(0.6, 0.95), marks = () => page.locator('.mark.faced').count();
try {
  await page.goto(base); await page.locator('dialog[open] input[type=file]').first().setInputFiles({ name: 'Faces.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) }); await page.locator('dialog[open]').waitFor({ state: 'detached' }); await page.waitForTimeout(500);
  say('picking Mia'); await page.locator('.row .name', { hasText: 'Mia' }).click(); const pad = page.locator('.face-desk .head-pad'); await pad.waitFor(); let was = await left(); const still = await right();
  say('taking hold of the head'); const b = (await pad.locator('canvas').boundingBox())!; await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.2); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.5 - 70, b.y + b.height * 0.2, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300); let now = await left(); need(other(was, now) > 20, `The head did not turn on the stage: ${other(was, now)} squares changed.`); need(other(still, await right()) < 8, 'Somebody else moved too.'); was = now;
  say('picking a feeling'); await page.keyboard.press('Shift+ArrowRight'); await page.getByRole('button', { name: 'Angry', exact: true }).first().click(); await page.locator('.moods').getByRole('button', { name: 'Furious' }).click(); await page.waitForTimeout(400); now = await left(); need(other(was, now) > 6, 'The feeling is not seen on the stage.'); need(await page.locator('.moods .on', { hasText: 'Furious' }).count() === 1, 'The feeling is not marked.'); await shot('furious');
  say('letting the lines act themselves'); await page.getByRole('button', { name: 'Clear all' }).click(); need(await marks() === 0, 'The face was not cleared.'); await page.getByRole('button', { name: 'Act the lines of this scene' }).click(); await page.getByText('is acted', { exact: false }).waitFor(); need(await marks() > 8, `Only ${await marks()} moments were acted, by two people.`); await shot('acted');
  say('changing a sound'); await page.locator('.row button.head', { hasText: 'Her line' }).click(); const strip = page.locator('.sound-strip button'); await strip.first().waitFor(); const n = await strip.count(); need(n > 15, `Only ${n} sounds are shown.`); await strip.nth(3).click(); await page.locator('.sounds').getByLabel('Sound').selectOption({ label: 'Oo' }); need(await page.locator('.sound-strip button.on', { hasText: 'U' }).count() === 1, 'The sound did not change.'); await shot('sounds');
  say('designing a head'); await page.locator('.row .name', { hasText: 'Tom' }).click(); await page.getByRole('button', { name: 'Change look' }).click(); const dialog = page.locator('dialog[open]'); await dialog.locator('.heads button').nth(5).click(); await page.waitForTimeout(400); await shot('design'); await dialog.getByRole('button', { name: 'Done' }).click();
  say('turning the camera on'); await page.locator('.row .name', { hasText: 'Tom' }).click(); await page.getByRole('button', { name: 'Clear all' }).click(); const own = page.locator('.own-face'); await own.locator('summary').click(); await own.getByRole('button', { name: 'Turn the camera on' }).click(); await own.getByText('It follows you').waitFor({ timeout: 60_000 }); await shot('camera');
  say('filming'); const t0 = Date.now(); await own.getByRole('button', { name: 'Film from the playhead' }).click(); await page.waitForTimeout(3600); await own.getByRole('button', { name: 'Stop' }).click(); await page.getByText('of your acting are on Tom', { exact: false }).waitFor({ timeout: 90_000 }); const told = await page.getByText('of your acting are on Tom', { exact: false }).innerText(); console.log(`${told} It took ${((Date.now() - t0) / 1000).toFixed(1)} s, filming included.`); await page.waitForTimeout(300); need(await marks() > 3, 'The take left no moments.'); await own.getByRole('button', { name: 'Camera off' }).click();
  // Somewhere in the take the drawn face smiled and turned, and so must Tom.
  say('looking at the take'); const looks: number[][] = []; await page.keyboard.press('Home'); for (let i = 0; i < 7; i++) { await page.waitForTimeout(200); looks.push(await right()); for (let k = 0; k < 10; k++) await page.keyboard.press('ArrowRight'); if (i === 3) await shot('take'); } const most = Math.max(...looks.map((l) => other(looks[0], l))); need(most > 25, `The take moved the face too little: ${most} squares.`);
  if (errors.length) throw new Error(`Errors on the page:\n${errors.slice(0, 3).join('\n').slice(0, 1500)}`); console.log('Turned, felt, acted, spoken, designed and filmed.');
} catch (e) { await shot('trouble').catch(() => {}); console.error(`It went wrong while ${step}.`, (await page.locator('.toast, .bad').allInnerTexts().catch(() => [])).join(' | '), errors.slice(0, 3).join('\n').slice(0, 1200), (await page.locator('.inspector, aside.right, .panel').allInnerTexts().catch(() => [])).join(' ').replace(/\s+/g, ' ').slice(0, 1800)); throw e; }
finally {
  await browser.close();
  const w = 640, sheet = createCanvas(w * 3, Math.ceil(shots.length / 3) * 445), x = sheet.getContext('2d'); for (const [i, path] of shots.entries()) { const img = await loadImage(path), k = Math.min(w / img.width, 445 / img.height); x.drawImage(img, (i % 3) * w, Math.floor(i / 3) * 445, img.width * k, img.height * k); } const text = sheet.toBuffer('image/webp', 60).toString('base64'); for (let i = 0; i < text.length; i += 4000) console.log(`PICTURE ${text.slice(i, i + 4000)}`);
}

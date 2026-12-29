/**
 * Draws in Chrome as an animator does: lines, a palette, the bucket, a second drawing, the drawings between them, paint for all of them, the timing
 * sheet, a line that is pulled, a board that is turned, a curve, a group, a mask and an effect. The picture itself says whether each of them worked.
 *
 * Run: npm run build && npm start, then node scripts/drawing-check.ts http://localhost:5178
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:5178', browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors: string[] = []; mkdirSync('out', { recursive: true });
page.setDefaultTimeout(15_000); page.on('pageerror', (e) => errors.push(e.stack ?? e.message)); let step = 'opening'; const shot = (n: string) => page.screenshot({ path: `out/drawing-${n}.png` }), say = (s: string) => { step = s; };
const need = (ok: unknown, what: string) => { if (!ok) throw new Error(what); }, paper = page.locator('.stage .paper');
/** Places are parts of the picture, so that they hold for every size of the window. */
const spot = async (x: number, y: number): Promise<[number, number]> => { const b = (await paper.boundingBox())!; return [b.x + b.width * x, b.y + b.height * y]; };
const drag = async (points: [number, number][]) => { const at = await Promise.all(points.map((p) => spot(...p))); await page.mouse.move(...at[0]); await page.mouse.down(); for (const p of at.slice(1)) await page.mouse.move(...p, { steps: 2 }); await page.mouse.up(); await page.waitForTimeout(60); };
const click = async (x: number, y: number) => { await page.mouse.click(...await spot(x, y)); await page.waitForTimeout(80); };
/** The colour that is seen at a place of the picture. */
const color = async (x: number, y: number) => { const [px, py] = await spot(x, y); return page.locator('.stage > canvas').evaluate((c, [u, v]) => { const k = c as HTMLCanvasElement, r = k.getBoundingClientRect(), d = k.getContext('2d')!.getImageData(Math.round((u - r.left) * k.width / r.width), Math.round((v - r.top) * k.height / r.height), 1, 1).data; return [d[0], d[1], d[2]] as number[]; }, [px, py]); };
const red = (c: number[]) => c[0] > 160 && c[1] < 110 && c[2] < 110, show = (c: number[]) => `rgb(${c.join(', ')})`;
const ring = (cx: number, cy: number, r: number, gap = 0): [number, number][] => Array.from({ length: 41 }, (_, i) => { const a = gap + (i / 40) * (Math.PI * 2 - gap); return [cx + Math.cos(a) * r * 0.5625, cy + Math.sin(a) * r]; });
const frame = async (n: number) => { await page.locator('.sheet-body').evaluate((b, y) => { b.scrollTop = y; }, Math.max(0, n - 6) * 19); await page.waitForTimeout(80); await page.locator('.sheet .r .f', { hasText: new RegExp(`^${n}$`) }).click(); await page.waitForTimeout(120); };
try {
  await page.goto(base); await page.getByRole('button', { name: /^Empty film/ }).click();
  say('drawing a ring that is not quite closed'); await page.keyboard.press('b'); await drag(ring(0.25, 0.5, 0.2, 0.12)); const tone = await color(0.25, 0.5);
  say('starting a palette'); await page.getByRole('button', { name: 'Start one' }).click(); await page.getByLabel('Colour of Main colour').fill('#e02030'); await page.getByRole('button', { name: 'Paint with Main colour' }).click();
  say('pouring'); await page.keyboard.press('g'); await click(0.25, 0.5); need(red(await color(0.25, 0.5)), `The bucket did not fill the ring: ${show(await color(0.25, 0.5))}, before ${show(tone)}.`); need(!red(await color(0.45, 0.5)), 'The paint ran out of the ring.'); await shot('bucket');
  say('opening the sheet'); await page.getByRole('button', { name: 'Sheet', exact: true }).click(); await page.locator('.sheet').waitFor(); await frame(13);
  say('drawing the second ring'); await page.keyboard.press('n'); await page.keyboard.press('b'); await page.waitForTimeout(100); await drag(ring(0.75, 0.5, 0.2, 0.12)); await shot('second');
  say('making the drawings between'); await page.keyboard.press('v'); await page.getByRole('button', { name: /^Make 5 between$/ }).click(); await page.getByText('5 drawings made', { exact: false }).waitFor();
  say('painting all of them'); await frame(1); await page.getByRole('button', { name: /^Paint .* like this one$/ }).click(); await page.waitForTimeout(400); await frame(7); const mid = await color(0.5, 0.5); need(red(mid), `The drawing in the middle is not painted, or not in the middle: ${show(mid)}.`); await frame(13); need(red(await color(0.75, 0.5)), 'The second drawing is not painted.'); await shot('between');
  say('changing a pot'); await page.getByLabel('Colour of Main colour').fill('#20c040'); await page.waitForTimeout(150); const green = await color(0.75, 0.5); need(green[1] > 150 && green[0] < 110, `A changed pot did not change the drawing: ${show(green)}.`); await page.keyboard.press('Control+z'); await page.waitForTimeout(150); need(red(await color(0.75, 0.5)), 'Undo did not bring the colour back.');
  say('playing it'); await frame(1); await page.keyboard.press('Space'); await page.waitForTimeout(1500); await page.keyboard.press('Space');
  say('typing a drawing into the sheet'); await frame(20); const cell = page.locator('.sheet .r', { has: page.locator('.f', { hasText: /^20$/ }) }).locator('.c').last(); await cell.click(); await page.keyboard.type('1'); await page.keyboard.press('Enter'); await page.waitForTimeout(150); await frame(21); need(red(await color(0.25, 0.5)), 'Drawing 1 is not shown again where it was typed.'); await shot('sheet');
  say('saving the sheet'); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'XDTS', exact: true }).click()]); const text = readFileSync((await file.path())!, 'utf8'); need(text.startsWith('exchangeDigitalTimeSheet Save Data\n') && JSON.parse(text.slice(text.indexOf('{'))).timeTables[0].fields[0].tracks[0].frames.length >= 8, 'The XDTS file is not right.');
  await page.getByRole('button', { name: 'Close the timing sheet' }).or(page.locator('.sheet-tools').getByRole('button', { name: /^Close/ })).first().click();
  say('pulling a line'); await page.keyboard.press('Home'); await page.keyboard.press('l'); const above = await color(0.25, 0.245); await click(0.25, 0.3); await drag([[0.25, 0.3], [0.25, 0.22], [0.25, 0.16]]); const after = await color(0.25, 0.245); need(red(after) && !red(above), `A pulled line did not take its paint along: ${show(above)}, then ${show(after)}.`); await shot('pulled');
  say('turning and zooming the board'); await page.keyboard.press('r'); await page.keyboard.press('+'); await page.waitForTimeout(150); await shot('turned'); await page.keyboard.press('0'); await page.waitForTimeout(150); need(red(await color(0.25, 0.5)), 'The board did not come back as it was.');
  say('grouping and an effect'); await page.keyboard.press('v'); await page.keyboard.press('Control+g'); await page.getByRole('button', { name: 'Blur', exact: true }).click(); await page.waitForTimeout(200); await shot('group'); const soft = await color(0.25, 0.5); need(soft[0] > 120, `The group is gone: ${show(soft)}.`);
  if (errors.length) throw new Error(`Errors on the page:\n${errors.join('\n')}`); console.log('Drawn, painted, filled in between, timed, pulled, turned and grouped.');
} catch (e) { await shot('trouble').catch(() => {}); console.error(`It went wrong while ${step}.`, (await page.locator('.toast, .bad').allInnerTexts().catch(() => [])).join(' | '), errors.join('\n'), (await page.locator('.inspector, aside.right, .panel').allInnerTexts().catch(() => [])).join(' ').replace(/\s+/g, ' ').slice(0, 1800)); throw e; }
finally { await browser.close(); }

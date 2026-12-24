/**
 * Opens the built studio in Chrome as a person would, before it is published: it starts, a picture is brought in,
 * cut out, turned into vectors and drawn, with no error on the page. It uses no provider and costs nothing.
 *
 * Run: npm run build && npm start, then STUDIO_URL=http://localhost:5178 node scripts/smoke.ts
 */
import { mkdirSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { chromium } from 'playwright-core';

const studio = process.env.STUDIO_URL ?? 'http://localhost:5178', browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.stack ?? e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
page.setDefaultTimeout(20_000); mkdirSync('out', { recursive: true });
const c = createCanvas(640, 480), x = c.getContext('2d'); x.fillStyle = '#00d040'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#d03030'; x.strokeStyle = '#181820'; x.lineWidth = 8; x.beginPath(); x.arc(320, 240, 150, 0, 7); x.fill(); x.stroke();
try {
  await page.goto(studio); await page.getByRole('button', { name: /^Empty film/ }).click();
  await page.getByRole('tab', { name: 'Material' }).or(page.getByRole('button', { name: 'Material' })).first().click();
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'Ball.png', mimeType: 'image/png', buffer: c.toBuffer('image/png') });
  await page.getByRole('button', { name: /^Ball/ }).first().click();
  await page.getByRole('button', { name: 'Cut out the backdrop' }).click(); await page.getByText('Ball cut out', { exact: false }).first().waitFor();
  await page.getByRole('button', { name: 'Turn into vectors' }).click(); await page.getByRole('button', { name: 'Save as SVG' }).waitFor({ timeout: 60_000 });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as SVG' }).click()]); console.log('Saved', file.suggestedFilename());
  await page.reload(); await page.getByRole('button', { name: 'Material' }).or(page.getByRole('tab', { name: 'Material' })).first().waitFor();
  // A film kept by an older version of the studio, which knew no camera shake, still opens.
  await page.waitForTimeout(1500);
  const kept = await page.evaluate(() => new Promise<number>((resolve, reject) => {
    const open = indexedDB.open('2d-animation-studio'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx = open.result.transaction('films', 'readwrite'), films = tx.objectStore('films'), all = films.getAll(); all.onsuccess = () => { for (const f of all.result) { for (const s of f.project.scenes) delete s.camera.shake; films.put(f); } }; tx.oncomplete = () => { open.result.close(); resolve(all.result.length); }; tx.onerror = () => reject(tx.error); };
  }));
  if (!kept) throw new Error('No film was kept.');
  await page.goto('about:blank'); await page.goto(studio); await page.getByRole('tab', { name: 'Material' }).waitFor(); console.log('An older film opens.');
} catch (error) { errors.push((error as Error).message); }
await page.screenshot({ path: 'out/smoke.png' }); await browser.close();
if (errors.length) { console.error(`The studio did not work in Chrome:\n${errors.join('\n')}`); process.exit(1); }
console.log('The studio works in Chrome.');

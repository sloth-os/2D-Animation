/**
 * Opens the built studio in Chrome as a person would, before it is published: it starts, a picture is brought in,
 * cut out, turned into vectors and drawn, the film is reviewed, the asset folder works, and material on a WebDAV server survives an outage, with no error on the page. It uses no provider and costs nothing.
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

  // The film is reviewed as it stands: every frame is measured, on this device.
  await page.getByRole('button', { name: 'Review' }).click(); await page.getByRole('button', { name: 'Check it' }).click(); await page.getByText('Checked for', { exact: false }).waitFor({ timeout: 90_000 });
  console.log('Review:', await page.locator('.verdict b').innerText(), '|', (await page.locator('.findings li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | ')); await page.screenshot({ path: 'out/review.png' }); await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
  const served = await page.evaluate(() => fetch('/studio/info').then((r) => r.json()).then((i) => !!i.files?.on, () => false));
  if (served) {
    // The asset folder: material goes there, another program saves a new version, and the film takes it.
    const put = (path: string, data: Buffer, type: string) => page.request.put(`${studio}/dav/${path}`, { data, headers: { 'content-type': type } });
    await page.getByRole('button', { name: /Copy this film’s material there/ }).click(); await page.getByRole('button', { name: 'Ball.png', exact: true }).waitFor(); x.fillStyle = '#3050d0'; x.beginPath(); x.arc(320, 240, 140, 0, 7); x.fill();
    if (!(await put('Assets/Ball.png', c.toBuffer('image/png'), 'image/png')).ok()) throw new Error('The asset folder did not take a file.'); await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.getByText('has a new version', { exact: false }).waitFor(); await page.screenshot({ path: 'out/files.png' }); await page.getByRole('button', { name: 'Update the film' }).click(); await page.getByText('is up to date everywhere', { exact: false }).waitFor(); console.log('The film takes a new version from the asset folder.');
    // A finished video goes to Deliverables, and its review lies beside it.
    await page.getByRole('button', { name: 'Export', exact: true }).first().click(); await page.locator('dialog footer').getByRole('button', { name: 'Export' }).click(); await page.getByRole('button', { name: 'Keep in Deliverables' }).click({ timeout: 90_000 }); await page.getByText('Kept as Deliverables/', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Review this file' }).click(); await page.getByText('Checked for', { exact: false }).waitFor({ timeout: 90_000 }); console.log('Review of the file:', await page.locator('.verdict b').innerText(), '|', (await page.locator('.findings li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | ')); await page.screenshot({ path: 'out/deliverable.png' });
    await page.waitForTimeout(500); const kept = await page.evaluate(() => fetch('/dav/Deliverables/', { method: 'PROPFIND', headers: { depth: '1' } }).then((r) => r.text())); if (!/\.review\.html/.test(kept)) throw new Error('The review was not kept beside the file.');
    const report = await browser.newPage({ viewport: { width: 900, height: 900 } }); await report.goto(new URL(decodeURIComponent(/<D:href>([^<]+\.review\.html)/.exec(kept)![1]), studio).href); await report.getByText('What was found').or(report.getByText('Nothing found')).first().waitFor(); await report.screenshot({ path: 'out/report.png' }); await report.close();
    await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click(); await page.getByRole('button', { name: 'Settings', exact: true }).click(); await page.getByText('/dav/', { exact: false }).first().waitFor(); await page.screenshot({ path: 'out/settings.png' }); await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
    // Material on somebody's own WebDAV server: a second studio plays that server. It goes away in the middle, and comes back.
    const { spawn } = await import('node:child_process'), { mkdtempSync } = await import('node:fs'), far = mkdtempSync('out/far-'), start = async () => { const p = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT: '5179', STUDIO_FILES: far, STUDIO_DAV_PASSWORD: 'secret' }, stdio: 'ignore' }); for (let i = 0; i < 60 && !(await fetch('http://localhost:5179/studio/info').catch(() => null)); i++) await page.waitForTimeout(250); return p; };
    const pill = (text: string | RegExp) => page.locator('header .pill', { hasText: text }).waitFor({ timeout: 60_000 }), names = async () => { const r = await fetch('http://localhost:5179/dav/Assets/Assets/Pictures/', { method: 'PROPFIND', headers: { depth: '1', authorization: `Basic ${btoa('studio:secret')}` } }); return [...(await r.text()).matchAll(/ast_[^<]+\.(png|svg)<\/D:href>/g)].length; };
    let server = await start();
    try {
      await page.getByRole('button', { name: 'Settings', exact: true }).click(); const d = page.locator('dialog[open]'); await d.getByLabel('Save it').selectOption('webdav'); await d.getByLabel('Address of the folder').fill('http://localhost:5179/dav/Assets/'); await d.getByLabel('Name', { exact: true }).fill('studio'); await d.locator('label', { hasText: /^Password/ }).locator('input').fill('wrong'); await d.getByRole('button', { name: 'Use this server' }).click(); await d.getByText('does not accept this name and password').waitFor();
      await d.locator('label', { hasText: /^Password/ }).locator('input').fill('secret'); await d.getByLabel(/Remember it on this device/).check(); await d.getByRole('button', { name: 'Use this server' }).click(); await d.getByText('are on the server').waitFor({ timeout: 60_000 }); await page.screenshot({ path: 'out/store.png' }); await d.getByRole('button', { name: 'Close' }).click(); const before = await names(); if (before < 3) throw new Error(`Only ${before} files are on the server.`);
      const gone = new Promise((done) => server.once('exit', done)); server.kill(); await gone; x.fillStyle = '#f0c020'; x.fillRect(0, 0, 640, 480); await page.locator('input[type=file][multiple]').setInputFiles({ name: 'Sun.png', mimeType: 'image/png', buffer: c.toBuffer('image/png') }); await pill('1 waiting'); await page.screenshot({ path: 'out/away.png' });
      // The page is closed while the server is away, and nothing is forgotten.
      await page.waitForTimeout(1500); await page.reload(); await pill('1 waiting'); server = await start(); await pill('On server'); if (await names() !== before + 1) throw new Error('The picture did not reach the server.'); console.log('Material waits out an outage and reaches the server.');
      // The browser loses its copy, and the film gets it back.
      await page.evaluate(() => new Promise<void>((done, no) => { const open = indexedDB.open('2d-animation-studio'); open.onsuccess = () => { const tx = open.result.transaction('blobs', 'readwrite'); tx.objectStore('blobs').clear(); tx.oncomplete = () => { open.result.close(); done(); }; tx.onerror = () => no(tx.error); }; }));
      await page.reload(); await page.getByRole('tab', { name: 'Material' }).click(); await page.locator('.tile img').first().waitFor({ timeout: 30_000 }); await page.waitForTimeout(1500); if (await page.getByText('Missing', { exact: true }).count()) throw new Error('Material did not come back from the server.'); console.log('Material comes back from the server.');
      await page.getByRole('button', { name: 'Settings', exact: true }).click(); await d.getByLabel('Save it').selectOption('browser'); await d.getByRole('button', { name: 'Use this browser' }).click(); await d.getByText('are on the server').waitFor({ state: 'detached' }); await d.getByRole('button', { name: 'Close' }).click();
    } finally { server.kill(); }
  }
  await page.reload(); await page.getByRole('button', { name: 'Material' }).or(page.getByRole('tab', { name: 'Material' })).first().waitFor();
  // A film kept by an older version of the studio, which knew no camera shake, still opens.
  await page.waitForTimeout(1500);
  const kept = await page.evaluate(() => new Promise<number>((resolve, reject) => {
    const open = indexedDB.open('2d-animation-studio'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx = open.result.transaction('films', 'readwrite'), films = tx.objectStore('films'), all = films.getAll(); all.onsuccess = () => { for (const f of all.result) { for (const s of f.project.scenes) delete s.camera.shake; films.put(f); } }; tx.oncomplete = () => { open.result.close(); resolve(all.result.length); }; tx.onerror = () => reject(tx.error); };
  }));
  if (!kept) throw new Error('No film was kept.');
  await page.goto('about:blank'); await page.goto(studio); await page.getByRole('tab', { name: 'Material' }).waitFor(); console.log('An older film opens.');
} catch (error) { errors.push((error as Error).message, `What was open: ${(await page.locator('dialog[open]').allInnerTexts().catch(() => [])).join(' ').replace(/\s+/g, ' ').slice(0, 900)}`); }
await page.screenshot({ path: 'out/smoke.png' });
if (process.env.SHOW_IN_LOG) for (const f of ['store', 'away', 'smoke']) { const { readFileSync, existsSync } = await import('node:fs'), { loadImage } = await import('@napi-rs/canvas'); if (!existsSync(`out/${f}.png`)) continue; const i = await loadImage(readFileSync(`out/${f}.png`)), k = createCanvas(i.width, i.height); k.getContext('2d').drawImage(i, 0, 0); const b = k.toBuffer('image/jpeg', 45).toString('base64'); for (let n = 0; n < b.length; n += 4000) console.log(`PIC ${f} ${b.slice(n, n + 4000)}`); }
 await browser.close();
if (errors.length) { console.error(`The studio did not work in Chrome:\n${errors.join('\n')}`); process.exit(1); }
console.log('The studio works in Chrome.');

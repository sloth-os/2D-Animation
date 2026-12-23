import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterAll, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';

const dir = mkdtempSync(join(tmpdir(), 'footage-')), ffmpeg = (...a: string[]) => spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
/** The colour in the middle of a picture. */
const middle = async (file: string | Buffer) => { const i = await loadImage(file), c = createCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return [...c.getImageData(i.width >> 1, i.height >> 1, 1, 1).data.slice(0, 3)].map((v) => (v > 128 ? 1 : 0)).join(''); };

it.skipIf(!!ffmpeg('-version').error)('shows video shots, at the right moment, in a film rendered without a browser', async () => {
  // Red for a second, then blue for a second.
  const shot = join(dir, 'shot.mp4'); ffmpeg('-f', 'lavfi', '-i', 'color=red:s=320x180:d=1:r=24', '-f', 'lavfi', '-i', 'color=blue:s=320x180:d=1:r=24', '-filter_complex', '[0][1]concat', '-pix_fmt', 'yuv420p', shot);
  const h = await Headless.open(join(dir, 'film.2dfilm')), save = (h.jobs as any).deps.save, asset = await save(new Blob([readFileSync(shot)], { type: 'video/mp4' }), { name: 'Shot', kind: 'video', provenance: { origin: 'import' } }, h.store.project.id);
  expect(asset).toMatchObject({ width: 320, height: 180 }); expect(asset.seconds).toBeCloseTo(2, 1);
  h.store.update('Place', (d) => { d.scenes[0].duration = 30; });
  const { allTools, runTool } = await import('../src/tools/registry.ts'); const r = await runTool(allTools, 'add_media', { scene: 1, asset: asset.id, fill_picture: true }, h); expect(r.text).not.toMatch(/problem|not/i); expect(r.isError).toBeFalsy();
  const at = async (f: number) => middle(Buffer.from((await h.renderFrame(0, f, 320)).data, 'base64'));
  expect(await at(5)).toBe('100'); expect(await at(28)).toBe('001'); expect(await at(3)).toBe('100');
  // As a command, which must also come to an end by itself.
  await h.flush(); const out = join(dir, 'out.mp4'), command = spawnSync(process.execPath, ['server/main.ts', 'render', join(dir, 'film.2dfilm'), out, '180'], { timeout: 20_000 }); expect(command.status).toBe(0);
  for (const [t, colour] of [['0.4', '100'], ['1.15', '001']]) { const png = join(dir, `${colour}.png`); ffmpeg('-ss', t, '-i', out, '-frames:v', '1', png); expect(await middle(png)).toBe(colour); }
}, 30_000);

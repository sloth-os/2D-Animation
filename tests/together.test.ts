import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

it('draws a longer film side by side, and it comes out like one that was drawn in one go', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'together-')), h = await Headless.open(join(dir, 'a.2dfilm')), t = async (n: string, a: Record<string, unknown>) => { const r = await runTool(allTools, n, a, h); if (r.isError) throw new Error(r.text); };
  await t('update_film', { width: 320, height: 180, fps: 24 }); await t('update_scene', { scene: 1, seconds: 7 }); await t('add_shape', { scene: 1, shape: 'rect', x: 20, y: 90, width: 40, height: 40, fill: '#d02020', name: 'Box' }); await t('animate', { scene: 1, layer: 'Box', keys: [{ at: 0, x: 20 }, { at: 7, x: 300 }] });
  let last = 0; const seen: number[] = []; await h.render(join(dir, 'many.mp4'), 180, (n, total) => { expect(total).toBe(168); last = n; seen.push(n); }); expect(last).toBe(168); expect(seen).toEqual([...seen].sort((a, b) => a - b)); await h.stretch(join(dir, 'one.mp4'), 180, { from: 0, to: 168 }); h.close();
  const dots = (f: string) => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', join(dir, f), '-vf', 'scale=32:18', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1e8 }), a = dots('many.mp4'), b = dots('one.mp4'); expect(a.length).toBe(168 * 32 * 18); expect(b.length).toBe(a.length); let most = 0; for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i])); expect(most).toBeLessThan(14);
  expect(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', join(dir, 'many.mp4')]).toString()).toMatch(/video,7\.0+\s+audio,(6\.9|7\.0)/);
}, 60_000);

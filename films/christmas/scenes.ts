/**
 * Puts The Long Red Scarf together: painted places, flat drawings with our light on them, and the air between.
 *   node films/christmas/cels.ts --out /tmp/xcels                                   first, cut out the drawings
 *   node films/christmas/scenes.ts --list                                           the parts and when they come
 *   node films/christmas/scenes.ts --shot gift --frames 1.5,4 --out DIR             single frames
 *   node films/christmas/scenes.ts --shot gift --out FILE.mp4 [--part 1/2]          one part without sound, or a piece of it
 *   node films/christmas/scenes.ts --sound FILE.wav                                 music, voices and noises for the whole film
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buffer, FPS, H, open, W } from './play.ts';
import { reel } from './reel.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), cels = value('cels') ?? '/tmp/xcels', parts = await reel(), at: Record<string, number> = {};
let total = 0; for (const [id, p] of parts) { at[id] = total; total += Math.round(p.seconds * FPS) / FPS; }
if (args.includes('--list')) { for (const [id, p] of parts) console.log(`${Math.floor(at[id] / 60)}:${(at[id] % 60).toFixed(1).padStart(4, '0')}  ${id} (${p.seconds} s)`); console.log(`${total.toFixed(1)} s`); }
if (value('sound')) { const { sound } = await import('./sound.ts'); writeFileSync(value('sound')!, sound(at, total, parts, args.includes('--no-voices') ? 0 : 1)); }
for (const name of value('shot')?.split(',') ?? []) {
  const p = parts.find(([id]) => id === name)?.[1]; if (!p) throw new Error(`There is no part "${name}".`);
  const draw = await open(p, cels), c = buffer(), x = c.getContext('2d'), out = value('out')!, frame = (t: number) => { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; draw(x, t); };
  if (value('frames')) { for (const s of value('frames')!.split(',')) { const t = s.endsWith('%') ? (parseFloat(s) / 100) * p.seconds : Number(s); frame(t); writeFileSync(join(out, `${name}-${s.replace('%', 'p')}.jpg`), c.toBuffer('image/jpeg', 90)); } continue; }
  const [part, of] = (value('part') ?? '1/1').split('/').map(Number), all = Math.round(p.seconds * FPS), from = Math.round((all * (part - 1)) / of), to = Math.round((all * part) / of);
  const v = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = from; i < to; i++) { frame(i / FPS); if (!v.stdin.write(Buffer.from(x.getImageData(0, 0, W, H).data.buffer))) await new Promise((ok) => v.stdin.once('drain', ok)); } v.stdin.end(); await new Promise((ok) => v.on('close', ok));
}

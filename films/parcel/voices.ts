/** Has every line spoken once. What is there already is not asked for again. */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { LINES } from './lines.ts';

export const VOICES: Record<string, Record<string, unknown>> = { p: { voice: 'playful_girl' }, j: { voice: 'juno', speed: 1.06 }, m: { voice: 'moss', speed: 0.9 } };
export async function voices(args: string[]) {
  const value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), url = process.env.MM_GATEWAY_URL;
  const d = await Director.open('/tmp/parcel-voices.2dfilm', join(dirname(fileURLToPath(import.meta.url)), 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: args.includes('--make'), budget: Number(value('budget') ?? 0.5), pictures: 'any' });
  const scene = d.h.store.project.scenes[0].id; await d.do('update_scene', { scene, seconds: 120 }); let at = 0;
  for (const key of Object.keys(LINES)) {
    const r = await d.do('add_dialogue', { scene, text: LINES[key], at }); await d.voice(key, r.sound, VOICES[key[0]], LINES[key]);
    const p = d.h.store.project, c = p.audio.find((q) => q.id === r.sound)!; at += c.duration / p.fps + 0.3;
  }
  console.log(`Spent $${d.spent.toFixed(3)}.`, d.missing.length ? `Missing: ${d.missing.join(', ')}` : 'All there.', `${at.toFixed(1)} s.`); d.h.close(); process.exit(d.failed.length ? 1 : 0);
}

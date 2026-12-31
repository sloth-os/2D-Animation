import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEffects } from '../src/engine/physics/after.ts';
import { Headless } from './headless.ts';

/** Every physics layer of a film as a script for After Effects. */
export async function afterCommand(args: string[]): Promise<void> {
  const [file, dir] = args; if (!file || !dir || args.length > 2) throw new Error('Usage: after-effects FILE.2dfilm DIR'); if (!existsSync(file)) throw new Error(`There is no file ${file}.`);
  const h = await Headless.open(file), p = h.store.project, safe = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'physics'; let n = 0; mkdirSync(dir, { recursive: true });
  for (const [i, s] of p.scenes.entries()) for (const l of s.layers) if (l.content.type === 'physics' && l.visible) { const r = afterEffects(p, s, l, h.media), name = `${String(i + 1).padStart(2, '0')}_${safe(s.name)}_${safe(l.name)}.jsx`; writeFileSync(join(dir, name), r.script); n++; console.log(`${name}: ${r.layers} layers, ${r.keys} keys${r.left.length ? `. Not in it: ${r.left.join(', ')}` : ''}`); }
  if (!n) console.log('There is no physics in this film.');
}

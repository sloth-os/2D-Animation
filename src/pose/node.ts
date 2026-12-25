import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PoseModel } from './model.ts';

let model: Promise<PoseModel> | null = null;
/** The pose model in Node, from the files that ship with the studio. */
export function poseInNode(): Promise<PoseModel> {
  const here = dirname(fileURLToPath(import.meta.url)), at = (n: string) => ['../../public/models', '../../dist/models'].map((d) => join(here, d, n)).find(existsSync) ?? join(here, '../../public/models', n);
  return model ??= PoseModel.load({ json: async () => JSON.parse(await readFile(at('movenet-thunder.json'), 'utf8')), weights: async () => { const b = await readFile(at('movenet-thunder.bin')); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; }, wasm: `${dirname(createRequire(import.meta.url).resolve('@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm'))}/` });
}

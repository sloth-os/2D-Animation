import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DepthModel } from './depth.ts';
import { FaceModel } from './face-net.ts';
import { PoseModel, type PoseFiles } from './model.ts';

let model: Promise<PoseModel> | null = null, deep: Promise<DepthModel> | null = null, face: Promise<FaceModel> | null = null;
/** A model from the files that ship with the studio. */
function files(name: string): PoseFiles {
  const here = dirname(fileURLToPath(import.meta.url)), at = (n: string) => ['../../public/models', '../../dist/models'].map((d) => join(here, d, n)).find(existsSync) ?? join(here, '../../public/models', n);
  return { json: async () => JSON.parse(await readFile(at(`${name}.json`), 'utf8')), weights: async () => { const b = await readFile(at(`${name}.bin`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; }, wasm: `${dirname(createRequire(import.meta.url).resolve('@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm'))}/` };
}
/** The pose model in Node. */
export const poseInNode = (): Promise<PoseModel> => (model ??= PoseModel.load(files('movenet-thunder')));
/** The one that sees in depth. */
export const depthInNode = (): Promise<DepthModel> => (deep ??= DepthModel.load(files('blazepose-full')));
/** The one that reads a face. */
export const faceInNode = (): Promise<FaceModel> => (face ??= FaceModel.load(files('face')));

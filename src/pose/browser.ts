import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url';
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url';
import plain from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url';
import type { Pixels } from '../engine/cutout.ts';
import { DepthModel } from './depth.ts';
import { FaceModel } from './face-net.ts';
import { PoseModel, type PoseFiles } from './model.ts';

let model: Promise<PoseModel> | null = null, deep: Promise<DepthModel> | null = null, face: Promise<FaceModel> | null = null;
/** A model is fetched from the studio's own address the first time, and kept on this device by the service worker. */
function files(name: string): PoseFiles {
  const get = async (n: string) => { const r = await fetch(`./models/${n}`).catch(() => null); if (!r?.ok) throw new Error('The pose model could not be loaded. It is needed once with a connection to the studio; after that it works offline.'); return r; };
  return { json: async () => (await get(`${name}.json`)).json(), weights: async () => (await get(`${name}.bin`)).arrayBuffer(), wasm: { 'tfjs-backend-wasm.wasm': plain, 'tfjs-backend-wasm-simd.wasm': simd, 'tfjs-backend-wasm-threaded-simd.wasm': threaded } };
}
/** The pose model in a browser. */
export const poseInBrowser = (): Promise<PoseModel> => (model ??= PoseModel.load(files('movenet-thunder'), true).catch((e) => { model = null; throw e; }));
/** The one that sees in depth. */
export const depthInBrowser = (): Promise<DepthModel> => (deep ??= DepthModel.load(files('blazepose-full'), true).catch((e) => { deep = null; throw e; }));
/** The one that reads a face. */
export const faceInBrowser = (): Promise<FaceModel> => (face ??= FaceModel.load(files('face'), true).catch((e) => { face = null; throw e; }));
/** The pictures of a video, `fps` a second, no larger than the model needs. */
export async function* videoPictures(blob: Blob, from: number, to: number | undefined, fps: number): AsyncGenerator<Pixels> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) });
  try {
    const v = await input.getPrimaryVideoTrack().catch(() => null); if (!v) throw new Error('There is no picture in this video, or this browser cannot read it.'); if (!(await v.canDecode())) throw new Error(`This browser cannot play this video (${v.codec ?? 'unknown'}). Use Chrome or Edge.`);
    const first = await v.getFirstTimestamp(), end = Math.min(to ?? Infinity, (await v.computeDuration()) - first), k = Math.min(1, 640 / Math.max(v.displayWidth, v.displayHeight)), width = Math.round(v.displayWidth * k), height = Math.round(v.displayHeight * k);
    const c = document.createElement('canvas'); c.width = width; c.height = height; const x = c.getContext('2d', { willReadFrequently: true })!, times = Array.from({ length: Math.max(1, Math.floor((end - from) * fps)) }, (_, i) => first + from + i / fps);
    for await (const s of new mb.VideoSampleSink(v).samplesAtTimestamps(times)) { if (s) { s.draw(x, 0, 0, width, height); s.close(); } yield { data: x.getImageData(0, 0, width, height).data, width, height }; }
  } finally { input.dispose(); }
}

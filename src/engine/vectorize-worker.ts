import { vectorize, type VectorOptions } from './vectorize.ts';

/** Vectors are worked out beside the page, so that the studio stays quick meanwhile. */
self.onmessage = (e: MessageEvent<{ data: Uint8ClampedArray; width: number; height: number; options: VectorOptions }>) => {
  try { postMessage({ made: vectorize(e.data, e.data.options) }); } catch (error) { postMessage({ error: error instanceof Error ? error.message : String(error) }); }
};

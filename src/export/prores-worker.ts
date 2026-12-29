import { encodeProres, type Flavour } from './prores.ts';

self.onmessage = (e: MessageEvent<{ data: Uint8ClampedArray; width: number; height: number; flavour: Flavour; clear: boolean }>) => {
  try { const out = encodeProres(e.data, e.data.flavour, e.data.clear); (self as unknown as Worker).postMessage({ out }, [out.buffer]); }
  catch (error) { (self as unknown as Worker).postMessage({ why: error instanceof Error ? error.message : 'The picture could not be encoded.' }); }
};

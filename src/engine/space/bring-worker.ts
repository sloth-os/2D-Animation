import { bringFigure } from './bring.ts';
import { lookHere } from './dots.ts';

/** Reads a character beside the page, because its pictures take a few seconds to lay flat. */
self.onmessage = async (e: MessageEvent<{ bytes: Uint8Array; name: string }>) => { try { const made = await bringFigure(e.data.bytes, e.data.name, lookHere); postMessage({ made }); } catch (error) { postMessage({ error: error instanceof Error ? error.message : String(error) }); } };

import { matchPair, type Pair } from './bend.ts';

/** Two drawings are matched beside the page, so that the studio stays quick meanwhile. */
self.onmessage = (e: MessageEvent<Pair>) => { try { postMessage({ made: matchPair(e.data) }); } catch (error) { postMessage({ error: error instanceof Error ? error.message : String(error) }); } };

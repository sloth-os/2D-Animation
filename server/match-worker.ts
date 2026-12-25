import { parentPort, workerData } from 'node:worker_threads';
import { matchPair, type Pair } from '../src/engine/between/bend.ts';

/** Two drawings are matched beside the server, so that it can still answer meanwhile. */
parentPort!.postMessage(matchPair(workerData as Pair));

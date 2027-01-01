/** The voices: node films/parcel/trial.ts --make --budget 0.5     (MM_GATEWAY_URL, MM_GATEWAY_KEY) */
import { voices } from './voices.ts';

await voices(process.argv.slice(2));

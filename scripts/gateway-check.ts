/**
 * Tries the studio's own gateway client and tools against a running mm-gateway, by making a picture and voicing a line.
 * This starts real generations: with a real provider behind the gateway it costs money.
 * Run: MM_GATEWAY_URL=http://127.0.0.1:8000 MM_GATEWAY_KEY=... node scripts/gateway-check.ts --yes
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig } from '../server/config.ts';
import { Headless } from '../server/headless.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

if (!process.argv.includes('--yes')) { console.log('This makes a picture and a voice line through your mm-gateway, which can cost money. Add --yes to go ahead.'); process.exit(1); }
const config = readConfig(), dir = mkdtempSync(join(tmpdir(), 'gateway-check-'));
const studio = await Headless.open(join(dir, 'check.2dfilm'), { url: config.gatewayUrl, key: config.gatewayKey });
let failed = false;
const run = async (name: string, args: unknown = {}) => { const r = await runTool(allTools, name, args, studio); console.log(`${r.isError ? 'FAILED' : 'ok'}  ${name}: ${r.text.slice(0, 260)}`); if (r.isError) failed = true; try { return JSON.parse(r.text); } catch { return {}; } };
await run('list_models'); await run('list_voices');
await run('update_film', { name: 'Gateway check', style: 'Soft gouache' });
await run('add_character', { name: 'Miso', species: 'cat' });
await run('estimate_cost', { kind: 'image', prompt: 'A harbour at dusk' });
await run('generate_image', { prompt: 'A harbour at dusk', scene: 1, wait_seconds: 300 });
await run('place_character', { scene: 1, character: 'Miso' });
const line = await run('add_dialogue', { scene: 1, character: 'Miso', text: 'The tide is late tonight.', at: 0.5 });
await run('generate_speech', { line: line.sound, wait_seconds: 300 });
await run('check_film');
for (const a of studio.store.project.assets) console.log(`material: ${a.name} (${a.kind}, ${a.mime}, ${a.width ? `${a.width}×${a.height}` : `${a.seconds?.toFixed(2)}s`}), ${JSON.stringify(a.provenance)}`);
await studio.flush(); console.log(`Film: ${join(dir, 'check.2dfilm')}`);
process.exit(failed ? 1 : 0);

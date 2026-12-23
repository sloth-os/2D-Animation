import { createCanvas } from '@napi-rs/canvas';
import type { Project } from '../src/engine/types.ts';
import { Store } from '../src/state/store.ts';
import type { GatewayHost } from '../src/tools/gateway-tools.ts';
import { allTools, runTool } from '../src/tools/registry.ts';
import { JobQueue } from '../src/gateway/jobs.ts';
import { GatewayClient } from '../src/gateway/client.ts';
import { newAsset } from '../src/engine/defaults.ts';
import { placeResult } from '../src/gateway/place.ts';

export const context = (w = 320, h = 180) => createCanvas(w, h).getContext('2d') as unknown as CanvasRenderingContext2D;
export const nothing = { picture: () => null, video: () => null, sound: () => null } as never;
/** A studio without a screen, for the tools to work on. */
export function host(project?: Project, client: GatewayClient | null = null) {
  const store = new Store(project);
  const jobs = new JobQueue({
    client: () => client, film: () => store.project, finished: (j, a) => placeResult(store, j, a, () => null),
    save: async (blob, meta) => { const a = newAsset({ ...meta, mime: blob.type, size: blob.size, ...(meta.kind === 'audio' ? { seconds: 2 } : { width: 64, height: 36 }) }); store.update('Add', (d) => { d.assets.push(a); }); return a; },
  });
  const h = { store, jobs, gateway: () => client, assetUri: async () => 'data:image/png;base64,AA==', renderFrame: async () => ({ data: 'AA==', mimeType: 'image/jpeg' }) } as unknown as GatewayHost;
  const run = async (name: string, args: unknown = {}) => runTool(allTools, name, args, h);
  const ok = async (name: string, args: unknown = {}) => { const r = await run(name, args); if (r.isError) throw new Error(`${name}: ${r.text}`); try { return JSON.parse(r.text); } catch { return r.text; } };
  return { store, jobs, h, run, ok };
}

import { uid } from '../engine/defaults.ts';
import type { Asset, Project } from '../engine/types.ts';
import { GatewayClient, GatewayError, type GatewayTask, type GenerationRequest, type Modality } from './client.ts';
import type { TimedWord } from '../engine/lipsync.ts';

/** One generation, kept in the browser so that closing the tab or losing the network does not lose it. */
export interface Job {
  id: string;
  filmId: string;
  kind: Modality;
  title: string;
  prompt: string;
  request: GenerationRequest;
  /** held: made while the gateway was out of reach. It starts only when someone says so. */
  state: 'held' | 'starting' | 'running' | 'saving' | 'done' | 'failed' | 'stopped';
  /** Rises when a finished-but-failed task is tried again: the gateway answers a repeated key with the old task. */
  attempt?: number;
  taskId?: string;
  model?: string;
  costUsd?: number;
  error?: string;
  assetIds: string[];
  words?: TimedWord[];
  createdAt: number;
  /** What to do with the result, for work that outlives a tab. */
  place?: { type: 'speech'; clipId: string; /** For the film in this language. */ tongue?: string } | { type: 'scene'; sceneId: string; fill: boolean } | { type: 'music'; sceneId: string | null };
}
export type SaveAsset = (blob: Blob, meta: { name: string; kind: Asset['kind']; provenance: Asset['provenance'] }, filmId: string) => Promise<Asset>;

export interface JobDeps {
  client: () => GatewayClient | null;
  save: SaveAsset;
  finished: (job: Job, assets: Asset[]) => void | Promise<void>;
  film: () => Project;
  /** Where jobs are kept between visits. Without it they last as long as the process. */
  keep?: { all(): Promise<Job[]>; put(job: Job): Promise<unknown>; delete(id: string): Promise<unknown> };
}
export class JobQueue {
  jobs: Job[] = [];
  private listeners = new Set<() => void>();
  private running = new Map<string, AbortController>();
  private deps: JobDeps;
  constructor(deps: JobDeps) { this.deps = deps; }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private change(id: string, patch: Partial<Job>): Job {
    this.jobs = this.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j));
    const job = this.jobs.find((j) => j.id === id)!;
    void this.deps.keep?.put(job).catch(() => {});
    for (const fn of [...this.listeners]) fn();
    return job;
  }
  /** After a reload: carry on with tasks the gateway already has. Never start a new one by itself. */
  async restore() {
    this.jobs = ((await this.deps.keep?.all()) ?? []).sort((a, b) => b.createdAt - a.createdAt).slice(0, 200);
    for (const j of this.jobs) {
      if ((j.state === 'running' || j.state === 'saving') && j.taskId) void this.follow(j.id);
      else if (j.state === 'starting') this.change(j.id, { state: 'held', error: 'The page closed before the gateway answered. Starting it again is safe: the gateway will not make it twice.' });
    }
    for (const fn of [...this.listeners]) fn();
  }
  add(input: Pick<Job, 'kind' | 'title' | 'prompt' | 'request' | 'place'>, hold = false): Job {
    const job: Job = { id: uid('job'), filmId: this.deps.film().id, state: hold ? 'held' : 'starting', assetIds: [], createdAt: Date.now(), ...input };
    this.jobs = [job, ...this.jobs];
    this.change(job.id, {});
    if (!hold) void this.start(job.id);
    return job;
  }
  get(id: string) { return this.jobs.find((j) => j.id === id); }

  async start(id: string) {
    const job = this.get(id), client = this.deps.client();
    if (!job || this.running.has(id)) return;
    if (!client) { this.change(id, { state: 'held', error: 'mm-gateway is not connected.' }); return; }
    const stop = new AbortController(); this.running.set(id, stop);
    const attempt = (job.attempt ?? 0) + (job.state === 'failed' || job.state === 'stopped' ? 1 : 0);
    this.change(id, { state: 'starting', error: undefined, attempt });
    try {
      const task = await client.create(job.kind, job.request, attempt ? `${job.id}-${attempt}` : job.id, stop.signal);
      this.change(id, { state: 'running', taskId: task.id, model: task.model });
    } catch (error) {
      this.running.delete(id);
      if (stop.signal.aborted) return;
      const offline = error instanceof GatewayError && error.offline;
      this.change(id, { state: offline ? 'held' : 'failed', error: message(error) });
      return;
    }
    this.running.delete(id);
    await this.follow(id);
  }
  private async follow(id: string) {
    const job = this.get(id), client = this.deps.client();
    if (!job?.taskId || !client || this.running.has(id)) return;
    const stop = new AbortController(); this.running.set(id, stop);
    try {
      const task = await client.wait(job.kind, job.taskId, { signal: stop.signal });
      if (task.status !== 'succeeded') throw new Error(task.error?.message ?? `The task ended as ${task.status}.`);
      this.change(id, { state: 'saving', model: task.model, costUsd: task.usage?.cost ?? undefined });
      const assets = await this.collect(job, task, client, stop.signal);
      const done = this.change(id, { state: 'done', assetIds: assets.map((a) => a.id), words: task.outputs?.[0]?.words ?? undefined });
      await this.deps.finished(done, assets);
    } catch (error) {
      if (!stop.signal.aborted) this.change(id, { state: 'failed', error: message(error) });
    } finally { this.running.delete(id); }
  }
  private async collect(job: Job, task: GatewayTask, client: GatewayClient, signal: AbortSignal) {
    const made = task.outputs ?? [];
    if (!made.length) throw new Error('The gateway finished but returned nothing.');
    const kind: Asset['kind'] = job.kind === 'image' ? 'image' : job.kind === 'video' ? 'video' : 'audio', out: Asset[] = [];
    for (const [i, output] of made.entries()) {
      const blob = await client.download(output, signal);
      out.push(await this.deps.save(blob, { name: made.length > 1 ? `${job.title} ${i + 1}` : job.title, kind, provenance: { origin: 'gateway', taskId: task.id, model: task.model, prompt: job.prompt, costUsd: task.usage?.cost == null ? undefined : task.usage.cost / made.length } }, job.filmId));
    }
    return out;
  }
  /** Stop following. The gateway has no cancel, so a started task may still finish and be charged there. */
  stop(id: string) { this.running.get(id)?.abort(); this.running.delete(id); this.change(id, { state: 'stopped' }); }
  async remove(id: string) { if (this.running.has(id)) this.stop(id); this.jobs = this.jobs.filter((j) => j.id !== id); await this.deps.keep?.delete(id); for (const fn of [...this.listeners]) fn(); }

  /** Resolve when the job ends, or after `ms` with the job as it stands. */
  settled(id: string, ms = Infinity, signal?: AbortSignal): Promise<Job> {
    return new Promise((resolve, reject) => {
      const over = (j?: Job) => j && ['done', 'failed', 'stopped', 'held'].includes(j.state);
      const finish = (fn: () => void) => { clearTimeout(timer); un(); signal?.removeEventListener('abort', abort); fn(); };
      const look = () => { const j = this.get(id); if (!j) finish(() => reject(new Error('The job was removed.'))); else if (over(j)) finish(() => resolve(j)); };
      const abort = () => finish(() => reject(signal!.reason));
      const un = this.subscribe(look), timer = Number.isFinite(ms) ? setTimeout(() => finish(() => resolve(this.get(id)!)), ms) : undefined;
      signal?.addEventListener('abort', abort, { once: true });
      look();
    });
  }
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

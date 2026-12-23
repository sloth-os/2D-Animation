import type { TimedWord } from '../engine/lipsync.ts';

/** A client for sloth-os/mm-gateway's public REST contract: create a task, poll it, collect what it made. */
export type Modality = 'image' | 'video' | 'music' | 'audio';
export const MODALITIES: Modality[] = ['image', 'video', 'music', 'audio'];
const PATH: Record<Modality, string> = { image: '/v1/images', video: '/v1/videos', music: '/v1/music', audio: '/v1/audio' };

export type InputPart =
  | { type: 'text'; text: string }
  | { type: 'lyrics'; text: string }
  | { type: 'image'; uri: string; role?: 'first_frame' | 'last_frame' | 'reference_image' }
  | { type: 'audio'; uri: string; role?: 'reference_audio' | 'continuation_audio' }
  | { type: 'video'; uri: string; role?: 'reference_video' };
export interface GenerationRequest {
  model?: string;
  input: InputPart[];
  parameters?: Record<string, unknown>;
  routing?: { optimize?: 'balanced' | 'cost' | 'latency'; max_cost_usd?: number; profile?: string };
  metadata?: Record<string, unknown>;
}
export interface GatewayOutput { uri: string; mime_type?: string | null; duration_seconds?: number | null; words?: TimedWord[] | null; revised_prompt?: string | null }
export type TaskStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired';
export interface GatewayTask {
  id: string; model: string; status: TaskStatus; outputs: GatewayOutput[];
  error?: { code: string; message: string } | null;
  usage?: { cost?: number | null; cost_source?: string | null } | null;
}
export interface GatewayModel { id: string; modality: string; limits?: Record<string, unknown> }
export interface GatewayVoice { id: string; name: string; kind: string; status: string }
export interface Estimate { model?: string | null; estimated_cost?: number | null; candidates?: { model: string; admissible: boolean; reason?: string | null }[] }

export class GatewayError extends Error {
  override name = 'GatewayError';
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code: string) { super(message); this.status = status; this.code = code; }
  /** Nobody answered, as opposed to a gateway that said no. */
  get offline() { return this.status === 0; }
}
export const isDone = (s: TaskStatus) => s === 'succeeded' || s === 'failed' || s === 'cancelled' || s === 'expired';

export interface GatewayConfig {
  /** The gateway's address, or this app's own relay to it. */
  baseUrl: string;
  /** A generation key. Empty when the relay adds it, or the gateway is open. */
  key?: string;
  /** Relay for generated files that live on another site and refuse a browser. */
  mediaRelay?: string;
  fetch?: typeof fetch;
}

export class GatewayClient {
  readonly config: GatewayConfig;
  constructor(config: GatewayConfig) { this.config = config; }
  private get fetch() { return this.config.fetch ?? globalThis.fetch.bind(globalThis); }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.config.key) headers.set('authorization', `Bearer ${this.config.key}`);
    let response: Response;
    try { response = await this.fetch(this.config.baseUrl.replace(/\/+$/, '') + path, { ...init, headers }); }
    catch (error) {
      if (init.signal?.aborted) throw error;
      throw new GatewayError('mm-gateway did not answer. Check that it is running and that its address is right.', 0, 'unreachable');
    }
    if (response.ok || response.status === 304) return response;
    throw await problem(response);
  }

  async health(signal?: AbortSignal): Promise<void> {
    const response = await this.call('/health', { signal });
    // A static host answers any path with a page; only the gateway answers with its own words.
    const body = await response.json().catch(() => null);
    if (body?.status !== 'ok') throw new GatewayError('This address answers, but it is not mm-gateway.', response.status, 'not_a_gateway');
  }
  async models(): Promise<GatewayModel[]> { return (await (await this.call('/v1/models/limits')).json()).data ?? []; }
  async voices(): Promise<GatewayVoice[]> { return (await (await this.call('/v1/voices')).json()).data ?? []; }
  async usage(): Promise<unknown> { return (await this.call('/v1/usage')).json(); }
  async estimate(kind: Modality, body: GenerationRequest): Promise<Estimate> {
    return (await this.call(`${PATH[kind]}/estimate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  }
  /** Start a task. The same key and body never start a second one, so a retry after a dropped reply is safe. */
  async create(kind: Modality, body: GenerationRequest, idempotencyKey: string, signal?: AbortSignal): Promise<GatewayTask> {
    return (await this.call(PATH[kind], { method: 'POST', signal, headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey }, body: JSON.stringify(body) })).json();
  }
  /** Read a task until it is finished. A dropped connection is retried: the gateway keeps working meanwhile. */
  async wait(kind: Modality, id: string, options: { signal?: AbortSignal; onUpdate?: (task: GatewayTask) => void; timeoutMs?: number; pollMs?: number } = {}): Promise<GatewayTask> {
    const until = Date.now() + (options.timeoutMs ?? 30 * 60_000);
    let etag = '', misses = 0, status = '';
    for (;;) {
      let pause = options.pollMs ?? 2000;
      try {
        const response = await this.call(`${PATH[kind]}/${encodeURIComponent(id)}`, { signal: options.signal, headers: etag ? { 'if-none-match': etag } : {} });
        misses = 0;
        const after = Number(response.headers.get('retry-after'));
        if (after > 0 && options.pollMs === undefined) pause = Math.min(after * 1000, 15_000);
        if (response.status !== 304) {
          etag = response.headers.get('etag') ?? '';
          const task: GatewayTask = await response.json();
          if (task.status !== status) { status = task.status; options.onUpdate?.(task); }
          if (isDone(task.status)) return task;
        }
      } catch (error) {
        if (options.signal?.aborted || !(error instanceof GatewayError)) throw error;
        if (!error.offline && error.status < 500 && error.status !== 429) throw error;
        if (++misses > 30) throw error;
        pause = Math.min(1000 * misses + pause, 15_000);
      }
      if (Date.now() + pause > until) throw new GatewayError('The task is taking too long. It may still finish on the gateway.', 0, 'timeout');
      await sleep(pause, options.signal);
    }
  }
  /** Fetch what a task made: inline data, or a file on a provider's site. */
  async download(output: GatewayOutput, signal?: AbortSignal): Promise<Blob> {
    if (output.uri.startsWith('data:')) return dataUriToBlob(output.uri);
    const get = async (url: string) => {
      const r = await this.fetch(url, { signal });
      if (!r.ok) throw new GatewayError(`The generated file could not be fetched (${r.status}).`, r.status, 'media');
      const blob = await r.blob();
      return output.mime_type && !/^(image|audio|video)\//.test(blob.type) ? new Blob([blob], { type: output.mime_type }) : blob;
    };
    if (this.config.mediaRelay) return get(`${this.config.mediaRelay}?url=${encodeURIComponent(output.uri)}`);
    try { return await get(output.uri); }
    catch (error) {
      if (signal?.aborted || error instanceof GatewayError) throw error;
      throw new GatewayError('The provider’s site does not let a web page fetch the generated file. Run the studio with its companion server, which fetches it for you.', 0, 'media_blocked');
    }
  }
}

export async function problem(response: Response): Promise<GatewayError> {
  const body = await response.json().catch(() => null);
  const detail = typeof body?.detail === 'string' ? body.detail : `mm-gateway answered ${response.status}`;
  const fields = Array.isArray(body?.errors) ? ' ' + body.errors.slice(0, 3).map((e: any) => `${(e.loc ?? []).filter((x: unknown) => x !== 'body').join('.')}: ${e.msg}`).join('; ') : '';
  return new GatewayError(detail + fields, response.status, String(body?.code ?? 'http_error'));
}
export function dataUriToBlob(uri: string): Blob {
  const comma = uri.indexOf(','), head = uri.slice(5, comma), text = atob(uri.slice(comma + 1).replace(/\s/g, '')), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return new Blob([bytes], { type: head.split(';')[0] || 'application/octet-stream' });
}
export async function blobToDataUri(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(text)}`;
}
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const stop = () => { clearTimeout(timer); reject(signal!.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

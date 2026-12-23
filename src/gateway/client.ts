import { AudioApi, Configuration, ImagesApi, MetaApi, MusicApi, UsageApi, VideosApi, type EstimateResponse, type ImageTaskResponse, type ModelLimitsEntry, type RoutingDirective, type TaskError, type Usage, type VoiceResponse } from '@sloth-os/mm-gateway-ts';
import axios, { isAxiosError, type AxiosInstance, type AxiosResponse, type RawAxiosRequestConfig } from 'axios';
import type { TimedWord } from '../engine/lipsync.ts';

/** mm-gateway through its own TypeScript SDK: create a task, poll it, collect what it made. */
export type Modality = 'image' | 'video' | 'music' | 'audio';
export const MODALITIES: Modality[] = ['image', 'video', 'music', 'audio'];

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
  routing?: RoutingDirective;
  metadata?: Record<string, unknown>;
}
export interface GatewayOutput { uri: string; mime_type?: string | null; duration_seconds?: number | null; words?: TimedWord[] | null; revised_prompt?: string | null }
export type TaskStatus = ImageTaskResponse['status'];
/** What the SDK's four kinds of task have in common. */
export interface GatewayTask { id: string; model: string; status: TaskStatus; outputs?: GatewayOutput[]; error?: TaskError | null; usage?: Usage | null }
export type GatewayModel = ModelLimitsEntry;
export type GatewayVoice = VoiceResponse;
export type Estimate = EstimateResponse;

export class GatewayError extends Error {
  override name = 'GatewayError';
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code: string) { super(message); this.status = status; this.code = code; }
  /** Nobody answered, as opposed to a gateway that said no. */
  get offline() { return this.status === 0; }
}
/** A picture under the kind its first bytes show: some providers call a JPEG a PNG, and others then refuse it as a reference. */
async function trueType(blob: Blob): Promise<Blob> {
  if (!blob.type.startsWith('image/')) return blob;
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer()), at = (i: number, text: string) => [...text].every((c, k) => b[i + k] === c.charCodeAt(0));
  const type = b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : at(1, 'PNG') ? 'image/png' : at(0, 'RIFF') && at(8, 'WEBP') ? 'image/webp' : blob.type;
  return type === blob.type ? blob : new Blob([blob], { type });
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

type Answer<T> = Promise<AxiosResponse<T>>;
/** The three calls that every kind of material has in the SDK. */
interface Resource {
  create(body: GenerationRequest, key: string, options: RawAxiosRequestConfig): Answer<GatewayTask>;
  get(id: string, etag: string | undefined, options: RawAxiosRequestConfig): Answer<GatewayTask>;
  estimate(body: GenerationRequest): Answer<Estimate>;
}

export class GatewayClient {
  readonly config: GatewayConfig;
  private readonly resources: Record<Modality, Resource>;
  private readonly meta: MetaApi;
  private readonly audio: AudioApi;
  private readonly usageApi: UsageApi;
  constructor(config: GatewayConfig) {
    this.config = config;
    const own = config.fetch, http: AxiosInstance = axios.create({
      // One way to the network in the browser and in Node, and one that a test can replace.
      adapter: 'fetch', ...(own && { env: { fetch: own } }),
      // "Not changed" is an answer to a poll, not a failure.
      validateStatus: (s) => (s >= 200 && s < 300) || s === 304,
    });
    const settings = new Configuration({ basePath: config.baseUrl.replace(/\/+$/, ''), accessToken: config.key || undefined });
    const images = new ImagesApi(settings, undefined, http), videos = new VideosApi(settings, undefined, http), music = new MusicApi(settings, undefined, http);
    this.audio = new AudioApi(settings, undefined, http); this.meta = new MetaApi(settings, undefined, http); this.usageApi = new UsageApi(settings, undefined, http);
    // The tools build one request shape; each kind's own type is checked by the gateway, which names the wrong field.
    this.resources = {
      image: { create: (b, k, o) => images.createImage(b as never, k, o), get: (i, e, o) => images.getImage(i, e, o), estimate: (b) => images.estimateImage(b as never) },
      video: { create: (b, k, o) => videos.createVideo(b as never, k, o), get: (i, e, o) => videos.getVideo(i, e, o), estimate: (b) => videos.estimateVideo(b as never) },
      music: { create: (b, k, o) => music.createMusic(b as never, k, o), get: (i, e, o) => music.getMusic(i, e, o), estimate: (b) => music.estimateMusic(b as never) },
      audio: { create: (b, k, o) => this.audio.createAudio(b as never, k, o), get: (i, e, o) => this.audio.getAudio(i, e, o), estimate: (b) => this.audio.estimateAudio(b as never) },
    };
  }

  /** Turn the SDK's failures into ones that say what happened. */
  private async call<T>(answer: Answer<T>, signal?: AbortSignal): Promise<AxiosResponse<T>> {
    try { return await answer; }
    catch (error) {
      if (signal?.aborted || !isAxiosError(error)) throw error;
      if (error.response) throw problem(error.response.status, error.response.data);
      throw new GatewayError('mm-gateway did not answer. Check that it is running and that its address is right.', 0, 'unreachable');
    }
  }

  async health(signal?: AbortSignal): Promise<void> {
    const { data, status } = await this.call(this.meta.getHealth({ signal }), signal);
    // A static host answers any path with a page; only the gateway answers with its own words.
    if (data?.status !== 'ok') throw new GatewayError('This address answers, but it is not mm-gateway.', status, 'not_a_gateway');
  }
  async models(): Promise<GatewayModel[]> { return (await this.call(this.meta.listModelLimits())).data.data ?? []; }
  async voices(): Promise<GatewayVoice[]> { return (await this.call(this.audio.listVoices())).data.data ?? []; }
  async usage(): Promise<unknown> { return (await this.call(this.usageApi.getUsage())).data; }
  async estimate(kind: Modality, body: GenerationRequest): Promise<Estimate> { return (await this.call(this.resources[kind].estimate(body))).data; }
  /** Start a task. The same key and body never start a second one, so a retry after a dropped reply is safe. */
  async create(kind: Modality, body: GenerationRequest, idempotencyKey: string, signal?: AbortSignal): Promise<GatewayTask> {
    return (await this.call(this.resources[kind].create(body, idempotencyKey, { signal }), signal)).data;
  }
  /** Read a task until it is finished. A dropped connection is retried: the gateway keeps working meanwhile. */
  async wait(kind: Modality, id: string, options: { signal?: AbortSignal; onUpdate?: (task: GatewayTask) => void; timeoutMs?: number; pollMs?: number } = {}): Promise<GatewayTask> {
    const until = Date.now() + (options.timeoutMs ?? 30 * 60_000);
    let etag = '', misses = 0, status = '';
    for (;;) {
      let pause = options.pollMs ?? 2000;
      try {
        const response = await this.call(this.resources[kind].get(id, etag || undefined, { signal: options.signal }), options.signal);
        misses = 0;
        const after = Number(response.headers['retry-after']);
        if (after > 0 && options.pollMs === undefined) pause = Math.min(after * 1000, 15_000);
        if (response.status !== 304) {
          etag = String(response.headers.etag ?? '');
          const task = response.data;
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
    if (output.uri.startsWith('data:')) return trueType(dataUriToBlob(output.uri));
    const http = this.config.fetch ?? globalThis.fetch, get = async (url: string) => {
      const r = await http(url, { signal });
      if (!r.ok) throw new GatewayError(`The generated file could not be fetched (${r.status}).`, r.status, 'media');
      const blob = await r.blob();
      return trueType(output.mime_type && !/^(image|audio|video)\//.test(blob.type) ? new Blob([blob], { type: output.mime_type }) : blob);
    };
    if (this.config.mediaRelay) return get(`${this.config.mediaRelay}?url=${encodeURIComponent(output.uri)}`);
    try { return await get(output.uri); }
    catch (error) {
      if (signal?.aborted || error instanceof GatewayError) throw error;
      throw new GatewayError('The provider’s site does not let a web page fetch the generated file. Run the studio with its companion server, which fetches it for you.', 0, 'media_blocked');
    }
  }
}

function problem(status: number, body: any): GatewayError {
  const detail = typeof body?.detail === 'string' ? body.detail : `mm-gateway answered ${status}`;
  const fields = Array.isArray(body?.errors) ? ' ' + body.errors.slice(0, 3).map((e: any) => `${(e.loc ?? []).filter((x: unknown) => x !== 'body').join('.')}: ${e.msg}`).join('; ') : '';
  return new GatewayError(detail + fields, status, String(body?.code ?? 'http_error'));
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

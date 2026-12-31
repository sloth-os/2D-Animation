import { glance } from './engine/space/glance.ts';
import { bakeBeside } from './ui/bake.ts';
import type { Vector } from './engine/vectorize.ts';
import { connect, type BrainSettings } from './agents/models.ts';
import { Team, type Approval } from './agents/team.ts';
import { uid, newAsset, newClip, newProject } from './engine/defaults.ts';
import type { Brand } from './engine/brand.ts';
import { filmLength, locate, spans } from './engine/film.ts';
import { mouthFromAudio } from './engine/lipsync.ts';
import { mixdown } from './engine/mix.ts';
import { figureAt, isBusy } from './engine/hold.ts';
import { caption, layerMatrix, renderFilm, renderScene, videosAt, type Matrix } from './engine/render.ts';
import type { Dab } from './engine/rig/bones.ts';
import { boneNamed } from './engine/rig/parts.ts';
import { bonesFor, drawWeights, faceFor, heldFrame, partsOf, placed } from './engine/rig/puppet.ts';
import { sanitize } from './engine/sanitize.ts';
import type { Asset, BrushTool, Grain, Layer, Project, Provenance, Scene } from './engine/types.ts';
import { blobToDataUri, GatewayClient, type GatewayModel, type GatewayVoice, type Modality } from './gateway/client.ts';
import { JobQueue, type Job } from './gateway/jobs.ts';
import { placeResult, voiceLine } from './gateway/place.ts';
import { registerWebMcp, startBridge, type BridgeState, type Call } from './mcp/bridge.ts';
import { connectMcp, type McpConnection, type McpServerSettings } from './mcp/client.ts';
import { kindOf, measure, Media } from './state/media.ts';
import { Store } from './state/store.ts';
import { db, sweepBlobs, type FilmRecord, type StoredBlob } from './storage/db.ts';
import { goBack, keepVersion, type Version } from './notes/versions.ts';
import { packFilm, unpackFilm } from './storage/package.ts';
import { pieceOf, putPiece, putScenes, scenesOf } from './engine/pieces.ts';
import { changeFps } from './tools/film-tools.ts';

const PIECE = 'piece:';
export interface KeptPiece { id: string; name: string; at: number; /** More than none when it is whole scenes and not layers. */ scenes: number; layers: number; picture: string; file: Blob }
import { keepRails, keepTakes } from './tools/action-tools.ts';
import type { Brought } from './engine/space/bring.ts';
import { assetFile, kindOfName, TYPES, ending } from './storage/kinds.ts';
import { Shelf, type ShelfFile } from './storage/shelf.ts';
import { idIn, Keeper, shownName, type Newer } from './storage/keeper.ts';
import { cleanAddress, locked, NO_STORE, placeFor, serverKey, tryStore, type RelayInfo, type StoreSettings } from './storage/remote.ts';
import { bringPsd, known, told } from './psd/film.ts';
import { readPsd, type Psd } from './psd/read.ts';
import { swapAsset } from './state/swap.ts';
import { depthInBrowser, faceInBrowser, poseInBrowser, videoPictures } from './pose/browser.ts';
import { takeIn } from './notes/notes.ts';
import { House, HouseError, type HouseInfo, type Saying } from './storage/house.ts';
import { Desk } from './review/desk.ts';
import { Dispatch } from './export/dispatch.ts';
import { Finder } from './review/finder.ts';
import { browserKit } from './review/browser.ts';
import { mediaLayer, type ToolImage } from './tools/film-tools.ts';
import type { GatewayHost } from './tools/gateway-tools.ts';
import { allTools, runTool } from './tools/registry.ts';

/** line: change drawn lines. pour: the paint bucket. drop: take a colour from the picture. bend: the spine of a drawing. */
export type ToolName = 'select' | 'note' | BrushTool | 'pan' | 'line' | 'pour' | 'drop' | 'bend';
const DRAWS: ToolName[] = ['pencil', 'ink', 'marker', 'fill', 'pour'];
export const LINE_WAYS = ['pull', 'move', 'width', 'redraw', 'trim'] as const;
export type LineWay = (typeof LINE_WAYS)[number];
/** How the drawing board lies: how much closer than the whole picture, where its middle is, and whether it is turned or seen in a mirror. */
export interface Board { zoom: number; x: number; y: number; turn: number; flip: boolean }
export const FLAT: Board = { zoom: 1, x: 0, y: 0, turn: 0, flip: false };
export type Dialog = null | 'films' | 'export' | 'settings' | 'help' | 'makefilm' | 'templates' | 'review' | 'production' | 'layers' | 'team' | { character: string };
export interface Ui {
  sceneId: string; frame: number; layerId: string | null; clipId: string | null; camera: boolean;
  board: Board;
  /** The brush: what it leaves of the paper, how steady the hand is made (0 to 10), how much of a line's ends run thin, and whether the eraser cuts lines or paints over them. */
  grain: '' | Grain; steady: number; thin: number; cuts: boolean;
  /** Lines in hand: of which drawing, and which of its strokes. */
  picked: { cel: string; list: number[] } | null; lineWay: LineWay; reach: number; /** The widest gap in the lines that paint does not run through. */ gap: number;
  /** A stretch of the sheet in hand, in frames of its layer. */
  /** Whether the spine of a drawing is laid anew, on the drawing as it was drawn, or posed at this moment. */
  spine: 'pose' | 'lay';
  /** The point a layer turns around is being set. */
  pivoting: boolean;
  /** What guides the pen: the other half of the picture is drawn too, or every line runs to one point. */
  guide: '' | 'mirror' | 'point'; /** That point, in the film's pixels. */ vanish: [number, number] | null;
  /** Layers in hand beside the first. */
  more: string[];
  sel: { layer: string; from: number; to: number } | null; /** Whether the timing sheet stands beside the picture, and whether curves stand in place of the tracks. */ sheet: boolean; curves: boolean; /** Groups that are folded up in the timeline. */ folded: string[];
  /** How many drawings shine through, before and after, and which lie on the light table. */
  before: number; after: number; table: string[];
  /** The brush that was in hand before another tool. */
  last: ToolName;
  tool: ToolName; color: string; size: number; onion: boolean; autoKey: boolean; showCamera: boolean; /** The drawing of the picture layer in hand for which it is shown by hand where things go. */ pins: { layer: string; frame: number } | null; /** The puppet whose joints are being put right. It is shown as it was drawn. */ fixing: string | null; /** The weight brush, while it is in hand. */ weights: { bone: string; way: Dab['way']; size: number; strength: number } | null;
  playing: false | 'scene' | 'film'; loop: boolean; left: 'library' | 'material' | 'sound' | 'generate'; right: 'inspect' | 'crew' | 'script';
  /** Which part of Production was open last. */
  desk: string;
  dialog: Dialog; toast: { text: string; kind: 'info' | 'error'; action?: { label: string; run: () => void } } | null;
}
export interface Settings {
  /** What the person is called in notes and versions. */
  name: string;
  gatewayUrl: string; gatewayKey: string; brain: BrainSettings; rememberKeys: boolean; askBeforeSpending: boolean; mcpServers: McpServerSettings[]; mcpOn: boolean;
  /** Where the material of all films is kept. */
  store: StoreSettings;
}
export interface Companion { version: string; /** Where the source of this studio lies. Empty when it is not shown. */ source?: string; gateway: boolean; llm: { model: string } | null; mcp: string; mcpServers: string[]; /** The asset folder this server keeps, and how other programs reach it. */ files?: { on: boolean; why: string; address: string; password: boolean; write: boolean; film: boolean }; /** What it can do to reach somebody else's WebDAV server. */ webdav?: RelayInfo; /** Accounts, when several people share this server. */ house?: HouseInfo }
export type GatewayState = { status: 'off' | 'checking' | 'on' | 'unreachable'; detail: string; models: GatewayModel[]; voices: GatewayVoice[] };

const DEFAULTS: Settings = {
  name: '', gatewayUrl: '', gatewayKey: '', brain: { brain: 'local', model: '', key: '', baseUrl: 'http://localhost:11434/v1', images: false }, rememberKeys: false, askBeforeSpending: true, mcpServers: [], mcpOn: true, store: NO_STORE,
};

/** The frame at which a scene looks like itself: its middle when its layers build up, else its first. */
const settled = (scene: Scene) => (scene.layers.some((l) => 'cues' in l.content || (l.content.type === 'text' && l.content.effect !== 'none' && scene.layers.every((x) => x.content.type !== 'character')) || (l.motion && l.motion.enter !== 'none')) ? Math.floor(scene.duration / 2) : 0);

/** The film with one puppet standing still, exactly as its drawing. */
const asDrawn = (p: Project, id: string): Project => ({ ...p, scenes: p.scenes.map((s) => (s.layers.some((l) => l.id === id) ? { ...s, layers: s.layers.map((l) => (l.id === id && l.content.type === 'puppet' ? { ...l, content: { type: 'image' as const, assetId: l.content.assetId, width: l.content.width, height: l.content.height } } : l)) } : s)) });

/** The running studio: the open film, its material, and everything outside it that it can talk to. */
export class Studio implements GatewayHost {
  store = new Store();
  media = new Media();
  ui: Ui = {
    sceneId: '', frame: 0, layerId: null, clipId: null, camera: false, board: FLAT, grain: '', steady: 3, thin: 0, cuts: true, picked: null, lineWay: 'pull', reach: 90, gap: 14, spine: 'pose', pivoting: false, guide: '', vanish: null, more: [], sel: null, sheet: false, curves: false, folded: [], before: 2, after: 1, table: [], last: 'ink', tool: 'select', color: '#2a2433', size: 8, onion: true, autoKey: false, showCamera: false, fixing: null, weights: null, pins: null, playing: false, loop: true,
    left: 'library', right: 'inspect', desk: 'notes', dialog: null, toast: null,
  };
  settings: Settings = structuredClone(DEFAULTS);
  companion: Companion | null = null;
  gatewayState: GatewayState = { status: 'off', detail: '', models: [], voices: [] };
  bridge: BridgeState = 'off';
  webmcp = false;
  calls: { at: number; name: string; ok: boolean }[] = [];
  mcpStatus = new Map<string, string>();
  team: Team | null = null;
  /** The folder that films share: on the person's WebDAV server if they chose one, or else on the studio's own server. */
  shelf: Shelf | null = null;
  /** Saves all material on the person's WebDAV server, and catches up after an outage. */
  keeper: Keeper | null = null;
  /** Why their server is not in use though they chose it. */
  storeWhy = '';
  desk = new Desk(this);
  dispatch = new Dispatch(() => this.emit(), (text) => this.did('deliver', text));
  finder = new Finder(this);
  sound = (id: string) => this.media.sound(id);
  sight: NonNullable<GatewayHost['sight']> = { kit: browserKit, image: (id) => { const image = this.media.image(id); return image ? { image, width: image.width, height: image.height } : null; } };
  /** Material whose file in the asset folder has changed since it was taken from there. */
  newer: Newer[] = [];
  approvals: (Approval & { answer: (ok: boolean) => void })[] = [];
  saveState: 'saved' | 'saving' | 'failed' = 'saved';
  jobs: JobQueue;
  version = 0;
  private client: GatewayClient | null = null;
  private listeners = new Set<() => void>();
  private stopBridge: (() => void) | null = null;
  private connections: McpConnection[] = [];
  private saver: ReturnType<typeof setTimeout> | undefined;
  private frameHost: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;

  constructor() {
    this.media.absent = async (a) => (this.shared ? await this.house!.material(this.project.id, a.id) : null) ?? (this.keeper ? this.keeper.fetch(a) : null);
    this.store.refused = (why) => { if (this.ui.toast?.text !== why) this.note(why, 'error', this.shared?.may ? { label: 'Take it over', run: () => void this.takeOver() } : undefined); };
    this.jobs = new JobQueue({
      client: () => this.client, film: () => this.store.project, save: (blob, meta, filmId) => this.keep(blob, meta, filmId),
      finished: (job, assets) => { placeResult(this.store, job, assets, this.media.sound); this.note(`"${job.title}" is ready.`); },
      keep: { all: () => db.all<Job>('jobs'), put: (j) => db.put('jobs', j), delete: (id) => db.delete('jobs', id) },
    });
    this.jobs.subscribe(() => this.emit());
    this.media.subscribe(() => this.emit());
    this.store.subscribe(() => { this.repairUi(); this.scheduleSave(); this.emit(); });
    if (typeof Worker !== 'undefined') bakeBeside(() => this.emit(), () => this.project);
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  emit() { this.version++; for (const fn of [...this.listeners]) fn(); }
  set(patch: Partial<Ui>) { this.ui = { ...this.ui, ...patch, ...(patch.tool && DRAWS.includes(patch.tool) && { last: patch.tool }) }; this.emit(); }
  note(text: string, kind: 'info' | 'error' = 'info', action?: { label: string; run: () => void }) {
    const toast = { text, kind, action }; this.set({ toast });
    setTimeout(() => { if (this.ui.toast === toast) this.set({ toast: null }); }, kind === 'error' || action ? 9000 : 4000);
  }
  get project() { return this.store.project; }
  get scene() { return this.project.scenes.find((s) => s.id === this.ui.sceneId) ?? this.project.scenes[0]; }
  get sceneIndex() { return this.project.scenes.indexOf(this.scene); }
  get layer() { return this.scene.layers.find((l) => l.id === this.ui.layerId) ?? null; }
  private repairUi() {
    const u = this.ui, s = this.scene;
    if (s.id !== u.sceneId || u.frame >= s.duration || (u.layerId && !this.layer) || (u.clipId && !this.project.audio.some((c) => c.id === u.clipId)))
      this.ui = { ...u, sceneId: s.id, frame: Math.min(u.frame, s.duration - 1), layerId: this.layer?.id ?? null, clipId: this.project.audio.some((c) => c.id === u.clipId) ? u.clipId : null };
  }

  // A studio with several people ----------------------------------------------------------------------------------
  house: House | null = null; linksMade = 0;
  /** The open film, when it lies on a server that others share. */
  shared: { rev: number; /** Whether this window may change it. */ mine: boolean; /** Whether it could. */ may: boolean; by: string; state: 'saved' | 'saving' | 'away' | 'clash'; why: string } | null = null;
  /** The film as the server has it. */
  private pushed: Project | null = null; private pushing: Promise<void> | null = null; private pusher: ReturnType<typeof setTimeout> | undefined; private beat: ReturnType<typeof setInterval> | undefined;
  get you() { return this.companion?.house?.you ?? null; }
  /** Nobody is signed in, though this server asks for it. */
  get outside() { const h = this.companion?.house; return !!h && (!h.you || !!h.must); }
  private openHouse() { const h = this.companion?.house; if (!h) return; this.house ??= new House(() => { if (this.companion?.house?.you) { this.companion.house.you = null; this.emit(); } }); if (h.you && this.settings.name !== h.you.name) void this.saveSettings({ name: h.you.name }); }
  /** After somebody signed in or out: everything that depends on who they are. */
  async signedIn() { await this.findCompanion(); this.openHouse(); if (this.outside) return; this.openStore(); void this.connectGateway(); void this.connectServers(); this.connectMcpClients(); const f = await db.get<FilmRecord>('films', this.project.id).catch(() => undefined); if (f?.shared) await this.openShared(f.id).catch((e) => this.note(e.message, 'error')); else this.set({ dialog: 'films' }); }
  async signOut() { await this.pushNow(); if (this.shared) this.house!.let(this.project.id); await this.house!.call('POST', 'out', {}).catch(() => {}); const left = this.project !== this.pushed; this.leaveShared();
    // On a computer that others use too, films of the studio do not stay behind. What never reached the server does.
    for (const f of await this.films().catch(() => [])) if (f.shared && !f.shared.left && !(left && f.id === this.project.id)) await db.delete('films', f.id).catch(() => {}); clearTimeout(this.saver); this.stop(); this.media.clear(); this.store.load(newProject()); clearTimeout(this.saver); this.saveState = 'saved'; await sweepBlobs().catch(() => 0); await this.findCompanion(); this.set({ dialog: null }); }
  /** Tell the studio's record what was made here. */
  did(what: 'export' | 'deliver' | 'copy' | 'pack', text: string) { if (this.house && this.you) this.house.did(what, this.shared ? this.project.id : null, text); }
  /** `next` is the film that is opened now: its hold was just taken, so it is not let go of. */
  private leaveShared(next?: string) { clearInterval(this.beat); clearTimeout(this.pusher); if (this.shared && this.project.id !== next) this.house?.let(this.project.id); this.shared = null; this.store.locked = null; }
  private lookOnly(why: string | null) { this.store.locked = why; if (this.shared) this.shared.mine = !why; }
  /** Open a film of the studio's server, and hold it while it is open, unless somebody else does. */
  async openShared(id: string, take = false) {
    const h = this.house!; if (this.shared) await this.pushNow(); const local = await db.get<FilmRecord>('films', id).catch(() => undefined), { meta, film, said } = await h.film(id), may = this.you!.role !== 'viewer', hold = may ? await h.hold(id, take) : { mine: false, by: meta.by }, left = !!local?.shared?.left;
    // Work that never reached the server is not lost: it goes on where it was, or becomes a film of its own.
    if (left && local!.shared!.rev !== meta.rev) { const copy = { ...local!.project, id: uid('prj'), name: `${local!.project.name}, my changes` }; await db.put('films', { ...local!, id: copy.id, name: copy.name, project: copy, shared: undefined } as unknown as FilmRecord); this.note(`${meta.by} changed this film while you were away. What you did is kept as “${copy.name}”.`, 'error'); }
    this.leaveShared(id); await this.open(left && local!.shared!.rev === meta.rev && hold.mine ? local!.project : film, false, () => { this.pushed = left && local!.shared!.rev === meta.rev && hold.mine ? null : this.project; this.shared = { rev: meta.rev, mine: hold.mine, may, by: hold.by ?? '', state: 'saved', why: '' }; });
    this.lookOnly(hold.mine ? null : may ? `${hold.by} is working on this film.` : 'You can watch this film and write notes.'); this.beat = setInterval(() => void this.pulse(), 20_000); await this.saveNow(); if (said.notes.length || said.approvals.length) this.hear(said); this.emit();
  }
  async takeOver() { try { await this.openShared(this.project.id, true); this.note('The film is yours to work on now.'); } catch (e) { this.note(e instanceof Error ? e.message : 'That did not work.', 'error'); } }
  /** Put the open film on the server, for the others. */
  async share(progress?: (done: number, all: number) => void) {
    const film = this.project, versions = await this.versions.list(); const rev = await this.house!.save(film, 0, (id) => this.blobOf(film, id), { poster: await this.poster().catch(() => undefined), progress }); for (const v of versions) { for (const id of await this.house!.call<string[]>('POST', `films/${film.id}/lacks`, { ids: v.project.assets.map((a) => a.id) })) { const b = await this.blobOf(v.project, id); if (b) await this.house!.call('PUT', `films/${film.id}/material/${id}`, b); } await this.house!.keep(v).catch(() => {}); }
    await this.house!.hold(film.id); this.shared = { rev, mine: true, may: true, by: this.you!.name, state: 'saved', why: '' }; this.pushed = film; clearInterval(this.beat); this.beat = setInterval(() => void this.pulse(), 20_000); await this.saveNow();
  }
  private async blobOf(p: Project, id: string) { const a = p.assets.find((x) => x.id === id); return a ? this.material(a) : null; }
  /** Words from people who do not hold the film. They go into it like any other change, but not into undo. */
  private hear(said: Saying) { const n = this.project.notes?.length ?? 0; this.store.absorb((d) => { takeIn(d as Project, said); }); const more = (this.project.notes?.length ?? 0) - n; if (more > 0) this.note(`${more} new ${more === 1 ? 'note' : 'notes'} from ${[...new Set(said.notes.map((x) => x.by))].slice(0, 3).join(', ')}.`); }
  private async pulse() {
    const x = this.shared, id = this.project.id; if (!x) return; try {
      const r = await this.house!.hold(id); if (this.shared !== x || this.project.id !== id) return; if (x.state === 'away') { x.state = 'saved'; this.push(); }
      if (x.mine && !r.mine) { if (this.project !== this.pushed) await this.pushNow(); if (x.state !== 'clash') { this.lookOnly(`${r.by} has taken this film over.`); this.note(this.store.locked!, 'error'); } } else if (!x.mine && r.mine) { if (r.rev !== x.rev) { await this.openShared(id); return; } this.lookOnly(null); x.by = this.you!.name; this.note('Nobody else is working on this film any more. You can change it now.'); }
      if (!x.mine && r.rev !== x.rev) { const { film, meta } = await this.house!.film(id); if (this.shared !== x) return; x.rev = meta.rev; this.store.absorb((d) => { for (const k of Object.keys(d) as (keyof Project)[]) if (!(k in film)) delete d[k]; Object.assign(d, sanitize(film)); }); this.pushed = this.project; await this.media.load(this.project); } if (r.said.notes.length || r.said.approvals.length) this.hear(r.said); this.emit();
    } catch (e) { if (this.shared === x && e instanceof HouseError && (e.status === 0 || e.status >= 500)) { x.state = 'away'; x.why = e.message; this.emit(); } else if (this.shared === x && e instanceof HouseError && e.status === 404) { this.lookOnly('This film is no longer on the server.'); this.emit(); } }
  }
  private push() { if (!this.shared?.mine) return; clearTimeout(this.pusher); this.pusher = setTimeout(() => void this.pushNow(), 2500); }
  /** Bring what changed to the server. One save at a time, each knowing the one before. */
  async pushNow(): Promise<void> {
    clearTimeout(this.pusher); if (this.pushing) await this.pushing; const x = this.shared, film = this.project; if (!x?.mine || x.state === 'clash' || film === this.pushed) return;
    this.pushing = (async () => {
      x.state = 'saving'; this.emit(); try { x.rev = await this.house!.save(film, x.rev, (id) => this.blobOf(film, id), { poster: await this.poster().catch(() => undefined) }); x.state = 'saved'; if (this.shared === x) this.pushed = film; const f = await db.get<FilmRecord>('films', film.id); if (f && this.shared === x) await db.put('films', { ...f, shared: { rev: x.rev, left: this.project !== film } } as FilmRecord); if (this.shared === x && this.project !== film) this.push(); }
      catch (e) { const h = e instanceof HouseError ? e : null; if (h?.status === 409 || h?.status === 423) { x.state = 'clash'; x.why = h.message; this.lookOnly(h.message); this.note(`${h.message} What you did is kept on this device; open the film again to go on.`, 'error', { label: 'Open it again', run: () => void this.openShared(film.id) }); } else { x.state = 'away'; x.why = h?.message ?? 'The film could not be saved on the server.'; } }
      this.emit();
    })(); await this.pushing; this.pushing = null;
  }
  /** Notes and approvals from somebody who does not hold the film go to the server; else they go into the film. */
  async say(c: Partial<Saying>, label = 'Add a note') { const add = (d: Project) => { takeIn(d, { notes: c.notes ?? [], approvals: c.approvals ?? [] }); }; if (!this.shared || this.shared.mine) { this.store.update(label, (d) => add(d as Project)); return; } try { const got = await this.house!.call<Saying>('POST', `films/${this.project.id}/said`, c); this.store.absorb((d) => { takeIn(d as Project, got); }); } catch (e) { this.note(e instanceof Error ? e.message : 'The note could not be sent.', 'error'); } }

  // Starting up -------------------------------------------------------------------------------------------------
  async start() {
    const saved = await db.get<Partial<Settings>>('settings', 'settings').catch(() => undefined);
    if (saved) this.settings = { ...this.settings, ...saved, brain: { ...this.settings.brain, ...saved.brain }, store: { ...NO_STORE, ...saved.store } };
    const last = await db.get<string>('settings', 'lastFilm').catch(() => undefined), film = last ? await db.get<FilmRecord>('films', last).catch(() => undefined) : undefined;
    if (film) try { await this.open(film.project, false); } catch (error) { console.error(error); this.note(`"${film.name}" could not be opened. It is still kept here.`, 'error'); this.set({ sceneId: this.project.scenes[0].id, dialog: 'films' }); } else this.set({ sceneId: this.project.scenes[0].id, dialog: 'films' });
    await this.jobs.restore().catch(() => {});
    await this.findCompanion(); this.openHouse(); if (this.outside) { this.set({ dialog: null }); return this.later(); } this.openStore(); if (film?.shared && this.house) await this.openShared(film.id).catch(() => { this.shared = null; }); this.later();
    void this.connectGateway(); void this.connectServers(); this.connectMcpClients();
  }
  private later() {
    const back = () => this.keeper?.poke(), seen = () => { if (document.visibilityState === 'visible') this.keeper?.glance(); };
    window.addEventListener('online', back); document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', () => void this.connectGateway());
    window.addEventListener('pagehide', () => { void this.saveNow(); if (this.shared) this.house?.let(this.project.id); });
  }
  private async findCompanion() {
    try {
      const r = await fetch('/studio/info', { signal: AbortSignal.timeout(4000) }), body = r.ok && /json/.test(r.headers.get('content-type') ?? '') ? await r.json() : null;
      if (body?.studio === '2d-animation') { this.companion = body; }
    } catch { /* a static site, or offline */ }
    this.emit();
  }
  async saveSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch }; this.emit();
    const s = this.settings, store = s.store.remember ? s.store : { ...s.store, secret: '' }, clean: Settings = s.rememberKeys ? { ...s, store } : { ...s, store, gatewayKey: '', brain: { ...s.brain, key: '' }, mcpServers: s.mcpServers.map(({ token: _t, ...x }) => x) };
    await db.set('settings', clean).catch(() => {});
  }

  // Where material is kept ------------------------------------------------------------------------------------------
  private storePlace(store: StoreSettings) { return placeFor(store, this.companion?.webdav ?? null, location); }
  /** Start using the chosen place. The browser's own storage always works and holds a copy. */
  private openStore() {
    this.keeper?.stop(); this.keeper = null; this.newer = []; this.storeWhy = ''; const store = this.settings.store, own = this.companion?.files;
    this.shelf = own?.on ? new Shelf(own.address) : null;
    if (store.where !== 'browser') {
      this.shelf = null;
      if (locked(store)) this.storeWhy = store.auth === 'token' ? 'Enter the access token again to go on saving there.' : 'Enter the password again to go on saving there.';
      else try {
        const shelf = new Shelf(this.storePlace(store)); this.shelf = shelf;
        this.keeper = new Keeper({
          shelf, server: serverKey(store, this.companion?.webdav ?? null),
          notes: { all: () => db.all('sync'), put: (x) => db.put('sync', x), delete: (id) => db.delete('sync', id) },
          blobs: { get: (id) => db.get<StoredBlob>('blobs', id).then((b) => b?.blob), put: (id, blob) => this.putBlob(id, blob), delete: (id) => db.delete('blobs', id), keys: () => db.keys('blobs').then((k) => k.map(String)) },
          wanted: async () => [...this.project.assets, ...(await db.all<FilmRecord>('films')).filter((f) => f.id !== this.project.id).flatMap((f) => f.project.assets)],
          changed: () => { const k = this.keeper; if (k) this.newer = k.newer.filter((n) => this.project.assets.some((a) => a.id === n.asset.id)); if (k?.state === 'saved') void this.refetch(); this.emit(); },
          alone: navigator.locks ? (work) => navigator.locks.request('2d-animation-studio-sync', { ifAvailable: true }, async (lock) => { if (!lock) return false; await work(); return true; }) : undefined,
        });
        // What still has to go to the server must not be swept away by a browser that is short of room.
        void navigator.storage?.persist?.().catch(() => {}); void this.keeper.sync(); void this.refetch();
      } catch (e) { this.storeWhy = e instanceof Error ? e.message : 'Your server cannot be used.'; }
    }
    this.emit();
  }
  /** May files be put into the shared folder? */
  get canFile() { return !!this.keeper || (!!this.shelf && !!this.companion?.files?.write); }
  /** Try a place, and use it if it works. Throws a sentence that says what is wrong. */
  async chooseStore(store: StoreSettings, progress?: (text: string) => void) {
    if (store.where !== 'browser') {
      if (locked(store)) throw new Error(store.auth === 'token' ? 'Enter the access token.' : 'Enter the password.');
      const place = this.storePlace(store); progress?.('Trying the folder…'); await tryStore(new Shelf(place), !place.own && !place.base.startsWith('/'), this.companion?.webdav ?? null); if (store.where === 'webdav') store = { ...store, url: cleanAddress(store.url).href };
    } else if (this.settings.store.where !== 'browser') {
      if (this.keeper?.parcelCount) throw new Error('A finished video is still waiting to go to the server. Let it go there first.');
      const have = new Set((await db.keys('blobs')).map(String)), away = [...this.project.assets, ...(await this.films()).flatMap((f) => f.project.assets)].some((a) => !have.has(a.id));
      if (away) { if (!this.keeper) throw new Error('Some material is only on your server. Sign in there first, so that it can come back.'); const lost = await this.keeper.bringBack((n, all) => progress?.(`Bringing back ${n} of ${all} files…`)); if (lost.length) this.note(`Not on the server any more: ${lost.slice(0, 3).join(', ')}${lost.length > 3 ? '…' : ''}`, 'error'); }
    }
    await this.saveSettings({ store }); this.openStore();
  }
  /** Material of the open film that was missing here, once the server is back. */
  private async refetch() { const again = this.project.assets.filter((a) => this.media.failed.has(a.id)); if (again.length) await Promise.all(again.map((a) => this.media.ensure(a))); }
  private async putBlob(id: string, blob: Blob) {
    try { await db.put('blobs', { id, blob } as StoredBlob); }
    catch (e) {
      // The browser is full. Copies that the server certainly has can go.
      if (!this.keeper || !(await this.keeper.makeRoom(blob.size * 2, new Set(this.project.assets.map((a) => a.id))).catch(() => 0))) throw e; await db.put('blobs', { id, blob } as StoredBlob);
    }
  }
  /** Material from the browser, or from the server when it is only there. */
  async material(a: Asset): Promise<Blob | null> { return (await db.get<StoredBlob>('blobs', a.id))?.blob ?? (this.shared ? await this.house!.material(this.project.id, a.id) : null) ?? await this.keeper?.fetch(a) ?? null; }
  /** File a finished video or a review. It waits in the browser while the server is away. */
  async deliver(path: string, blob: Blob): Promise<{ path: string; waiting: boolean }> {
    if (!this.shelf) throw new Error(this.storeWhy || 'There is no folder for this.'); if (!this.keeper) return { ...(await this.shelf.put(path, blob, true)), waiting: false };
    // While the server is away nobody can tell which names are taken, so the time makes the name new.
    const taken = await this.shelf.about(path).catch(() => undefined), t = new Date(), two = (n: number) => String(n).padStart(2, '0');
    return this.keeper.post(taken === null ? path : path.replace(/(\.[^./]+)?$/, ` ${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())} ${two(t.getHours())}.${two(t.getMinutes())}.${two(t.getSeconds())}$1`), blob);
  }

  // Films -------------------------------------------------------------------------------------------------------
  private scheduleSave() { this.saveState = 'saving'; clearTimeout(this.saver); this.saver = setTimeout(() => void this.saveNow(), 700); }
  async saveNow() {
    clearTimeout(this.saver);
    const project = this.project;
    try {
      const poster = await this.poster().catch(() => undefined);
      const record: FilmRecord = { id: project.id, name: project.name, updatedAt: Date.now(), seconds: filmLength(project) / project.fps, scenes: project.scenes.length, poster, project, ...(this.shared && { shared: { rev: this.shared.rev, left: project !== this.pushed && (this.shared.mine || this.shared.state === 'clash') } }) };
      await db.put('films', record); await db.set('lastFilm', project.id);
      if (this.project === project) this.saveState = 'saved'; if (this.shared?.mine && record.shared?.left) this.push();
    } catch { this.saveState = 'failed'; }
    this.emit();
  }
  private async poster() { const s = this.project.scenes.findIndex((x) => x.layers.length); return s < 0 ? undefined : `data:image/jpeg;base64,${(await this.renderFrame(s, Math.floor(this.project.scenes[s].duration / 2), 320)).data}`; }
  versions = {
    list: async () => this.shared ? this.house!.versions(this.project.id) : (await db.versions<Version>(this.project.id).catch(() => [])).sort((a, b) => a.at.localeCompare(b.at)),
    keep: async (o: { name?: string; note?: string; by?: string } = {}) => {
      const { version, fresh } = await keepVersion(this.project, await this.versions.list(), { by: this.settings.name, ...o }); if (fresh) { if (this.shared) { if (!this.shared.mine) throw new Error(this.store.locked ?? 'This film can only be looked at.'); await this.pushNow(); await this.house!.keep(version); } else await db.put('versions', version); }
      if (this.project.job?.version !== version.name) this.store.update('Name the version', (d) => { d.job = { ...d.job, version: version.name }; }); this.emit(); return version;
    },
    back: async (v: Version) => { this.store.update(`Go back to ${v.name}`, (d) => goBack(d as Project, v)); await this.media.load(this.project); this.emit(); },
    forget: async (v: Version) => { if (this.shared) await this.house!.call('DELETE', `films/${v.filmId}/versions/${v.id}`); else await db.delete('versions', v.id); this.emit(); },
  };
  films() { return db.all<FilmRecord>('films').then((all) => all.sort((a, b) => b.updatedAt - a.updatedAt)); }
  async open(film: Project, save = true, joined?: () => void) {
    // A film kept by an earlier version of the studio lacks what came later. It is filled in here, as for a film file.
    const project = sanitize(film);
    if (this.team?.busy) this.team.stop();
    if (this.saveState !== 'saved') await this.saveNow(); if (this.shared) { await this.pushNow(); this.leaveShared(); }
    this.stop(); this.media.clear(); this.team = null;
    this.ui = { ...this.ui, sceneId: project.scenes[0].id, frame: settled(project.scenes[0]), layerId: null, clipId: null, camera: false, dialog: null };
    this.resting = this.ui.frame > 0; this.store.load(project); joined?.(); clearTimeout(this.saver); this.saveState = 'saved'; this.emit();
    if (save) await this.saveNow(); else await db.set('lastFilm', project.id).catch(() => {});
    await this.media.load(project);
    // The first save came before the pictures were there to be in its poster.
    if (save && this.media.pictures && this.saveState === 'saved') await this.saveNow();
  }
  newFilm(extra: Partial<Project> = {}) { return this.open(newProject(extra)); }
  async deleteFilm(id: string) {
    await db.delete('films', id); for (const v of await db.versions<Version>(id).catch(() => [])) await db.delete('versions', v.id);
    if (id === this.project.id) { if (this.shared) this.leaveShared(); clearTimeout(this.saver); this.saveState = 'saved'; const next = (await this.films())[0]; await (next ? this.open(next.project) : this.newFilm()); }
    await sweepBlobs(this.project.assets.map((a) => a.id));
    this.emit();
  }
  async pack(): Promise<Blob> {
    const material = new Map<string, Uint8Array>();
    for (const a of this.project.assets) { const blob = await this.material(a).catch(() => null); if (blob) material.set(a.id, new Uint8Array(await blob.arrayBuffer())); }
    const versions = await this.versions.list(); for (const a of versions.flatMap((v) => v.project.assets)) if (!material.has(a.id)) { const blob = await this.material(a).catch(() => null); if (blob) material.set(a.id, new Uint8Array(await blob.arrayBuffer())); }
    return new Blob([packFilm(this.project, material, versions) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
  }
  /** `copy` opens it as a film of its own, so that an earlier copy keeps its changes. */
  async openFile(file: Blob, copy = false) {
    const { project, material, missing, versions } = unpackFilm(new Uint8Array(await file.arrayBuffer())), id = copy ? uid('prj') : project.id;
    for (const v of versions) await db.put('versions', { ...v, filmId: id, ...(copy && { id: `${v.id}-${id.slice(-6)}` }) } as Version).catch(() => {});
    for (const a of new Map([project, ...versions.map((v) => v.project)].flatMap((p) => p.assets).map((a) => [a.id, a])).values()) { const bytes = material.get(a.id); if (bytes) await this.putBlob(a.id, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: a.mime })); }
    await this.open(copy ? { ...project, id } : project); this.keeper?.poke();
    if (missing.length) this.note(`This file does not hold: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}`, 'error');
  }

  // Pieces: what is kept for every film ---------------------------------------------------------------------------
  /** Kept in this browser, each as a small film file with a picture of it. */
  private piecesNow: KeptPiece[] | null = null;
  get kept(): KeptPiece[] { if (!this.piecesNow) { this.piecesNow = []; void this.readPieces(); } return this.piecesNow; }
  private async readPieces() { const keys = (await db.keys('settings').catch(() => [])).map(String).filter((k) => k.startsWith(PIECE)), all = await Promise.all(keys.map((k) => db.get<KeptPiece>('settings', k).catch(() => undefined))); this.piecesNow = all.filter((x): x is KeptPiece => !!x?.file).sort((a, b) => b.at - a.at); this.emit(); }
  async keepPiece(film: Project): Promise<KeptPiece> {
    const material = new Map<string, Uint8Array>(); for (const a of film.assets) { const blob = await this.material(a).catch(() => null); if (blob) material.set(a.id, new Uint8Array(await blob.arrayBuffer())); }
    const h = 180, w = Math.round((h * film.width) / film.height), c = document.createElement('canvas'), whole = film.scenes.length > 1 || film.audio.length > 0; c.width = w; c.height = h; const ctx = c.getContext('2d')!; renderScene(ctx, film, 0, Math.floor(film.scenes[0].duration / 2), this.media, { scale: h / film.height, captions: false, transparent: !whole });
    const one: KeptPiece = { id: `${PIECE}${uid('pc')}`, name: film.name, at: Date.now(), scenes: whole ? film.scenes.length : 0, layers: film.scenes[0].layers.length, picture: c.toDataURL('image/webp', 0.8), file: new Blob([packFilm(film, material) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }) }; await db.set(one.id, one); this.piecesNow = [one, ...(this.piecesNow ?? [])]; this.emit(); return one;
  }
  async restorePiece(x: KeptPiece) { await db.set(x.id, x); await this.readPieces(); }
  async forgetPiece(id: string) { await db.delete('settings', id); this.piecesNow = this.kept.filter((x) => x.id !== id); this.emit(); }
  /** Uses a piece, or another film: its scenes come after this one, or its layers into this scene. */
  async usePiece(file: Blob, as: 'layers' | 'scenes', at: { scene: string; frame: number } = { scene: this.scene.id, frame: this.ui.frame }): Promise<string[]> {
    const { project: read, material } = unpackFilm(new Uint8Array(await file.arrayBuffer())), film = structuredClone(read); if (film.fps !== this.project.fps) changeFps(film, this.project.fps); for (const a of film.assets) { const bytes = material.get(a.id); if (bytes && !this.project.assets.some((x) => x.id === a.id)) await this.putBlob(a.id, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: a.mime })); }
    let ids: string[] = []; this.store.update(as === 'layers' ? `Bring in ${film.name}` : `Bring in scenes of ${film.name}`, (d) => { ids = as === 'layers' ? putPiece(d, film, at.scene, at.frame) : putScenes(d, film, d.scenes.findIndex((s) => s.id === at.scene)); }); for (const a of film.assets) void this.media.ensure(a); this.keeper?.poke(); if (as === 'layers') this.select(ids.at(-1) ?? null); else this.goScene(ids[0]); return ids;
  }
  pieces: NonNullable<GatewayHost['pieces']> = {
    list: async () => { await this.readPieces(); return this.kept.map(({ id, name, scenes, layers }) => ({ id, name, scenes, layers })); },
    keep: async ({ scene, layers, name }) => { const s = this.project.scenes.find((x) => x.id === scene)!; return this.keepPiece(layers ? pieceOf(this.project, s, layers, name) : { ...scenesOf(this.project, [scene]), name }); },
    use: async (id, at) => { const p = this.kept.find((x) => x.id === id)!; return this.usePiece(p.file, p.scenes ? 'scenes' : 'layers', at); },
  };

  // Material ----------------------------------------------------------------------------------------------------
  private async keep(blob: Blob, meta: { name: string; kind: Asset['kind']; provenance: Provenance }, filmId = this.project.id, file?: ShelfFile): Promise<Asset> {
    const asset = newAsset({ ...meta, mime: blob.type, size: blob.size, ...(await measure(blob, meta.kind)) });
    await this.putBlob(asset.id, blob); if (file) await this.keeper?.adopt(asset.id, file);
    if (filmId === this.project.id) { await this.media.ensure(asset); this.store.update(`Add ${asset.name}`, (d) => { d.assets.push(asset); }); }
    else {
      // The person moved on to another film while this was being made: file it with the film that asked.
      const record = await db.get<FilmRecord>('films', filmId);
      if (record) await db.put('films', { ...record, project: { ...record.project, assets: [...record.project.assets, asset] } } as FilmRecord);
    }
    this.keeper?.poke(); return asset;
  }
  async importFiles(files: Iterable<File>, place = true) {
    for (const file of files) {
      try {
        if (/\.(2dfilm|json)$/i.test(file.name)) { await this.openFile(file); continue; }
        if (/\.ps[db]$/i.test(file.name)) { await this.openLayers(file); continue; }
        if (/\.bvh$/i.test(file.name)) { await this.bringMotion(file); continue; }
        if (/\.chan$/i.test(file.name)) { await this.bringCamera(file); continue; }
        if (/\.(glb|vrm)$/i.test(file.name)) { await this.bringCharacter(file); continue; }
        const kind = kindOf(file.type, file.name);
        if (!kind) { this.note(`"${file.name}" is not a picture, sound or video.`, 'error'); continue; }
        const asset = await this.keep(file, { name: file.name.replace(/\.[^.]+$/, ''), kind, provenance: { origin: 'imported' } });
        if (kind === 'font') this.note(`The letters “${asset.name}” can be chosen wherever there are words.`); else if (place) this.placeAsset(asset);
      } catch (error) { this.note(`"${file.name}" could not be opened${error instanceof Error ? `: ${error.message}` : '.'}`, 'error'); }
    }
  }
  /** Motion capture goes to the figures of the action layer in view, or to a figure of its own when there is none. */
  private async bringMotion(file: File) {
    const text = await file.text(), name = file.name.replace(/\.[^.]+$/, ''), scene = this.scene.id, run = async (tool: string, a: Record<string, unknown>) => { const r = await runTool(allTools, tool, { scene, ...a }, this); if (r.isError) throw new Error(r.text); return JSON.parse(r.text) as { id?: string; movement?: string }; };
    let l = this.layer?.content.type === 'space' ? this.layer : this.scene.layers.find((q) => q.content.type === 'space'), fresh = false; if (!l) { fresh = true; const made = await run('stage_fight', { fighters: [{ name: 'Kai' }], sounds: false }); l = this.scene.layers.find((q) => q.id === made.id)!; }
    await run('exchange_motion', { layer: l.id, bvh: text, name, ...(fresh && { who: 'Kai' }) }); this.select(l.id); this.note(fresh ? `Kai does “${name}”.` : `“${name}” can be done by anybody in ${l.name}.`);
  }
  /** A camera from another program. The film looks through it from here on. */
  private async bringCamera(file: File) {
    const text = await file.text(), run = async (tool: string, a: Record<string, unknown>) => { const r = await runTool(allTools, tool, { scene: this.scene.id, ...a }, this); if (r.isError) throw new Error(r.text); }; if (!this.actionHere()) await run('stage_fight', { fighters: [{ name: 'Kai' }], sounds: false }); const l = this.actionHere()!, name = file.name.replace(/\.[^.]+$/, ''); await run('exchange_camera', { layer: l.id, chan: text, fps: this.project.fps, name, at: Math.max(0, (this.ui.frame - l.start) / this.project.fps) }); this.select(l.id); this.note(`The film now looks through “${name}”.`);
  }
  /** Lets a fighter do what a person in a video does. The video stays in the material. */
  async copyPerson(file: File, layer: string, who: string | undefined, at: number) {
    const scene = this.scene.id; try {
      if (kindOf(file.type, file.name) !== 'video') throw new Error('it is not a video'); const a = await this.keep(file, { name: file.name.replace(/\.[^.]+$/, ''), kind: 'video', provenance: { origin: 'imported' } }), r = await runTool(allTools, 'exchange_motion', { scene, layer, video: a.id, ...(who && { who, at }) }, this); if (r.isError) throw new Error(r.text);
      this.note(`${who ?? 'Anybody here'} ${who ? 'does' : 'can do'} “${(JSON.parse(r.text) as { movement: string }).movement}”. Reaching towards the viewer is only read roughly: look it over, and drag what is off.`);
    } catch (error) { this.note(`"${file.name}" could not be copied: ${error instanceof Error ? error.message : 'it could not be read.'}`, 'error'); }
  }
  /** A character from a .glb or .vrm file. It takes the place of somebody who fights here, or comes in as one more. */
  async bringCharacter(file: File, who?: string) {
    const name = file.name.replace(/\.[^.]+$/, ''), bytes = new Uint8Array(await file.arrayBuffer()); this.note(`Reading “${name}”. This takes a few seconds.`);
    const { made, error } = await new Promise<{ made?: Brought; error?: string }>((done) => { const w = new Worker(new URL('./engine/space/bring-worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e) => { done(e.data); w.terminate(); }; w.onerror = (e) => { done({ error: e.message || 'it could not be read here' }); w.terminate(); }; w.postMessage({ bytes, name }, [bytes.buffer]); }); if (!made) throw new Error(error);
    const asset = made.figure && await this.keep(new Blob([made.figure as BlobPart], { type: made.place ? 'model/x-set' : 'model/x-figure' }), { name, kind: 'model', provenance: { origin: 'imported' } }); if (asset && made.terms.length) this.store.update('Note what its maker allows', (d) => { const a = d.assets.find((x) => x.id === asset.id); if (a) a.rights = { ...a.rights, licence: made.terms.join(' ') }; });
    if (asset) await this.castAsset(asset, who); if (made.takes.length) { const l = this.actionHere(); if (l) keepTakes(this.store, this.scene, l as never, made.takes); else if (!asset) throw new Error('make a fight first, then somebody can do this movement'); } if (made.cameras.length) { let l = this.actionHere(); if (!l) { const r = await runTool(allTools, 'stage_fight', { scene: this.scene.id, fighters: [{ name: 'Kai' }], sounds: false }, this); if (r.isError) throw new Error(r.text); l = this.actionHere(); } if (l) { keepRails(this.store, this.scene, l as never, made.cameras, made.cameras[0].frames.length > 1 || made.place ? Math.max(0, (this.ui.frame - l.start) / this.project.fps) : undefined); if (!asset && !made.takes.length) { this.note(`The film now looks through “${made.cameras[0].name}”.`); return; } } }
    this.note([asset ? (made.place ? `The action now happens in “${name}”.` : `“${name}” is on the set.`) : `${made.takes.length === 1 ? 'One movement is' : `${made.takes.length} movements are`} ready to be done.`, ...made.terms.filter((t) => /not allow|Only|wants/.test(t))].join(' '));
  }
  private actionHere() { return this.layer?.content.type === 'space' ? this.layer : this.scene.layers.find((q) => q.content.type === 'space'); }
  /** Lets somebody look like a character: the one who is named, or one more, or the first in a fight of its own. */
  private async castAsset(asset: Asset, who?: string) {
    const run = async (tool: string, a: Record<string, unknown>) => { const r = await runTool(allTools, tool, { scene: this.scene.id, ...a }, this); if (r.isError) throw new Error(r.text); return JSON.parse(r.text) as { id?: string }; }, l = this.actionHere(); if (asset.mime === 'model/x-set') { const id = l?.id ?? (await run('stage_fight', { fighters: [{ name: 'Kai' }], sounds: false })).id!; await run('change_fight', { layer: id, setting: { set: asset.id } }); this.select(id); return; } if (l?.content.type !== 'space') { const made = await run('stage_fight', { fighters: [{ name: asset.name.slice(0, 60), character: asset.id }], sounds: false }); this.select(made.id!); return; }
    if (who) await run('change_fight', { layer: l.id, change_fighters: [{ name: who, character: asset.id }] }); else { let name = asset.name.slice(0, 60); for (let i = 2; l.content.fighters.some((f) => f.name.toLowerCase() === name.toLowerCase()); i++) name = `${asset.name.slice(0, 60)} ${i}`; const n = l.content.fighters.length; await run('change_fight', { layer: l.id, add_fighters: [{ name, character: asset.id, at: [n % 2 ? 1.6 : -1.6, n > 1 ? 1.2 : 0], faces: n % 2 ? -90 : 90 }] }); } this.select(l.id);
  }
  /** A Photoshop file that waits to be told how its layers go into the film. */
  layered: { doc: Psd; file: string } | null = null;
  private async openLayers(file: File) {
    this.note(`Reading ${file.name}…`); await new Promise((r) => setTimeout(r, 30)); const doc = readPsd(new Uint8Array(await file.arrayBuffer()));
    if (known(this.project, file.name).length) await this.bringLayers(doc, file.name); else { this.layered = { doc, file: file.name }; this.set({ dialog: 'layers', toast: null }); }
  }
  /** Put the layers of a Photoshop file into the film, or take over what the artist changed in it since. */
  async bringLayers(doc: Psd, file: string, o: { how?: 'layers' | 'groups'; into?: string | null } = {}) {
    const b = await bringPsd(doc, { ...o, file, name: file.replace(/\.[^.]+$/, ''), film: () => this.project, update: (label, fn) => this.store.update(label, fn), keep: async (q, sheet) => {
      const c = document.createElement('canvas'); c.width = q.dots.width; c.height = q.dots.height; const x = c.getContext('2d')!, i = x.createImageData(c.width, c.height); i.data.set(q.dots.data); x.putImageData(i, 0, 0); const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')); if (!blob) throw new Error('The picture could not be saved.');
      const a = newAsset({ name: q.name, kind: 'image', mime: 'image/png', size: blob.size, width: c.width, height: c.height, provenance: { origin: 'imported' }, sheet }); await this.putBlob(a.id, blob); await this.media.ensure(a); return a;
    } });
    this.keeper?.poke(); if (b.scene && b.scene !== this.ui.sceneId) this.goScene(b.scene, 0); this.note(told(b, file), b.odd.length ? 'error' : 'info', b.scene ? undefined : { label: 'Undo', run: () => this.store.undo() }); return b;
  }
  /** A recording for a line in another language. */
  addSound(file: File) { return this.keep(file, { name: file.name.replace(/\.[^.]+$/, ''), kind: 'audio', provenance: { origin: 'imported' } }); }
  /** Rules, logo and letters of a brand, from a file that another film saved. */
  async takeBrand(o: { format?: string; brand?: Brand; assets?: { asset: Asset; data: string }[] }) {
    if (o?.format !== '2d-animation-brand' || !o.brand) throw new Error('This is not a brand file.'); const ids = new Map<string, string>();
    for (const x of Array.isArray(o.assets) ? o.assets.slice(0, 50) : []) { const m = /^data:([\w.+/-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(x?.data ?? '')), kind = m && kindOf(m[1], `${x.asset?.name}`); if (!m || (kind !== 'image' && kind !== 'font')) continue; const a = await this.keep(new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] }), { name: String(x.asset.name).slice(0, 200), kind, provenance: { origin: 'imported' } }); ids.set(x.asset.id, a.id); }
    const clean = sanitize({ ...newProject(), brand: { ...o.brand, fonts: (o.brand.fonts ?? []).map((f) => (f.startsWith('font-') ? `font-${ids.get(f.slice(5)) ?? f.slice(5)}` : f)), ...(o.brand.logo && { logo: { ...o.brand.logo, assetId: ids.get(o.brand.logo.assetId) ?? o.brand.logo.assetId } }) } }).brand; if (!clean) throw new Error('This brand file is empty.');
    this.store.update(`Brand: ${clean.name}`, (d) => { d.brand = clean; }); this.note(`The film is held to ${clean.name} now.`);
  }
  /** Take a file from the asset folder into the film. It remembers where it came from, so a new version there can take its place. */
  async takeFile(file: ShelfFile) {
    const kind = kindOfName(file.name); if (!kind) { this.note(`"${file.name}" is not a picture, sound or video.`, 'error'); return; }
    const id = this.keeper && idIn(file.name), had = this.project.assets.find((a) => a.id === id || (a.provenance.file?.path === file.path && a.provenance.file.etag === file.etag)); if (had) { this.placeAsset(had); return; }
    const { blob } = await this.shelf!.get(file.path, file.size); this.placeAsset(await this.keep(new Blob([blob], { type: TYPES[ending(file.name)] }), { name: shownName(file.name).replace(/\.[^.]+$/, ''), kind, provenance: { origin: 'imported', file: { path: file.path, etag: file.etag } } }, this.project.id, file));
  }
  /** Put some material into the asset folder, for other films and other programs. */
  async giveFile(asset: Asset) {
    const stored = await db.get<StoredBlob>('blobs', asset.id); if (!stored) throw new Error('This material is missing on this device.');
    const old = asset.provenance.file, now = old && await this.shelf!.about(old.path).catch(() => null);
    if (now && now.etag === old!.etag) return old!.path;
    const to = await this.shelf!.put(`Assets/${assetFile(asset)}`, stored.blob, true); this.store.update(`Keep ${asset.name} in the asset folder`, (d) => { const a = d.assets.find((x) => x.id === asset.id); if (a) a.provenance.file = to; }); return to.path;
  }
  /** Which files of the asset folder that this film uses have changed there? */
  async lookForNewer() {
    if (this.keeper) { await this.keeper.sync(); return; }
    const from = this.shelf ? this.project.assets.filter((a) => a.provenance.file) : [], found: typeof this.newer = [];
    for (const asset of from) { const file = await this.shelf!.about(asset.provenance.file!.path).catch(() => null); if (file && !file.folder && file.etag !== asset.provenance.file!.etag) found.push({ asset, file }); }
    this.newer = found; this.emit();
  }
  /** Put the new versions wherever the film shows or plays the old ones, as one step. */
  async takeNewer() {
    const swaps: { old: Asset; fresh: Asset }[] = [];
    for (const { asset, file } of this.newer) try {
      const { blob } = await this.shelf!.get(file.path, file.size), kind = kindOfName(file.name); if (kind !== asset.kind) continue; const typed = new Blob([blob], { type: TYPES[ending(file.name)] });
      const fresh = newAsset({ name: asset.name, kind, mime: typed.type, size: typed.size, provenance: { ...asset.provenance, file: { path: file.path, etag: file.etag } }, ...(await measure(typed, kind)) }); await this.putBlob(fresh.id, typed); await this.keeper?.adopt(fresh.id, file); await this.media.ensure(fresh); swaps.push({ old: asset, fresh });
    } catch (e) { this.note(`"${file.name}" could not be updated${e instanceof Error ? `: ${e.message}` : '.'}`, 'error'); }
    if (swaps.length) { this.store.update('Update from the asset folder', (d) => { for (const { old, fresh } of swaps) swapAsset(d, old, fresh); }); this.note(swaps.length === 1 ? `"${swaps[0].fresh.name}" is up to date everywhere.` : `${swaps.length} files are up to date everywhere.`, 'info', { label: 'Undo', run: () => this.store.undo() }); }
    await this.lookForNewer();
  }
  mix: NonNullable<GatewayHost['mix']> = async (p = this.project) => { if (!p.audio.length) return null; await this.media.load(p); return mixdown(p, this.media.sound); };
  review: NonNullable<GatewayHost['review']> = async (o) => {
    const p = this.project; if (this.desk.busy) throw new Error('A review is running already.'); await this.media.load(p); this.stop(); const [{ openFilm }, { reviewForAgent }] = await Promise.all([import('./review/browser.ts'), import('./review/tool.ts')]);
    return reviewForAgent(openFilm(p, this.media, o.to === undefined ? undefined : { from: o.from ?? 0, to: o.to }), { project: o.to === undefined ? p : undefined, look: o.look });
  };
  placeAsset(asset: Asset) {
    if (asset.kind === 'model') { void this.castAsset(asset).catch((e) => this.note(e instanceof Error ? e.message : String(e), 'error')); return; }
    const p = this.project, s = this.scene;
    if (asset.kind === 'audio') {
      const clip = newClip({ name: asset.name, track: 'sfx', sceneId: s.id, start: this.ui.frame, duration: Math.max(1, Math.round((asset.seconds ?? 1) * p.fps)), source: { type: 'asset', assetId: asset.id } });
      this.store.update(`Place ${asset.name}`, (d) => { d.audio.push(clip); }); this.set({ clipId: clip.id, layerId: null, camera: false });
    } else {
      const layer = mediaLayer(p, asset); this.store.update(`Place ${asset.name}`, (d) => { d.scenes.find((x) => x.id === s.id)!.layers.push(layer as never); }); this.select(layer.id);
    }
  }
  /** A line recorded with the microphone. */
  async recordLine(clipId: string, blob: Blob) {
    const clip = this.project.audio.find((c) => c.id === clipId);
    const asset = await this.keep(blob, { name: clip?.name ?? 'Recording', kind: 'audio', provenance: { origin: 'recorded' } });
    if (clip) voiceLine(this.store, clipId, asset, this.media.sound(asset.id));
    return asset;
  }
  mouthFor(assetId: string, text?: string) { const pcm = this.media.sound(assetId); return pcm ? mouthFromAudio(pcm, text, this.project.language) : []; }
  repaint: NonNullable<GatewayHost['repaint']> = async (id, name, painter) => {
    const old = this.project.assets.find((a) => a.id === id), img = this.media.image(id); if (!old || !img) throw new Error(`There is no picture "${id}" on this device.`);
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
    const data = x.getImageData(0, 0, c.width, c.height), part = painter(data) ?? { x: 0, y: 0, width: c.width, height: c.height }; x.putImageData(data, 0, 0);
    const out = document.createElement('canvas'); out.width = part.width; out.height = part.height; out.getContext('2d')!.drawImage(c, -part.x, -part.y);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png')); if (!blob) throw new Error('The picture could not be saved.');
    return this.keep(blob, { name, kind: 'image', provenance: { ...old.provenance } });
  };
  rigging: NonNullable<GatewayHost['rigging']> = {
    model: poseInBrowser, depth: depthInBrowser, face: faceInBrowser,
    pixels: async (id) => { const img = this.media.image(id); if (!img) throw new Error(`There is no picture "${id}" on this device.`); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); },
    pictures: (id, from, to, fps) => this.pictures(id, from, to, fps),
  };
  private async *pictures(id: string, from: number, to: number | undefined, fps: number) { const a = this.project.assets.find((x) => x.id === id), blob = a && await this.material(a); if (!blob) throw new Error(`There is no video "${id}" on this device.`); yield* videoPictures(blob, from, to, fps); }
  match: NonNullable<GatewayHost['match']> = (pair) => new Promise((done, failed) => {
    const w = new Worker(new URL('./engine/between/match-worker.ts', import.meta.url), { type: 'module' }), end = (go: () => void) => { w.terminate(); go(); };
    w.onmessage = (e) => end(() => (e.data.made ? done(e.data.made) : failed(new Error(e.data.error)))); w.onerror = () => end(() => failed(new Error('The drawings could not be matched.'))); w.postMessage(pair);
  });
  vectorize: NonNullable<GatewayHost['vectorize']> = async (id, name, options) => {
    const old = this.project.assets.find((a) => a.id === id), img = this.media.image(id); if (!old || !img) throw new Error(`There is no picture "${id}" on this device.`);
    const { width, height } = img, c = document.createElement('canvas'); c.width = width; c.height = height; const x = c.getContext('2d')!; x.drawImage(img, 0, 0); const { data } = x.getImageData(0, 0, width, height);
    const worker = new Worker(new URL('./engine/vectorize-worker.ts', import.meta.url), { type: 'module' });
    try {
      const made = await new Promise<Vector>((resolve, reject) => { worker.onmessage = (e) => (e.data.made ? resolve(e.data.made) : reject(new Error(e.data.error))); worker.onerror = () => reject(new Error('The picture could not be turned into vectors.')); worker.postMessage({ data, width, height, options }, [data.buffer]); });
      return { ...(await this.keep(new Blob([made.svg], { type: 'image/svg+xml' }), { name, kind: 'image', provenance: { ...old.provenance } })), shapes: made.shapes };
    } finally { worker.terminate(); }
  };
  async assetUri(id: string) {
    const asset = this.project.assets.find((a) => a.id === id), blob = asset ? await this.material(asset) : (await db.get<StoredBlob>('blobs', id))?.blob;
    if (!blob) throw new Error(`There is no material "${id}" on this device.`); const stored = { blob };
    // Picture and video models read pixels only.
    const img = stored.blob.type === 'image/svg+xml' && this.media.image(id);
    if (img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d')!.drawImage(img, 0, 0); return c.toDataURL('image/png'); }
    return blobToDataUri(stored.blob);
  }

  // Editing -----------------------------------------------------------------------------------------------------
  select(layerId: string | null) { this.set({ more: [], pivoting: this.ui.pivoting && layerId === this.ui.layerId, ...(layerId !== this.ui.layerId && { picked: null, sel: null }), layerId, clipId: null, camera: false, fixing: null, weights: null, pins: null, ...(layerId && this.ui.right === 'script' ? { right: 'inspect' as const } : {}) }); }
  /** True while the playhead sits where a scene can be seen whole, and nobody has moved it. Then playing starts from the scene's beginning. */
  private resting = false;
  /** Look at a scene. One whose layers all arrive would be blank on its first frame, so it is shown in the middle. */
  visit(id: string) { const scene = this.project.scenes.find((x) => x.id === id); if (!scene) return; const frame = settled(scene); this.goScene(id, frame); this.resting = frame > 0; }
  goScene(id: string, frame = 0) { this.resting = false; if (id !== this.ui.sceneId) { this.stop(); this.set({ sceneId: id, frame, layerId: null, clipId: null, camera: false }); } else this.seek(frame); }
  seek(frame: number) { this.resting = false; const was = this.ui.playing; if (was) this.stop(); this.set({ frame: Math.max(0, Math.min(Math.round(frame), this.scene.duration - 1)) }); }

  // Playback ----------------------------------------------------------------------------------------------------
  private audio: AudioContext | null = null;
  private playToken = 0;
  /** Film frame shown while the whole film plays. */
  filmFrame = 0;
  async renderAny(film: Project, frame: number, width: number) { const c = document.createElement('canvas'); await this.media.seek(videosAt(film, frame)); await this.drawFilm(c, film, frame, width / film.width); return { data: c.toDataURL('image/jpeg', 0.82).split(',')[1], mimeType: 'image/jpeg' }; }
  /** Draw a moment of any film that shares this one's material, such as an older version of it. */
  async drawFilm(canvas: HTMLCanvasElement, p: Project, frame: number, scale: number) {
    await Promise.all(p.assets.filter((a) => a.kind !== 'audio').map((a) => this.media.ensure(a).catch(() => {})));
    canvas.width = Math.round(p.width * scale); canvas.height = Math.round(p.height * scale); const ctx = canvas.getContext('2d')!; this.media.beginFrame(); renderFilm(ctx, p, frame, this.media, { scale });
  }
  play(mode: 'scene' | 'film' = 'scene') {
    if (this.ui.playing) { this.stop(); return; }
    if (this.resting) this.seek(0);
    const p = this.project, all = spans(p), here = all[this.sceneIndex], atEnd = this.ui.frame >= this.scene.duration - 1;
    const start = mode === 'film' ? here.start + (atEnd && this.sceneIndex === all.length - 1 ? -here.start : this.ui.frame) : here.start + (atEnd ? 0 : this.ui.frame), end = mode === 'film' ? filmLength(p) : here.end, loopFrom = mode === 'film' ? 0 : here.start;
    const token = ++this.playToken, context = (this.audio ??= new AudioContext({ sampleRate: 48000 })), bus = context.createGain();
    bus.connect(context.destination); void context.resume();
    // Without a running audio clock (no sound device) the picture still plays, by the page's own clock.
    const wall = performance.now(), base = context.currentTime, clock = () => (context.state === 'running' && context.currentTime > base ? context.currentTime - base : (performance.now() - wall) / 1000);
    let from = start, began = 0.08, queued = start, queuedAt = 0.08;
    const queue = () => {
      while (token === this.playToken && queuedAt < clock() + 1.2) {
        if (queued >= end) { if (!this.ui.loop) return; queued = loopFrom; }
        const to = Math.min(end, queued + p.fps);
        if (p.audio.length) {
          const pcm = mixdown(this.project, this.media.sound, queued, to), buffer = context.createBuffer(2, pcm.channels[0].length, 48000), node = context.createBufferSource();
          pcm.channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i)); node.buffer = buffer; node.connect(bus); node.start(Math.max(context.currentTime, base + queuedAt));
        }
        queuedAt += (to - queued) / p.fps; queued = to;
      }
    };
    const tick = () => {
      if (token !== this.playToken) { bus.disconnect(); return; }
      queue();
      let f = from + Math.floor((clock() - began) * p.fps);
      if (f >= end) {
        if (!this.ui.loop) { this.stop(); this.show(end - 1, mode); return; }
        began += (end - from) / p.fps; from = loopFrom; f = from + Math.floor((clock() - began) * p.fps);
      }
      this.show(Math.max(start === from ? start : loopFrom, Math.min(f, end - 1)), mode);
      requestAnimationFrame(tick);
    };
    this.set({ playing: mode }); tick();
  }
  private show(filmFrame: number, mode: 'scene' | 'film') {
    const p = this.project, was = this.filmFrame; this.filmFrame = filmFrame;
    if (was === filmFrame && this.ui.playing) return;
    if (mode === 'scene') { const own = spans(p)[this.sceneIndex]; this.set({ frame: Math.max(0, Math.min(filmFrame - own.start, this.scene.duration - 1)) }); return; }
    const at = locate(p, filmFrame); if (!at) return;
    const id = p.scenes[at.index].id; this.set({ sceneId: id, frame: at.local, ...(id !== this.ui.sceneId && { layerId: null, clipId: null, camera: false }) });
  }
  stop() { this.playToken++; if (this.ui.playing) { this.media.follow([], false); this.set({ playing: false }); } }

  /** Draw the stage as the person sees it now. */
  draw(ctx: CanvasRenderingContext2D, port: { width: number; height: number; m: Matrix }, live?: { layerId: string; draw: (ctx: CanvasRenderingContext2D) => void }) {
    if (this.ui.playing) { this.drawPlaying(ctx, port); return; }
    const u = this.ui, p = u.fixing && !u.playing ? asDrawn(this.project, u.fixing) : this.project, index = this.sceneIndex, drawing = this.layer?.content.type === 'drawing' && u.onion && !u.playing;
    this.media.beginFrame();
    const film = spans(p)[index].start + u.frame; this.media.follow(videosAt(p, film), false);
    renderScene(ctx, p, index, u.frame, this.media, { port, live, ignoreCamera: u.showCamera, ...(drawing && { onion: { layerId: this.layer!.id, before: u.before, after: u.after, table: u.table } }) });
    if (p.captions && !u.showCamera) caption(ctx, p, film, port.m);
    const l = this.layer; if (u.weights && l?.content.type === 'puppet') { const order = this.puppetParts(l); if (order) { const [w, h] = l.content.rig.size; ctx.save(); ctx.setTransform(...port.m); ctx.transform(...layerMatrix(p, this.scene, l, u.frame, u.showCamera)); ctx.scale(l.content.width / w, l.content.height / h); ctx.translate(-w / 2, -h / 2); drawWeights(ctx, order, boneNamed(u.weights.bone)); ctx.restore(); } }
  }
  /** Pictures of the film that have been drawn while it played, so that the second time round costs nothing. */
  private reel: { of: unknown[]; pictures: Map<number, ImageBitmap>; held: number } = { of: [], pictures: new Map(), held: 0 };
  /** How many pictures a second really came, while it plays. */
  pace = 0; private ticks: number[] = [];
  private drawPlaying(ctx: CanvasRenderingContext2D, port: { width: number; height: number; m: Matrix }) {
    const u = this.ui, p = this.project, index = this.sceneIndex, whole = u.playing === 'film', film = whole ? this.filmFrame : spans(p)[index].start + u.frame, videos = videosAt(p, film), across = Math.hypot(port.m[0], port.m[1]) * p.width, k = Math.min(across * 0.75, 1600) / p.width, w = Math.max(2, Math.round(p.width * k)), h = Math.max(2, Math.round(p.height * k));
    this.media.beginFrame(); this.media.follow(videos, true); const now = performance.now(); this.ticks = [...this.ticks.filter((t) => now - t < 1000), now]; this.pace = this.ticks.length;
    // The whole film shows how scenes run into each other; a scene by itself does not. So their pictures are kept apart.
    const of = [p, this.media.pictures, w, h, whole], reel = this.reel; if (of.some((x, i) => x !== reel.of[i])) { for (const x of reel.pictures.values()) x.close(); this.reel = { of, pictures: new Map(), held: 0 }; }
    let picture: CanvasImageSource | undefined = this.reel.pictures.get(film);
    if (!picture) {
      const sheet = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h), to = sheet.getContext('2d') as CanvasRenderingContext2D;
      glance.on = true; try { if (whole) renderFilm(to, p, film, this.media, { scale: k }); else { renderScene(to, p, index, u.frame, this.media, { scale: k }); if (p.captions) caption(to, p, film, k); } } finally { glance.on = false; }
      // About half a gigabyte of pictures at most. A film with moving pictures of a camera in it is drawn as it comes.
      if (sheet instanceof OffscreenCanvas && !videos.length && this.reel.held < 5e8) { const kept = sheet.transferToImageBitmap(); this.reel.pictures.set(film, kept); this.reel.held += w * h * 4; picture = kept; } else picture = sheet;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, port.width, port.height); ctx.setTransform(...port.m); ctx.imageSmoothingEnabled = true; ctx.drawImage(picture, 0, 0, p.width, p.height); ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  /** The parts of a puppet as they stand at this moment, in dots of its drawing. */
  puppetParts(l: Layer) {
    const c = l.content; if (c.type !== 'puppet' || c.set) return null; const image = this.media.image(c.assetId); if (!image) return null; const [w, h] = c.rig.size, fps = this.project.fps, own = heldFrame(c, Math.max(0, this.ui.frame - l.start));
    const parts = partsOf(image as object, c.rig, () => { const s = this.media.createCanvas(w, h); s.ctx.drawImage(image, 0, 0, w, h); return s.ctx.getImageData(0, 0, w, h); }); return placed(c, parts, isBusy(this.scene, l, this.ui.frame) ? figureAt(this.project, this.scene, l, this.ui.frame).bones : bonesFor(c, own, fps, this.project.motions ?? []), faceFor(c, own, fps, 0), [1, 0, 0, 1, 0, 0]);
  }
  async renderFrame(index: number, frame: number, width: number): Promise<ToolImage> {
    const p = this.project, scale = width / p.width;
    if (!this.frameHost) { const canvas = document.createElement('canvas'); this.frameHost = { canvas, ctx: canvas.getContext('2d')! }; }
    const { canvas, ctx } = this.frameHost; canvas.width = Math.round(width); canvas.height = Math.round(p.height * scale);
    this.media.beginFrame(); renderScene(ctx, p, index, frame, this.media, { scale });
    return { data: canvas.toDataURL('image/jpeg', 0.8).split(',')[1], mimeType: 'image/jpeg' };
  }

  // mm-gateway --------------------------------------------------------------------------------------------------
  gateway() { return this.gatewayState.status === 'on' ? this.client : null; }
  get gatewayAddress() { return this.settings.gatewayUrl || (this.companion?.gateway ? '/gateway' : ''); }
  async connectGateway() {
    const url = this.gatewayAddress;
    if (!url) { this.client = null; this.gatewayState = { status: 'off', detail: '', models: [], voices: [] }; this.emit(); return; }
    const client = new GatewayClient({ baseUrl: url, key: this.settings.gatewayKey || undefined, mediaRelay: url === '/gateway' ? '/studio/media' : undefined });
    this.gatewayState = { ...this.gatewayState, status: 'checking', detail: '' }; this.emit();
    try {
      await client.health(AbortSignal.timeout(8000));
      const [models, voices] = await Promise.all([client.models(), client.voices().catch(() => [])]);
      this.client = client; this.gatewayState = { status: 'on', detail: models.some((m) => m.modality !== 'transcription') ? '' : 'Connected, but no provider is set up in it yet. Add one in its console (/admin/).', models, voices };
    } catch (error) {
      this.client = null; this.gatewayState = { status: 'unreachable', detail: error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'mm-gateway did not answer.', models: [], voices: [] };
    }
    this.emit();
  }

  // Agents ------------------------------------------------------------------------------------------------------
  private approve = (a: Approval) => new Promise<boolean>((resolve) => {
    if (!this.settings.askBeforeSpending && !a.title.includes(': ')) { resolve(true); return; }
    const item = { ...a, answer: (ok: boolean) => { this.approvals = this.approvals.filter((x) => x !== item); this.emit(); resolve(ok); } };
    this.approvals = [...this.approvals, item]; if (this.ui.right !== 'crew') this.set({ right: 'crew' }); else this.emit();
  });
  private estimate = async (tool: string, args: Record<string, unknown>) => {
    const client = this.gateway(), kind = ({ generate_image: 'image', generate_video: 'video', generate_music: 'music', generate_speech: 'audio' } as Record<string, Modality | undefined>)[tool];
    if (!client || !kind) return undefined;
    const text = String(args.prompt ?? this.project.audio.find((c) => c.id === args.line)?.text ?? 'x');
    const e = await client.estimate(kind, { input: [{ type: 'text', text }], ...(typeof args.model === 'string' && { model: args.model }), parameters: kind === 'video' && typeof args.seconds === 'number' ? { duration_seconds: args.seconds } : {} });
    return e.estimated_cost == null ? 'price unknown' : `about $${e.estimated_cost.toFixed(e.estimated_cost < 0.1 ? 3 : 2)}`;
  };
  async crew(): Promise<Team> {
    const brain = await connect(this.settings.brain);
    if (!this.team) this.team = new Team({ brain, host: this, tools: [...allTools, ...this.connections.flatMap((c) => c.tools)], approve: this.approve, estimate: this.estimate, onChange: () => this.emit() });
    return this.team;
  }
  /** Start the crew afresh after the model or the tools change. */
  resetCrew() { if (this.team?.busy) this.team.stop(); this.team = null; this.approvals.forEach((a) => a.answer(false)); this.emit(); }

  // MCP ---------------------------------------------------------------------------------------------------------
  private onCall = (call: Call, ok: boolean) => { this.calls = [{ at: Date.now(), name: call.name, ok }, ...this.calls].slice(0, 30); this.emit(); };
  private allowCall = (call: Call) => this.approve({ id: Date.now(), who: 'director', title: allTools.find((t) => t.name === call.name)?.title ?? call.name, args: (call.args ?? {}) as Record<string, unknown> });
  connectMcpClients() {
    this.stopBridge?.(); this.stopBridge = null; this.bridge = 'off';
    if (!this.settings.mcpOn) { this.emit(); return; }
    const web = registerWebMcp(this, this.allowCall, this.onCall); this.webmcp = !!web;
    const stop = this.companion ? startBridge(this, (s) => { this.bridge = s; this.emit(); }, this.allowCall, this.onCall) : null;
    this.stopBridge = () => { web?.(); stop?.(); this.webmcp = false; };
    this.emit();
  }
  /** Connect to the other MCP servers whose tools the agents may use. */
  async connectServers() {
    await Promise.all(this.connections.map((c) => c.close().catch(() => {}))); this.connections = []; this.mcpStatus.clear();
    const given: McpServerSettings[] = (this.companion?.mcpServers ?? []).map((name) => ({ id: name, name, url: `/mcp-out/${encodeURIComponent(name)}`, enabled: true }));
    await Promise.all([...given, ...this.settings.mcpServers.filter((s) => s.enabled && s.url)].map(async (s) => {
      this.mcpStatus.set(s.id, 'Connecting…');
      try { const c = await connectMcp(s); this.connections.push(c); this.mcpStatus.set(s.id, `${c.tools.length} tools`); }
      catch (error) { this.mcpStatus.set(s.id, `Could not connect: ${error instanceof Error ? error.message.slice(0, 120) : 'no answer'}`); }
    }));
    this.resetCrew();
  }
}

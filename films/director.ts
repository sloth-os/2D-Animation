import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Headless } from '../server/headless.ts';
import { newProject } from '../src/engine/defaults.ts';
import type { Action, Expression } from '../src/engine/types.ts';
import { voiceLine } from '../src/gateway/place.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

/**
 * Directs a film with the studio's own tools, the ones the editor, the AI crew and MCP clients use. Generated pictures,
 * voices and music are kept in a folder with a manifest, so a film is built again without paying for them twice.
 */
export interface Made { file: string; mime: string; hash: string; kind: string; model?: string; cost_usd?: number; asked: string }
type Args = Record<string, unknown>;
/** Dollars for a second of 720p video, where the gateway does not know a price: about what the provider lists. */
const PER_SECOND: Record<string, number> = { 'gemini-omni-1.1-flash': 0.102, 'gemini-omni-1.1-flash-preview': 0.102 };

export class Director {
  h: Headless; dir: string; manifest: Record<string, Made> = {}; generate: boolean; missing: string[] = []; failed: string[] = [];
  private broken: Record<string, number> = {}; spent = 0; budget: number;
  /** One image model for every drawing of the film. Without it the gateway's own choice may help out. */
  pictures?: string;
  /** Music models to try last, whose price the gateway does not know. */
  tunes: string[] = [];
  /** A higher number here makes a piece once more. */
  takes: Record<string, number> = {};
  private ids = new Map<string, string>(); private over = false;
  private constructor(h: Headless, dir: string, generate: boolean, budget: number) {
    this.h = h; this.dir = dir; this.generate = generate; this.budget = budget; mkdirSync(dir, { recursive: true });
    if (existsSync(join(dir, 'manifest.json'))) this.manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  }
  /** A film always starts empty: what the script says is what is in it. */
  static async open(file: string, dir: string, o: { gateway?: { url: string; key: string }; generate?: boolean; budget?: number; pictures?: string } = {}) {
    const h = await Headless.open(file, o.gateway); h.store.load(newProject()); h.material = new Map();
    const d = new Director(h, dir, !!o.generate, o.budget ?? 1); d.pictures = o.pictures || undefined; return d;
  }
  do = async (name: string, args: Args = {}): Promise<any> => {
    const r = await runTool(allTools, name, args, this.h);
    if (r.isError) throw new Error(`${name} ${JSON.stringify(args).slice(0, 200)}: ${r.text}`);
    return JSON.parse(r.text);
  };

  /** Material by name: from the folder, or made through the studio's gateway tool when it is not there yet. */
  private async material(key: string, kind: 'image' | 'audio', tool: string, args: Args, asked: string): Promise<{ id: string; fresh: boolean } | null> {
    const same = { ...args, line: undefined, references: undefined }, hash = createHash('sha256').update(JSON.stringify([tool, same, kind === 'image' ? this.h.store.project.style : '', ...(this.takes[key] ? [this.takes[key]] : [])])).digest('hex').slice(0, 12), old = this.manifest[key];
    if (old && existsSync(join(this.dir, old.file)) && (old.hash === hash || !this.generate)) {
      if (old.hash !== hash) this.missing.push(`${key} (changed since it was made)`);
      const asset = await this.h.add(new Uint8Array(readFileSync(join(this.dir, old.file))), { name: key, kind, mime: old.mime, provenance: { origin: 'gateway', prompt: old.asked, model: old.model, costUsd: old.cost_usd } });
      return { id: asset.id, fresh: false };
    }
    if (!this.generate) { this.missing.push(key); return null; }
    if (this.spent >= this.budget) { if (!this.over) console.log(`The budget of $${this.budget} is used up, so nothing more is made.`); this.over = true; this.missing.push(key); return null; }
    // One piece that fails must not lose the others, which are paid for: it is made on the next run.
    const { text: _text, max_cost_usd, ...rest } = args, what = tool.replace('generate_', ''), named = what === 'image' && this.pictures ? [this.pictures] : [...new Set(Object.entries(process.env).filter(([k]) => ({ image: /_IMAGE_MODEL$/, music: /_MUSIC_MODEL$/, speech: /_(AUDIO|TTS)_MODEL$/ })[what]?.test(k)).map(([, v]) => v!).filter(Boolean))].slice(0, 3);
    if ((this.broken[what] ?? 0) >= (what === 'image' ? 8 : 3)) { this.failed.push(key); this.missing.push(key); return null; }
    let r: any = null; const why: string[] = [];
    // The models the environment names, then whatever the gateway chooses. A line of speech costs less than a cent, so its price may be unknown.
    for (const o of [...named.map((model) => ({ model, max_cost_usd })), ...(what === 'image' ? named.slice(0, 1).flatMap((model) => [{ model, max_cost_usd, after: 6 }, { model, max_cost_usd, after: 20 }]) : []), ...(what === 'image' && this.pictures ? [] : [{ max_cost_usd }]), ...(what === 'music' ? this.tunes.map((model) => ({ model })) : []), ...(what === 'speech' ? [...named.map((model) => ({ model })), {}] : [])]) {
      // Many drawings at once can be more than a provider takes in a minute, so a picture gets a second and a third chance.
      const { after, ...how } = o as Args & { after?: number }; if (after) await new Promise((ok) => setTimeout(ok, after * 1000));
      try { const x = await this.do(tool, { ...rest, ...how, wait_seconds: 300 }); if (x.state !== 'done') throw new Error('it is still being made'); r = x; break; } catch (e) { why.push(`${(o as Args).model ?? 'any model'}: ${(e as Error).message.split(': ').slice(-2).join(': ').slice(-200)}`); }
    }
    if (!r) { this.broken[what] = (this.broken[what] ?? 0) + 1; this.failed.push(key); this.missing.push(key); console.log(`${key} failed. ${why.join(' | ')}`); return null; }
    this.broken[what] = 0;
    const id = r.made[0].asset as string, asset = this.h.store.project.assets.find((a) => a.id === id)!; let bytes = this.h.material.get(id)!, mime = asset.mime;
    this.spent += r.cost_usd ?? 0; console.log(`${key}: ${r.model}, $${r.cost_usd ?? '?'}, ${asset.width ? `${asset.width}x${asset.height}` : `${asset.seconds?.toFixed(1)} s`}, ${mime}, ${bytes.length >> 10} KB`);
    if (kind === 'image') { const { createCanvas, loadImage } = await import('@napi-rs/canvas'), img = await loadImage(Buffer.from(bytes)), c = createCanvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); bytes = c.toBuffer('image/webp', 90); mime = 'image/webp'; }
    const file = `${key}.${mime.includes('mpeg') ? 'mp3' : mime.split('/')[1].replace(/^x-|;.*$/g, '')}`;
    writeFileSync(join(this.dir, file), bytes);
    this.manifest[key] = { file, mime, hash, kind, model: r.model, cost_usd: r.cost_usd, asked }; writeFileSync(join(this.dir, 'manifest.json'), `${JSON.stringify(this.manifest, null, 1)}\n`);
    return { id, fresh: true };
  }
  /** A painted set, shared by the scenes that play in it. `like` keeps it the same place as another set. */
  async set(key: string, prompt: string, like?: string | string[], full = false) {
    const known = this.ids.get(key); if (known) return known;
    const ref = [like ?? []].flat().map((k) => this.ids.get(k)).filter((x): x is string => !!x), made = await this.material(key, 'image', 'generate_image', { prompt, name: key, ...(full && this.pictures ? { width: this.h.store.project.width, height: this.h.store.project.height, watermark: false } : { width: 1344, height: 768 }), ...(ref.length && { references: ref }), /* A picture for a wide view is larger, and costs a little more. */ max_cost_usd: full && this.h.store.project.width * this.h.store.project.height > 2.6e6 ? 0.1 : 0.08 }, prompt);
    if (made) this.ids.set(key, made.id);
    return made?.id ?? null;
  }
  /** A picture that was put together here, to be used as a reference. It is not kept in the folder. */
  async lend(key: string, bytes: Uint8Array) { const a = await this.h.add(new Uint8Array(bytes), { name: key, kind: 'image', mime: 'image/webp', provenance: { origin: 'rendered' } }); this.ids.set(key, a.id); return a.id; }
  /** Whether a piece lies in the folder, whatever it was asked with. */
  has(key: string) { const m = this.manifest[key]; return !!m && existsSync(join(this.dir, m.file)); }
  /** Takes a picture from the folder as it is, also when its words have changed since. */
  async keep(key: string) {
    const known = this.ids.get(key), m = this.manifest[key]; if (known) return known;
    const a = await this.h.add(new Uint8Array(readFileSync(join(this.dir, m.file))), { name: key, kind: 'image', mime: m.mime, provenance: { origin: 'gateway', prompt: m.asked, model: m.model, costUsd: m.cost_usd } }); this.ids.set(key, a.id); return a.id;
  }
  /** The asset of a picture made earlier by `set`, or nothing when it is missing. */
  known(key: string) { return this.ids.get(key) ?? null; }
  /** One drawing with a soft round spot of another laid over it, so that only a mouth changes and no line around it moves. */
  async patch(base: string, over: string, o: { x: number; y: number; rx: number; ry: number; zoom?: number; dx?: number; dy?: number }) {
    const [a, b] = [this.ids.get(base), this.ids.get(over)]; if (!a || !b) return a ?? b ?? null;
    const { createCanvas, loadImage } = await import('@napi-rs/canvas'), [p, q] = await Promise.all([a, b].map((id) => loadImage(Buffer.from(this.h.material.get(id)!)))), spot = createCanvas(p.width, p.height), s = spot.getContext('2d'), z = o.zoom ?? 1;
    s.drawImage(q, o.x + (o.dx ?? 0) - o.x * z, o.y + (o.dy ?? 0) - o.y * z, q.width * z, q.height * z);
    s.globalCompositeOperation = 'destination-in'; s.translate(o.x, o.y); s.scale(o.rx, o.ry); const g = s.createRadialGradient(0, 0, 0, 0, 0, 1.12); g.addColorStop(0.8, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = g; s.beginPath(); s.arc(0, 0, 1.2, 0, Math.PI * 2); s.fill();
    // What lies outside the circle has to go too.
    const all = createCanvas(p.width, p.height), c = all.getContext('2d'); c.drawImage(p, 0, 0); c.drawImage(spot, 0, 0);
    return (await this.h.add(new Uint8Array(all.toBuffer('image/webp', 92)), { name: `${base}, mouth closed`, kind: 'image', mime: 'image/webp', provenance: { origin: 'rendered' } })).id;
  }
  /** Where a piece of this film's material lies on the disk. */
  fileOf(id: string) { const key = [...this.ids].find(([, v]) => v === id)?.[0]; if (!key || !this.manifest[key]) throw new Error(`"${id}" is not in the folder.`); return join(this.dir, this.manifest[key].file); }
  /** A moving shot. It starts from a picture, or follows pictures that show who and what is in it. Only one try: every try is paid for. */
  async clip(key: string, prompt: string, seconds: number, o: { from?: string; to?: string; like?: string[]; model?: string } = {}) {
    const known = this.ids.get(key); if (known) return known;
    const id = (k?: string) => (k ? this.ids.get(k) : undefined), model = o.model ?? 'gemini-omni-1.1-flash', needs = [o.from, o.to, ...(o.like ?? [])].filter((k): k is string => !!k);
    const hash = createHash('sha256').update(JSON.stringify([prompt, seconds, o, this.h.store.project.style])).digest('hex').slice(0, 12), old = this.manifest[key], file = `${key}.mp4`;
    if (old && existsSync(join(this.dir, old.file)) && (old.hash === hash || !this.generate)) {
      if (old.hash !== hash) this.missing.push(`${key} (changed since it was made)`);
      const asset = await this.h.add(new Uint8Array(readFileSync(join(this.dir, old.file))), { name: key, kind: 'video', mime: old.mime, provenance: { origin: 'gateway', prompt: old.asked, model: old.model, costUsd: old.cost_usd } }); this.ids.set(key, asset.id); return asset.id;
    }
    const cost = Math.round(seconds * (PER_SECOND[model] ?? 0.2) * 1000) / 1000;
    if (!this.generate || needs.some((k) => !id(k))) { this.missing.push(key); return null; }
    if (this.spent + cost > this.budget) { console.log(`${key} was not made: it would cost about $${cost}, and $${this.spent.toFixed(2)} of $${this.budget} is spent.`); this.missing.push(key); return null; }
    try {
      const r = await this.do('generate_video', { prompt, name: key, seconds, model, width: 1280, height: 720, ...(o.from && { first_frame: id(o.from) }), ...(o.to && { last_frame: id(o.to) }), ...(o.like && { references: o.like.map((k) => id(k)!) }), wait_seconds: 900 });
      if (r.state !== 'done') throw new Error('it is still being made');
      const asset = this.h.store.project.assets.find((a) => a.id === r.made[0].asset)!, paid = r.cost_usd ?? cost, bytes = this.h.material.get(asset.id)!; this.spent += paid; this.ids.set(key, asset.id);
      writeFileSync(join(this.dir, file), bytes); this.manifest[key] = { file, mime: asset.mime, hash, kind: 'video', model: r.model, cost_usd: paid, asked: prompt }; writeFileSync(join(this.dir, 'manifest.json'), `${JSON.stringify(this.manifest, null, 1)}\n`);
      console.log(`${key}: ${r.model}, about $${paid}, ${asset.width}x${asset.height}, ${asset.seconds?.toFixed(1)} s, ${bytes.length >> 10} KB`); return asset.id;
      // A failed try is counted as paid, so that the limit holds whatever the provider charges for it.
    } catch (e) { this.spent += cost; this.failed.push(key); this.missing.push(key); console.log(`${key} failed. ${(e as Error).message.slice(-400)}`); return null; }
  }
  async music(key: string, prompt: string, seconds: number) {
    const made = await this.material(key, 'audio', 'generate_music', { prompt, name: key, seconds, max_cost_usd: 0.2 }, prompt); if (!made) return null;
    // The tool lays new music under the film at once; here every piece has its own place.
    for (const c of this.h.store.project.audio.filter((x) => x.source.type === 'asset' && x.source.assetId === made.id)) await this.do('delete_sound', { sound: c.id });
    return made.id;
  }
  async voice(key: string, line: string, args: Args, text: string) {
    const made = await this.material(key, 'audio', 'generate_speech', { ...args, text, line, max_cost_usd: 0.05 }, text);
    if (made && !made.fresh) voiceLine(this.h.store, line, this.h.store.project.assets.find((a) => a.id === made.id)!, this.h.sound(made.id));
  }
}

export interface Cue { action?: Action; expression?: Expression; move_to_x?: number; move_to_y?: number; move_seconds?: number; facing?: 'left' | 'right' }
export interface Voice { voice: string; speed?: number; volume?: number }

/** One scene, written in story order: every line starts when the one before it ends, and cues hang on the lines. */
export class Scene {
  d: Director; name: string; now: number; voices: Record<string, Voice>; prefix: string;
  private cues = new Map<string, ({ at: number } & Cue)[]>();
  private lines = 0;
  constructor(d: Director, name: string, voices: Record<string, Voice>, now: number, prefix: string) { this.d = d; this.name = name; this.voices = voices; this.now = now; this.prefix = prefix; }
  do = (tool: string, args: Args = {}) => this.d.do(tool, { scene: this.name, ...args });
  wait(seconds: number) { this.now += seconds; return this.now; }
  cue(who: string, at: number, cue: Cue) { const l = this.cues.get(who) ?? []; l.push({ at: Math.max(0, Math.round(at * 100) / 100), ...cue }); this.cues.set(who, l); }
  /** Someone speaks (or the narrator). They gesture while they talk unless told otherwise. */
  async say(who: string, text: string, o: { gap?: number; act?: Action | null; then?: Action; expression?: Expression; at?: number; how?: string } = {}) {
    const narrator = who === 'Narrator', v = this.voices[who], at = o.at ?? this.now, r = await this.do('add_dialogue', { text, at: Math.round(at * 100) / 100, ...(!narrator && { character: who }) });
    const key = `${this.prefix}-${String(++this.lines).padStart(2, '0')}-${who.toLowerCase()}`;
    await this.d.voice(key, r.sound, { voice: v.voice, ...(v.speed && { speed: v.speed }), ...(o.how && { instructions: o.how }) }, text);
    const p = this.d.h.store.project, clip = p.audio.find((c) => c.id === r.sound)!, to = at + clip.duration / p.fps;
    if (v.volume) await this.d.do('update_sound', { sound: r.sound, volume: v.volume });
    if (!narrator && o.act !== null) { this.cue(who, at, { action: o.act ?? 'talk', ...(o.expression && { expression: o.expression }) }); this.cue(who, to, { action: o.then ?? 'idle' }); } else if (!narrator && o.expression) this.cue(who, at, { expression: o.expression });
    this.now = Math.max(this.now, to + (o.gap ?? 0.35)); return { from: at, to };
  }
  async sound(effect: string, at = this.now, o: Args = {}) { return this.do('add_sound', { effect, at: Math.round(Math.max(0, at) * 100) / 100, ...o }); }
  /** Give everyone their cues, and end the scene. */
  async end(tail = 0.6) {
    await this.do('update_scene', { seconds: Math.round((this.now + tail) * 100) / 100 });
    for (const [character, cues] of this.cues) {
      cues.sort((a, b) => a.at - b.at); const one: typeof cues = [];
      for (const c of cues) { const last = one.at(-1); if (last && Math.abs(last.at - c.at) < 0.02) Object.assign(last, c); else one.push({ ...c }); }
      await this.do('direct_character', { character, cues: one });
    }
  }
}

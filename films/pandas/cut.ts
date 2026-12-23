import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Director } from '../director.ts';

type Args = Record<string, unknown>;
const r2 = (n: number) => Math.round(n * 1000) / 1000;

/** One shot on screen: a stretch of a generated clip or a painting, timed by hand, with what a blow does to the picture. */
export class Cut {
  d: Director; name: string; seconds: number;
  constructor(d: Director, name: string, seconds: number) { this.d = d; this.name = name; this.seconds = seconds; }
  do = (tool: string, args: Args = {}) => this.d.do(tool, { scene: this.name, ...args });
  static async open(d: Director, name: string, seconds: number, o: { note?: string; background?: string; transition?: string; transition_seconds?: number } = {}) {
    // The first scene of a new film is empty and takes the first shot.
    const first = d.h.store.project.scenes.length === 1 && !d.h.store.project.scenes[0].layers.length;
    if (first) await d.do('update_scene', { scene: 1, name, seconds, background: '#07060b', ...o }); else await d.do('add_scene', { name, seconds, background: '#07060b', ...o });
    return new Cut(d, name, seconds);
  }
  /** A clip, a little larger than the picture so that a shaken camera never finds its edge. `keys` are [film second, clip second, ease]. */
  async clip(asset: string | null, keys: [number, number, string?][], o: { hold?: number; scale?: number; x?: number; y?: number; name?: string; volume?: number } = {}) {
    if (!asset) { await this.do('add_prop', { kind: 'rush', name: 'Stand-in' }); return; }
    const name = o.name ?? 'Shot'; await this.do('add_media', { asset, name, fill_picture: true, scale: o.scale ?? 1.06, ...(o.x != null && { x: o.x }), ...(o.y != null && { y: o.y }) });
    await this.do('time_video', { layer: name, keys: keys.map(([at, shows, ease]) => ({ at, shows, ...(ease && { ease }) })), hold: o.hold ?? 2 });
    if (o.volume !== 0) await this.own(asset, keys, o.volume ?? 0.8);
  }
  /** The noises that came with the clip, cut to the same timing: silent while the picture stands still or crawls. */
  private async own(asset: string, keys: [number, number, string?][], volume: number) {
    const parts = keys.slice(1).map(([to, b], i) => ({ from: keys[i][0], to, a: keys[i][1], b })).filter((p) => p.to - p.from > 0.06 && (p.b - p.a) / (p.to - p.from) > 0.5 && (p.b - p.a) / (p.to - p.from) < 2.2);
    if (!parts.length) return;
    const chain = parts.map((p, i) => `[0:a]atrim=${p.a}:${p.b},asetpts=PTS-STARTPTS,atempo=${((p.b - p.a) / (p.to - p.from)).toFixed(4)},afade=t=in:d=0.012,afade=t=out:st=${Math.max(0, p.to - p.from - 0.05).toFixed(3)}:d=0.05,adelay=${Math.round(p.from * 1000)}:all=1[p${i}]`), all = `${parts.map((_, i) => `[p${i}]`).join('')}amix=inputs=${parts.length}:normalize=0:duration=longest[out]`;
    const file = this.d.fileOf(asset), r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-filter_complex', [...chain, all].join(';'), '-map', '[out]', '-ar', '48000', '-f', 'mp3', '-b:a', '192k', 'pipe:1'], { maxBuffer: 1 << 26 });
    if (r.status !== 0 || !r.stdout.length) return console.log(`${this.name}: the clip has no sound of its own.`);
    const name = `${this.name} ${createHash('sha1').update(chain.join()).digest('hex').slice(0, 6)}`, made = await this.d.h.add(new Uint8Array(r.stdout), { name, kind: 'audio', mime: 'audio/mpeg', provenance: { origin: 'rendered' } });
    await this.do('add_sound', { asset: made.id, track: 'sfx', at: 0, volume });
  }
  /** A painting with a camera move: [x, y, zoom] from and to. */
  async still(asset: string | null, from: [number, number, number], to: [number, number, number], ease = 'linear') {
    if (!asset) await this.do('add_prop', { kind: 'night', name: 'Stand-in' }); else await this.do('add_media', { asset, name: 'Shot', fill_picture: true, scale: 1.04 });
    await this.do('animate', { layer: 'camera', keys: [{ at: 0, x: from[0], y: from[1], zoom: from[2], ease }, { at: this.seconds, x: to[0], y: to[1], zoom: to[2] }] });
  }
  /** Drawings one after another: `seq` says which drawing takes over when. The camera goes through `cam`: [second, x, y, zoom, ease]. */
  async drawn(assets: (string | null)[], seq: [number, number][], o: { cam?: [number, number, number, number, string?][]; blur?: number; name?: string; scale?: number } = {}) {
    const have = seq.filter(([t, k]) => assets[k] && t < this.seconds), name = o.name ?? 'Drawings';
    if (!have.length) await this.do('add_prop', { kind: 'rush', name: 'Stand-in' });
    else { await this.do('add_media', { asset: assets[have[0][1]]!, name, fill_picture: true, scale: o.scale ?? 1.1, motion_blur: o.blur ?? 0.5 }); if (have.length > 1) await this.do('set_poses', { layer: name, poses: have.map(([at, k]) => ({ at: r2(at), asset: assets[k]! })) }); }
    // The camera never looks past the edge of a drawing, however the shot is framed.
    const wide = o.scale ?? 1.1, inside = (v: number, half: number, zoom: number) => { const room = Math.max(0, half * wide - half / zoom - 6); return r2(Math.min(half + room, Math.max(half - room, v))); };
    if (o.cam) await this.do('animate', { layer: 'camera', keys: o.cam.map(([at, x, y, zoom, ease]) => ({ at: r2(Math.min(at, this.seconds)), x: inside(x, 960, zoom), y: inside(y, 540, zoom), zoom, ease: ease ?? 'linear' })) });
  }
  /** A spoken line. Gives back when the mouth is open, as a sequence of two drawings. */
  async say(key: string, text: string, at: number, voice: { voice: string; speed?: number; volume?: number }, shut = 0, open = 1): Promise<{ to: number; lips: [number, number][] }> {
    const r = await this.do('add_dialogue', { text, at }); await this.d.voice(key, r.sound, { voice: voice.voice, ...(voice.speed && { speed: voice.speed }) }, text);
    const p = this.d.h.store.project, clip = p.audio.find((c) => c.id === r.sound)!, seconds = clip.duration / p.fps, lips: [number, number][] = [[0, shut]]; if (voice.volume) await this.d.do('update_sound', { sound: r.sound, volume: voice.volume });
    // A drawn mouth has two positions here and moves on threes, as in most drawn talk.
    for (let t = 0; t < seconds; t += 3 / p.fps) { const m = clip.mouth.filter((q) => q.t <= t + 0.02).at(-1), k = (m?.open ?? 0) > 0.3 ? open : shut; if (k !== lips.at(-1)![1]) lips.push([at + t, k]); }
    if (lips.at(-1)![1] !== shut) lips.push([at + seconds, shut]); this.seconds = p.scenes.find((s) => s.name === this.name)!.duration / p.fps; return { to: at + seconds, lips };
  }
  shaken: number[] = [];
  async shake(at: number, strength: number, seconds = 0.45) { this.shaken.push(at); await this.do('animate', { layer: 'camera', replace: false, keys: [...(at > 0.05 ? [{ at: r2(at - 1 / 24), shake: 0, ease: 'hold' }] : []), { at: r2(at), shake: strength, ease: 'out' }, { at: r2(Math.min(this.seconds, at + seconds)), shake: 0 }] }); }
  /** The drawn-up effects are far louder than what comes with a clip, a boom above all. */
  async sound(effect: string, at: number, o: Args & { volume?: number } = {}) { await this.do('add_sound', { effect, at: r2(Math.max(0, at)), ...o, volume: r2((o.volume ?? 0.9) * (effect === 'boom' ? 0.42 : effect === 'rumble' ? 0.5 : 0.7)) }); }
  /** Drawings of this kind carry most of the light themselves, so the effects over them stay thin. */
  async fx(kind: string, at: number, seconds: number, o: Args = {}) { const end = r2(at + seconds), thin = ({ focus_lines: 0.55, shockwave: 0.5, dust: 0.45, impact: 0.8 } as Record<string, number>)[kind] ?? 1; await this.do('add_prop', { kind, start: r2(at), ...(end < this.seconds && { end }), ...o, ...(thin < 1 && { opacity: r2(((o.opacity as number) ?? 1) * thin) }) }); }
  /** A blow: two frames of ink, sparks, a star when the clip has none, a thrown camera, and a sound. */
  async hit(at: number, x: number, y: number, o: { size?: number; ink?: string[] | null; shake?: number; sound?: string | null; volume?: number; star?: boolean; ring?: boolean } = {}) {
    const size = o.size ?? 900, f = 1 / 24;
    if (o.star) await this.fx('impact', at, 0.34, { x, y, width: size, height: size });
    await this.fx('sparks', at, 0.8, { x, y, width: size * 1.3, height: size * 1.3 });
    if (o.ring) await this.fx('shockwave', at, 0.75, { x, y, width: size * 1.7, height: size * 1.7 });
    if (o.ink !== null) { await this.fx('impact_frame', at, 2 * f, { colors: o.ink ?? ['#0b0a10', '#ffffff', ''] }); await this.fx('negative', at + 2 * f, f); }
    await this.shake(at, o.shake ?? 26); if (o.sound !== null) await this.sound(o.sound ?? 'punch', at, { volume: o.volume ?? 0.9 });
  }
}

import { filmLength } from '../engine/film.ts';
import { brandFaults } from '../engine/brand.ts';
import { mixRaw, type AudioLookup } from '../engine/mix.ts';
import type { Pcm, Project } from '../engine/types.ts';
import { cutOf, soundsOf, toEdl, toOtio, toXml } from './cut.ts';
import { captionFaults, cues, toImsc, toScc, toSrt, toVtt, type CaptionKindText, type Cue } from './captions.ts';
import type { CaptionKind, Destination, Pictures } from './destinations.ts';
import { leaderSeconds, popAt, type Leader } from './leader.ts';
import { holdings, machineShare, markFor, rightsPage, rightsTable } from './rights.ts';
import type { Resources } from '../engine/render.ts';
import { plates } from '../psd/film.ts';
import { rows } from '../notes/shots.ts';
import { cueSheet, page, type Check, type DeliveryRecord } from './papers.ts';
import { master, slowed, stem, stems, toBroadcastWav, withLeader } from './sound.ts';
import { oneHour, perSecond, rateName, rateOf, toTimecode, type Rate } from './timecode.ts';

/** One film file to be made: the drawing is shared, the encoding belongs to the place it runs in. */
export interface PictureJob {
  name: string; project: Project; /** One scene by itself, with nothing of its neighbours, or the whole film. */ scene?: number; /** One layer of that scene by itself. */ only?: string; pictures: Pictures; rate: Rate; width: number; height: number;
  /** The number of the file's first picture on the clock. */
  start: number; leader: Leader; slate: { title: string; facts: [string, string][] }; clear: boolean;
  /** Laid at the end of the file: what machines made, for other machines to read. */
  mark: Uint8Array;
  /** The sound tracks inside the file, each as long as its pictures. */
  tracks: { name: string; pcm: Pcm }[];
}
/** What a place that delivers can do: hear the material, write a file, and turn drawn pictures into a film file. */
export interface Workshop {
  sound: AudioLookup;
  put(name: string, bytes: Uint8Array): Promise<void>;
  picture(job: PictureJob, progress: (done: number, total: number) => void): Promise<void>;
  /** A moment of a scene as a layered Photoshop file. */
  layered?(p: Project, scene: number, frame: number, height: number): Promise<Uint8Array>;
  /** Pictures and fonts, for the outlines of letters that fall. */
  media?: Resources;
  progress?: (what: string, done: number, total: number) => void;
  signal?: AbortSignal;
}
export interface Order { to: Destination; height?: number; when?: Date; /** Leave parts out: names of stems, "stems", "textless", "captions", "papers". */ without?: string[]; /** What no destination asks for by itself: "psd", a layered Photoshop file of every shot, and "layers", every layer as a film of its own. */ with?: string[] }

/** The film with nothing written on it, for other languages: titles gone, captions off. */
export const textless = (p: Project): Project => ({ ...(p.framing ? { framing: { ...p.framing, master: textless(p.framing.master) } } : {}), ...without(p) });
const without = (p: Project): Omit<Project, 'framing'> => ({ ...(({ framing: _f, ...rest }) => rest)(p), captions: false, scenes: p.scenes.map((s) => ({ ...s, layers: s.layers.filter((l) => l.content.type !== 'text') })) });
/** Layers whose words stay in a textless copy, because they are part of a drawing or a chart. */
export const wordy = (p: Project) => p.scenes.flatMap((s) => s.layers.filter((l) => l.visible && ['chart', 'plot', 'diagram', 'code', 'screen'].includes(l.content.type)).map((l) => `${l.name} in ${s.name}`));

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'film';
export function fileBase(p: Project): string { const j = p.job; return [plain(j?.code || p.name), j?.code ? plain(p.name) : '', plain(j?.version || 'v1'), plain(p.language || 'en'), p.framing ? plain(p.framing.view.name) : ''].filter(Boolean).join('_'); }
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
export const captionText = (kind: CaptionKind, list: Cue[], r: Rate, p: Project): CaptionKindText => {
  const language = p.language || 'en';
  return kind === 'srt' ? { text: toSrt(list, r) } : kind === 'vtt' ? { text: toVtt(list, r, language) } : kind === 'imsc' ? { text: toImsc(list, r, { language, title: p.name }) } : toScc(list, r);
};
const CODEC: Record<Pictures, string> = { prores: 'ProRes422HQ', prores4444: 'ProRes4444', h264: 'H264' };

/** Make everything one destination asks for, and say how each thing measured against what it asks. */
export async function deliver(p: Project, order: Order, w: Workshop): Promise<DeliveryRecord> {
  const { to } = order, rate = rateOf(p.fps, to.rate), whole = base2(rate), total = filmLength(p), out = new Set(order.without ?? []), when = order.when ?? new Date(), base = fileBase(p);
  // An upright picture is as wide as a wide one is high.
  const least = order.height ?? to.height, height = even(p.height > p.width ? (least * p.height) / p.width : least), width = even((p.width * height) / p.height), slow = p.fps / perSecond(rate), seconds = total / perSecond(rate), lead = leaderSeconds(to.leader), start = oneHour(rate) - lead * whole, checks: Check[] = [], files: DeliveryRecord['files'] = [];
  const put = async (name: string, content: string | Uint8Array, what: string) => { w.signal?.throwIfAborted(); const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content; await w.put(name, bytes); files.push({ name, what }); };
  const check = (what: string, ok: boolean | null, text: string) => checks.push({ what, ok, text });

  w.progress?.('Mixing the sound', 0, 1);
  const sound = p.audio.length ? master(p, w.sound, to.loud) : null, placed = (pcm: Pcm) => withLeader(slowed(pcm, slow), { seconds: (lead * whole) / perSecond(rate), tone: to.leader === 'full' ? 60 : 0, pop: popAt(to.leader) === null ? null : (popAt(to.leader)! * whole) / perSecond(rate) });
  if (sound) {
    const near = Math.abs(sound.measured - to.loud.target) <= to.loud.within;
    check('Loudness', near, `${sound.measured.toFixed(1)} LUFS ${to.loud.measure === 'dialogue' ? 'for the voices' : 'for the whole film'}; it asks for ${to.loud.target} within ${to.loud.within}`);
    check('Peaks', sound.peak <= to.loud.peak + 0.05, `${sound.peak.toFixed(1)} dBTP; it asks for ${to.loud.peak} at most`);
  } else check('Sound', null, 'The film has no sound');
  const mute = p.audio.filter((c) => c.source.type === 'silent' && c.text.trim()).length; if (mute) check('Voices', false, `${mute} line${mute > 1 ? 's have' : ' has'} no recording yet`);
  const lost = p.audio.filter((c) => c.source.type === 'asset' && !w.sound(c.source.assetId)).length; if (lost) check('Recordings', false, `${lost} sound${lost > 1 ? 's are' : ' is'} missing from the material`);
  check('Pictures a second', to.rate === 'ntsc' ? rate.den === 1001 : to.rate === 'pal' ? rate.num % 25 === 0 : true, `${rateName(rate)}${to.rate === 'ntsc' && rate.den === 1 ? '; America takes films of 24, 30 or 60 slowed by a thousandth, and this film has another rate' : to.rate === 'pal' && rate.num % 25 ? '; Europe takes 25 or 50, and only a film of 24 can be played as one of 25' : to.rate === 'pal' && p.fps === 24 ? '; made as 24 and played at 25, so it is 4 per cent shorter and its sound a little higher' : ''}`);
  check('Size', Math.min(width, height) >= to.height, `${width} × ${height}`);

  const share = machineShare(p), open = holdings(p).filter((h) => h.open.length); check('Rights', !open.length, open.length ? `${open.length} piece${open.length > 1 ? 's have' : ' has'} something open: ${open.slice(0, 3).map((h) => `${h.asset.name}, ${h.open[0].toLowerCase()}`).join('; ')}` : 'Nothing is open about the material'); check('Use of AI', share.any ? true : null, share.credit);
  if (p.brand) { const off = brandFaults(p.framing?.master ?? p); check('Brand', !off.length, off.length ? `${off.length} thing${off.length > 1 ? 's' : ''} off the brand: ${off.slice(0, 3).map((f) => f.text).join('. ')}` : `Everything keeps to the rules of ${p.brand.name}`); }
  const list = cues(p, to.style), wantCaptions = !out.has('captions') && list.length > 0;
  if (wantCaptions) {
    const slowRead = captionFaults(list, to.style, p.fps); check('Captions', !slowRead.length, slowRead.length ? `${slowRead.length} to look at: ${slowRead.slice(0, 3).join(' ')}` : `${list.length} captions, each on the screen long enough to be read`);
    for (const kind of to.captions) { const made = captionText(kind, list, rate, p); if ('why' in made) check(`${kind.toUpperCase()} captions`, false, made.why); else await put(`captions/${base}.${kind === 'imsc' ? 'xml' : kind}`, made.text, { srt: 'Subtitles, SubRip', vtt: 'Subtitles, WebVTT', imsc: 'Timed text, IMSC 1.1', scc: 'Closed captions, CEA-608 (the film starts at 01:00:00;00)' }[kind]); }
  } else if (p.audio.some((c) => c.track === 'dialogue')) check('Captions', null, 'None were asked for');

  const facts: [string, string][] = ([['Client', p.job?.client ?? ''], ['Production', p.job?.code ?? ''], ['Version', p.job?.version || 'v1'], ['Language', p.language || 'en'], ['Date', when.toISOString().slice(0, 10)], ['Length', toTimecode(total, rate)], ['Picture', `${width} × ${height}, ${rateName(rate)} progressive, BT.709`], ['Sound', sound ? `Stereo, 48 kHz, 24 bits, ${sound.measured.toFixed(0)} LUFS` : 'None'], ['Captions', to.burnt && list.length ? 'In the picture' : wantCaptions ? 'Beside the film' : 'None']] as [string, string][]).filter(([, v]) => v);
  const parts = out.has('stems') || !to.stems ? [] : stems(p).filter((s) => !out.has(s.id)), size = `${width}x${height}_${rateName(rate).replace('.', '')}`, ending = to.pictures === 'h264' ? 'mp4' : 'mov';
  const mark = markFor(p), film = async (name: string, project: Project, what: string, kind: string, tracks: PictureJob['tracks']) => {
    w.signal?.throwIfAborted();
    await w.picture({ name, project, pictures: to.pictures, rate, width, height, start, leader: to.leader, clear: to.pictures === 'prores4444', mark, slate: { title: p.name, facts: [...facts, ['Copy', kind]] }, tracks }, (n, all) => w.progress?.(what, n, all));
    files.push({ name, what });
  };
  const main = `${base}_${size}_${CODEC[to.pictures]}.${ending}`, mixed = sound ? placed(sound.mix) : null;
  await film(main, { ...p, captions: to.burnt && list.length > 0 }, 'The film', to.burnt && list.length ? 'With captions' : 'Clean', mixed ? [{ name: 'Full mix', pcm: mixed }] : []);
  if (to.textless && !out.has('textless')) {
    const titles = p.scenes.some((s) => s.layers.some((l) => l.content.type === 'text' && l.visible)), left = wordy(p);
    if (titles) { const me = p.audio.some((c) => c.track !== 'dialogue' && c.source.type !== 'silent') && sound ? placed(stem(p, w.sound, { id: '', name: '', pick: (c) => c.track !== 'dialogue' }, sound.shape)) : null; await film(`${base}_TEXTLESS_${size}_${CODEC[to.pictures]}.${ending}`, textless(p), 'The film without words', 'Textless', me ? [{ name: 'Music and effects', pcm: me }] : []); }
    check('Textless copy', !left.length, titles ? (left.length ? `Words stay in ${left.slice(0, 4).join(', ')}` : 'Made, with music and effects only') : left.length ? `Words are in ${left.slice(0, 4).join(', ')}` : 'The film has no titles, so the film itself is the textless copy');
  }
  if (sound && mixed) {
    const wav = async (id: string, name: string, pcm: Pcm) => put(`sound/${base}_${id}.wav`, toBroadcastWav(pcm, { title: `${p.name}: ${name}`, start: start / perSecond(rate), when }), `${name}, 48 kHz, 24 bits`);
    if (parts.length) { await wav('full-mix', 'Full mix', mixed); let n = 0; for (const s of parts) { w.progress?.('Writing the stems', ++n, parts.length); await wav(s.id, s.name, placed(stem(p, w.sound, s, sound.shape))); } check('Stems', true, `${parts.length + 1} files, all as long as the film`); }
  }
  if (to.cut && !out.has('cut')) {
    const cut = { ...cutOf(p, rate, ending), width, height }, own = { ...p, captions: false }, heard = soundsOf(p), lay = cut.tracks.flatMap((t) => t.sounds).sort((a, b) => a.file < b.file ? -1 : 1);
    for (const [i, s] of cut.shots.entries()) { w.signal?.throwIfAborted(); await w.picture({ name: s.file, project: own, scene: i, pictures: to.pictures, rate, width, height, start: oneHour(rate), leader: 'none', clear: to.pictures === 'prores4444', mark, slate: { title: s.name, facts: [] }, tracks: [] }, (n, all) => w.progress?.(`Shot ${i + 1} of ${cut.shots.length}`, n, all)); }
    files.push({ name: 'shots', what: `${cut.shots.length} shots, each in a file of its own, with what a dissolve needs` });
    for (const [i, s] of lay.entries()) { const h = heard[i]; w.signal?.throwIfAborted(); await w.put(s.file, toBroadcastWav(slowed(mixRaw(p, w.sound, h.from, h.to, (c) => c.id === h.clip.id), slow), { title: s.name, start: (oneHour(rate) + s.at) / perSecond(rate), when })); w.progress?.('Writing the sounds', i + 1, lay.length); }
    if (lay.length) files.push({ name: 'sounds', what: `${lay.length} sounds, each in a file of its own, as loud as in the film` });
    await put(`${base}.otio`, toOtio(cut), 'The cut, for Resolve, Nuke Studio and other OpenTimelineIO programs'); await put(`${base}.xml`, toXml(cut), 'The cut for Premiere and Resolve, with sound'); await put(`${base}.edl`, toEdl(cut), 'The cut as an edit list (CMX 3600)');
    if (w.media) { const falls = p.scenes.flatMap((q) => q.layers.filter((l) => l.content.type === 'physics' && l.visible).map((l) => ({ q, l }))), { afterEffects } = await import('../engine/physics/after.ts'), { settled } = await import('../engine/physics/takes.ts'), { wholeOf } = await import('../engine/physics/figures.ts'); for (const [i, { q, l }] of falls.entries()) { w.signal?.throwIfAborted(); w.progress?.('Writing the physics for After Effects', i, falls.length); await settled(wholeOf(p, q, l), (q.duration - l.start) / p.fps); await w.put(`physics/${String(p.scenes.indexOf(q) + 1).padStart(2, '0')}_${plain(q.name)}_${plain(l.name)}.jsx`, new TextEncoder().encode(afterEffects(p, q, l, w.media).script)); } if (falls.length) files.push({ name: 'physics/*.jsx', what: `${falls.length} scripts for After Effects: every thing that falls as a shape layer with its keys` }); }
    check('The cut', true, `${cut.shots.length} shots and ${lay.length} sounds on ${cut.tracks.length} tracks`);
  }
  if (order.with?.length) {
    const shots = rows(p), folder = (i: number) => `layers/${plain(shots[i].code)}_${plain(p.scenes[i].name)}`, own = { ...p, captions: false };
    if (order.with.includes('psd') && w.layered) { for (const [i, s] of p.scenes.entries()) { w.signal?.throwIfAborted(); w.progress?.('Writing the Photoshop files', i, p.scenes.length); await w.put(`${folder(i)}.psd`, await w.layered(own, i, Math.min(s.duration - 1, Math.floor(s.duration * 0.6)), height)); } files.push({ name: 'layers/*.psd', what: `${p.scenes.length} Photoshop files, one moment of every shot with every layer by itself` }); }
    if (order.with.includes('layers')) {
      const all = p.scenes.flatMap((s, i) => plates(s).filter((l) => l.visible).map((l, n) => ({ i, l, name: `${folder(i)}/${String(n + 1).padStart(2, '0')}_${plain(l.name)}${l.blend === 'normal' ? '' : `_${l.blend === 'lighter' ? 'add' : l.blend}`}.mov` })));
      for (const [n, x] of all.entries()) { w.signal?.throwIfAborted(); await w.picture({ name: x.name, project: own, scene: x.i, only: x.l.id, pictures: 'prores4444', rate, width, height, start: oneHour(rate), leader: 'none', clear: true, mark, slate: { title: x.l.name, facts: [] }, tracks: [] }, (d, t) => w.progress?.(`Layer ${n + 1} of ${all.length}`, d, t)); }
      if (all.length) files.push({ name: 'layers', what: `${all.length} layers, each a see-through film as long as its shot, numbered from the bottom up. How one mixes with what is below stands in its name` });
    }
  }
  const record: DeliveryRecord = { format: '2d-animation-delivery', version: 1, name: p.name, to: to.name, when: when.toISOString(), seconds, timecode: toTimecode(total, rate), start: toTimecode(start, rate), facts, checks, files };
  if (!out.has('papers')) {
    if (p.audio.some((c) => c.track === 'music')) await put(`papers/${base}_cue-sheet.csv`, cueSheet(p, rate), 'Cue sheet of the music');
    await put(`papers/${base}_rights-and-AI.html`, rightsPage(p), 'Every piece of material: where it is from, whose it is, and what a machine made'); await put(`papers/${base}_rights-and-AI.csv`, rightsTable(p), 'The same as a table');
    await put(`papers/${base}_delivery.html`, page(record), 'This delivery, to read'); await put(`papers/${base}_delivery.json`, JSON.stringify(record, null, 1), 'This delivery, for programs');
  }
  return record;
}
const base2 = (r: Rate) => Math.round(perSecond(r));

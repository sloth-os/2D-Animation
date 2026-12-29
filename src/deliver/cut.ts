import { clipStart, filmLength, overlap, spans } from '../engine/film.ts';
import type { Project } from '../engine/types.ts';
import { base, drops, oneHour, toTimecode, type Rate } from './timecode.ts';

/** The film as an editing program sees it: a shot and a sound each in a file of its own, and where they lie. */
export interface Shot { file: string; name: string; note: string; /** Length of its file. */ length: number; /** The part of the file that is seen, and where on the timeline. */ from: number; to: number; at: number; /** How the picture before gives way to this one, and for how many pictures, around the start. */ mix: { type: string; before: number; after: number } | null }
export interface Sound { file: string; name: string; length: number; at: number; text: string }
export interface Cut { name: string; rate: Rate; width: number; height: number; length: number; shots: Shot[]; tracks: { name: string; sounds: Sound[] }[]; /** The clock at the start of every file. */ clock: number }

const tidy = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'x', two = (n: number) => String(n).padStart(3, '0');

export function cutOf(p: Project, rate: Rate, ending = 'mov'): Cut {
  const all = spans(p), end = filmLength(p), mixes = p.scenes.map((_, i) => overlap(p, i));
  const shots = p.scenes.map((s, i): Shot => {
    // Two pictures share some frames: the cut lies in the middle of them, and each file goes on beyond it.
    const lead = Math.floor(mixes[i] / 2), next = mixes[i + 1] ?? 0, tail = next - Math.floor(next / 2);
    return { file: `shots/${two(i + 1)}_${tidy(s.name)}.${ending}`, name: `${two(i + 1)} ${s.name}`, note: s.note, length: s.duration, from: lead, to: s.duration - tail, at: all[i].start + lead, mix: mixes[i] ? { type: s.transition.type, before: lead, after: mixes[i] - lead } : null };
  });
  const placed = p.audio.map((c) => ({ c, at: clipStart(p, c, all) })).filter((x): x is typeof x & { at: number } => x.at !== null && x.at < end && x.c.source.type !== 'silent').sort((a, b) => a.at - b.at), tracks: (Cut['tracks'][number] & { kind: string; free: number })[] = []; let n = 0;
  for (const { c, at } of placed) {
    const kind = c.track === 'dialogue' ? p.characters.find((x) => x.id === c.characterId)?.name ?? 'Narration' : c.track === 'music' ? 'Music' : 'Effects', from = Math.max(0, at), length = Math.min(end, at + c.duration) - from; if (length <= 0) continue;
    // A track holds one sound at a time.
    let t = tracks.find((x) => x.kind === kind && x.free <= from); if (!t) tracks.push(t = { kind, name: tracks.some((x) => x.kind === kind) ? `${kind} ${tracks.filter((x) => x.kind === kind).length + 1}` : kind, sounds: [], free: 0 });
    const name = c.text.trim().slice(0, 60) || c.name || kind; t.sounds.push({ file: `sounds/${two(++n)}_${tidy(kind)}_${tidy(name)}.wav`, name, length, at: from, text: c.text }); t.free = from + length;
  }
  const order = (k: string) => (k === 'Music' ? 2 : k === 'Effects' ? 1 : 0);
  return { name: p.name, rate, width: p.width, height: p.height, length: end, shots, tracks: tracks.sort((a, b) => order(a.kind) - order(b.kind)).map(({ name, sounds }) => ({ name, sounds })), clock: oneHour(rate) };
}
/** Which clip of the film each sound file holds, in the order of the files. */
export const soundsOf = (p: Project) => { const all = spans(p), end = filmLength(p); return p.audio.map((c) => ({ c, at: clipStart(p, c, all) })).filter((x): x is typeof x & { at: number } => x.at !== null && x.at < end && x.c.source.type !== 'silent').sort((a, b) => a.at - b.at).map((x) => ({ clip: x.c, from: Math.max(0, x.at), to: Math.min(end, x.at + x.c.duration) })).filter((x) => x.to > x.from); };

/** OpenTimelineIO, which Resolve, Nuke Studio, Hiero, Premiere and studio pipelines read. */
export function toOtio(c: Cut): string {
  const r = c.rate.num / c.rate.den, time = (v: number) => ({ OTIO_SCHEMA: 'RationalTime.1', rate: r, value: v }), range = (a: number, d: number) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: time(a), duration: time(d) });
  const clip = (name: string, file: string, from: number, length: number, whole: number, note: string) => ({ OTIO_SCHEMA: 'Clip.2', name, metadata: note ? { studio: { note } } : {}, source_range: range(c.clock + from, length), effects: [], markers: [], enabled: true, media_references: { DEFAULT_MEDIA: { OTIO_SCHEMA: 'ExternalReference.1', name: file.split('/').pop(), metadata: {}, target_url: file, available_range: range(c.clock, whole), available_image_bounds: null } }, active_media_reference_key: 'DEFAULT_MEDIA' });
  const gap = (n: number) => ({ OTIO_SCHEMA: 'Gap.1', name: '', metadata: {}, source_range: range(0, n), effects: [], markers: [], enabled: true });
  const track = (name: string, kind: string, children: unknown[]) => ({ OTIO_SCHEMA: 'Track.1', name, kind, metadata: {}, source_range: null, effects: [], markers: [], enabled: true, children });
  const picture = c.shots.flatMap((s) => [...(s.mix ? [{ OTIO_SCHEMA: 'Transition.1', name: s.mix.type, metadata: { studio: { transition: s.mix.type } }, transition_type: 'SMPTE_Dissolve', in_offset: time(s.mix.before), out_offset: time(s.mix.after) }] : []), clip(s.name, s.file, s.from, s.to - s.from, s.length, s.note)]);
  const sound = c.tracks.map((t) => { let at = 0; return track(t.name, 'Audio', t.sounds.flatMap((s) => { const before = s.at - at; at = s.at + s.length; return [...(before > 0 ? [gap(before)] : []), clip(s.name, s.file, 0, s.length, s.length, s.text)]; })); });
  return JSON.stringify({ OTIO_SCHEMA: 'Timeline.1', name: c.name, metadata: {}, global_start_time: time(c.clock), tracks: { OTIO_SCHEMA: 'Stack.1', name: 'tracks', metadata: {}, source_range: null, effects: [], markers: [], enabled: true, children: [track('Picture', 'Video', picture), ...sound] } }, null, 1);
}

/** The oldest edit list there is, and the one everything still reads. It holds the pictures only. */
export function toEdl(c: Cut): string {
  const tc = (v: number) => toTimecode(v, c.rate), out = [`TITLE: ${tidy(c.name)}`, `FCM: ${drops(c.rate) ? 'DROP FRAME' : 'NON-DROP FRAME'}`, ''], line = (n: number, reel: string, kind: string, a: number, b: number, x: number, y: number) => `${two(n)}  ${reel.padEnd(8)} V     ${kind.padEnd(8)} ${tc(c.clock + a)} ${tc(c.clock + b)} ${tc(c.clock + x)} ${tc(c.clock + y)}`;
  c.shots.forEach((s, i) => {
    const next = c.shots[i + 1]?.mix, cutAt = s.at + (s.to - s.from), until = cutAt - (next?.before ?? 0), reel = `SH${two(i + 1)}`, start = s.at - (s.mix?.before ?? 0), from = s.from - (s.mix?.before ?? 0), to = from + (until - start), before = c.shots[i - 1];
    if (s.mix && before) { const left = before.to - s.mix.before; out.push(line(i + 1, `SH${two(i)}`, 'C', left, left, start, start), line(i + 1, reel, `D    ${two(s.mix.before + s.mix.after)}`, from, to, start, until), `* FROM CLIP NAME: ${before.file.split('/').pop()}`, `* TO CLIP NAME: ${s.file.split('/').pop()}`); }
    else out.push(line(i + 1, reel, 'C', from, to, start, until), `* FROM CLIP NAME: ${s.file.split('/').pop()}`);
    if (s.note) out.push(`* COMMENT: ${s.note.replace(/\s+/g, ' ').slice(0, 160)}`);
    out.push('');
  });
  return `${out.join('\r\n')}\r\n`;
}

/** Final Cut Pro 7's exchange format: what Premiere, Resolve and Avid (through its importer) take with sound and dissolves. */
export function toXml(c: Cut): string {
  const x = (s: string) => s.replace(/[<>&"]/g, (q) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[q]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const rate = `<rate><timebase>${base(c.rate)}</timebase><ntsc>${c.rate.den === 1001 ? 'TRUE' : 'FALSE'}</ntsc></rate>`, clock = `<timecode>${rate}<string>${toTimecode(c.clock, c.rate)}</string><frame>${c.clock}</frame><displayformat>${drops(c.rate) ? 'DF' : 'NDF'}</displayformat></timecode>`, url = (f: string) => f.split('/').map(encodeURIComponent).join('/');
  const look = `<samplecharacteristics>${rate}<width>${c.width}</width><height>${c.height}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics>`;
  const picture = c.shots.map((s, i) => {
    const next = c.shots[i + 1]?.mix, from = s.from - (s.mix?.before ?? 0), to = s.to + (next?.after ?? 0), end = s.at + (s.to - s.from), id = `shot-${i + 1}`;
    // Where a dissolve covers an edge, the format wants -1 there, and the hidden part of the file counted in.
    const mix = s.mix ? `<transitionitem><start>${s.at - s.mix.before}</start><end>${s.at + s.mix.after}</end><alignment>center</alignment>${rate}<effect><name>Cross Dissolve</name><effectid>Cross Dissolve</effectid><effectcategory>Dissolve</effectcategory><effecttype>transition</effecttype><mediatype>video</mediatype></effect></transitionitem>` : '';
    return `${mix}<clipitem id="${id}"><name>${x(s.name)}</name><duration>${s.length}</duration>${rate}<start>${s.mix ? -1 : s.at}</start><end>${next ? -1 : end}</end><in>${from}</in><out>${to}</out><file id="file-${id}"><name>${x(s.file.split('/').pop()!)}</name><pathurl>${url(s.file)}</pathurl>${rate}<duration>${s.length}</duration>${clock}<media><video>${look}</video></media></file>${s.note ? `<comments><mastercomment1>${x(s.note)}</mastercomment1></comments>` : ''}</clipitem>`;
  }).join('\n');
  const sound = c.tracks.map((t) => [1, 2].map((side) => `<track>${t.sounds.map((s, k) => { const id = `${x(tidy(t.name))}-${k + 1}`, file = `file-sound-${id}`; return `<clipitem id="sound-${id}-${side}"><name>${x(s.name)}</name><duration>${s.length}</duration>${rate}<start>${s.at}</start><end>${s.at + s.length}</end><in>0</in><out>${s.length}</out>${side === 1 ? `<file id="${file}"><name>${x(s.file.split('/').pop()!)}</name><pathurl>${url(s.file)}</pathurl>${rate}<duration>${s.length}</duration><media><audio><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio></media></file>` : `<file id="${file}"/>`}<sourcetrack><mediatype>audio</mediatype><trackindex>${side}</trackindex></sourcetrack></clipitem>`; }).join('')}<outputchannelindex>${side}</outputchannelindex></track>`).join('\n')).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="5"><sequence id="film"><name>${x(c.name)}</name><duration>${c.length}</duration>${rate}${clock}<media><video><format>${look}</format><track>\n${picture}\n</track></video><audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics></format>\n${sound}\n</audio></media>${c.shots.map((s) => `<marker><name>${x(s.name)}</name><comment>${x(s.note)}</comment><in>${s.at}</in><out>-1</out></marker>`).join('')}</sequence></xmeml>\n`;
}

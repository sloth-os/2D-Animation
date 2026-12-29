import { clipStart, filmLength, spans } from '../engine/film.ts';
import type { Project } from '../engine/types.ts';
import { perSecond, rateOf, toTimecode, type Rate } from './timecode.ts';

/** One caption on the screen, in film frames. */
export interface Cue { from: number; to: number; lines: string[]; who: string | null }
/** How captions are set. `heard` adds who speaks and what else is heard, for people who do not hear it. */
export interface CaptionStyle { across: number; rows: number; fast: number; heard: boolean }
export const CAPTIONS: Record<'television' | 'streaming' | 'web', CaptionStyle> = {
  television: { across: 32, rows: 2, fast: 20, heard: true }, streaming: { across: 42, rows: 2, fast: 20, heard: false }, web: { across: 42, rows: 2, fast: 21, heard: false },
};

const WIDE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/, width = (s: string) => [...s].reduce((n, c) => n + (WIDE.test(c) ? 2 : 1), 0);
/** Lines of about the same length, broken where a phrase ends if one ends nearby. */
export function setLines(text: string, across: number): string[] {
  const words = WIDE.test(text) ? [...text] : text.split(/\s+/).filter(Boolean), gap = WIDE.test(text) ? '' : ' ', all = width(words.join(gap)); if (all <= across) return [words.join(gap).trim()];
  const count = Math.ceil(all / (across * 0.95)), aim = all / count, lines: string[] = []; let line = '';
  for (let i = 0; i < words.length; i++) {
    const next = line ? line + gap + words[i] : words[i];
    if (line && (width(next) > across || (lines.length < count - 1 && width(line) >= aim * (/[,.;:!?،、。！？]$/.test(line) && width(words.slice(i).join(gap)) <= (count - 1 - lines.length) * across * 0.95 ? 0.65 : 1)))) { lines.push(line.trim()); line = words[i]; } else line = next;
  }
  if (line) lines.push(line.trim());
  // A name longer than a line is cut: nothing else fits a television's grid.
  return lines.flatMap((l) => { if (width(l) <= across || gap === '') return [l]; const out: string[] = []; for (let r = l; r; r = r.slice(across)) out.push(r.slice(0, across)); return out; });
}

/** The spoken lines as captions. A long line becomes several, each with its share of the time. */
export function cues(p: Project, style: CaptionStyle = CAPTIONS.web): Cue[] {
  const all = spans(p), end = filmLength(p), out: Cue[] = [];
  const placed = p.audio.map((c) => ({ c, at: clipStart(p, c, all) })).filter((x): x is typeof x & { at: number } => x.at !== null && x.at < end).sort((a, b) => a.at - b.at), spoken = placed.filter((x) => x.c.track === 'dialogue' && x.c.text.trim());
  if (style.heard) {
    // Noises and music are named where nobody speaks, and one at a time.
    const taken = spoken.map((x) => [x.at, x.at + x.c.duration]), hold = Math.round(p.fps * 1.5);
    for (const x of placed) if (x.c.track !== 'dialogue' && x.c.source.type !== 'silent' && !taken.some(([a, b]) => x.at < b && x.at + hold > a)) {
      const what = x.c.track === 'music' ? 'music' : (x.c.text.trim() || (x.c.source.type === 'sfx' ? x.c.source.name : x.c.name)).replace(/[-_]+/g, ' ').toLowerCase();
      taken.push([x.at, x.at + hold]); spoken.push({ at: x.at, c: { ...x.c, text: what, track: 'sfx', duration: Math.min(hold, end - x.at) } });
    }
    spoken.sort((a, b) => a.at - b.at);
  }
  let speaker: string | null = null;
  for (const { c, at } of spoken) {
    const name = p.characters.find((x) => x.id === c.characterId)?.name ?? null, noise = c.track === 'sfx';
    // Say who speaks only when it changes, and never for the narrator, whom nobody sees.
    const said = c.text.trim().replace(/\s+/g, ' '), text = noise ? `[${said}]` : style.heard && name && name !== speaker ? `${name.toUpperCase()}: ${said}` : said; if (!noise) speaker = name;
    const lines = setLines(text, style.across), blocks: string[][] = []; for (let i = 0; i < lines.length; i += style.rows) blocks.push(lines.slice(i, i + style.rows));
    const total = blocks.reduce((n, b) => n + width(b.join(' ')), 0), last = Math.min(end, at + c.duration); let from = Math.max(0, at), passed = 0;
    for (const b of blocks) { passed += width(b.join(' ')); const to = b === blocks[blocks.length - 1] ? last : Math.round(at + ((last - at) * passed) / total); if (to > from) out.push({ from, to, lines: b, who: name }); from = to; }
  }
  // A caption that flashes by cannot be read: it stays for a second where nobody else speaks.
  out.sort((a, b) => a.from - b.from);
  out.forEach((c, i) => { const next = out[i + 1]?.from ?? end; c.to = Math.max(c.to, Math.min(next, c.from + p.fps)); if (c.to > next && next > c.from) c.to = next; });
  return out;
}

/** What a caption house would send back. */
export function captionFaults(list: Cue[], style: CaptionStyle, fps: number): string[] {
  const out: string[] = [], at = (c: Cue) => `"${c.lines.join(' ').slice(0, 40)}"`;
  for (const c of list) {
    const seconds = (c.to - c.from) / fps, speed = width(c.lines.join(' ')) / seconds;
    if (speed > style.fast) out.push(`${at(c)} has to be read at ${Math.round(speed)} characters a second; ${style.fast} is the most.`);
    else if (seconds < 0.8) out.push(`${at(c)} stays for only ${seconds.toFixed(1)} seconds.`);
  }
  return out;
}

/** A caption file, or why it cannot be made. */
export type CaptionKindText = { text: string } | { why: string };
const pad = (v: number, n = 2) => String(v).padStart(n, '0');
const clockOf = (seconds: number, mark: string) => { const ms = Math.round(seconds * 1000); return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${mark}${pad(ms % 1000, 3)}`; };
const xml = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

export const toSrt = (list: Cue[], r: Rate) => list.map((c, i) => `${i + 1}\n${clockOf(c.from / perSecond(r), ',')} --> ${clockOf(c.to / perSecond(r), ',')}\n${c.lines.join('\n')}\n`).join('\n');
export const toVtt = (list: Cue[], r: Rate, language = 'en') => `WEBVTT\nKind: captions\nLanguage: ${language}\n\n${list.map((c, i) => `${i + 1}\n${clockOf(c.from / perSecond(r), '.')} --> ${clockOf(c.to / perSecond(r), '.')}\n${c.lines.map((l) => xml(l).replace(/&quot;/g, '"')).join('\n')}\n`).join('\n')}`;

/** Timed text as streamers and European broadcasters take it: IMSC 1.1, times in frames so that nothing is rounded. */
export function toImsc(list: Cue[], r: Rate, o: { language: string; title: string }): string {
  const b = Math.round(perSecond(r));
  return `<?xml version="1.0" encoding="UTF-8"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttp="http://www.w3.org/ns/ttml#parameter" xmlns:tts="http://www.w3.org/ns/ttml#styling" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xml:lang="${xml(o.language)}" ttp:contentProfiles="http://www.w3.org/ns/ttml/profile/imsc1.1/text" ttp:timeBase="media" ttp:frameRate="${b}" ttp:frameRateMultiplier="${r.den === 1 ? '1 1' : '1000 1001'}">
  <head>
    <metadata><ttm:title>${xml(o.title)}</ttm:title></metadata>
    <styling><style xml:id="s1" tts:fontFamily="proportionalSansSerif" tts:fontSize="100%" tts:lineHeight="normal" tts:color="#ffffff" tts:textOutline="#000000 5%" tts:textAlign="center"/></styling>
    <layout><region xml:id="bottom" tts:origin="10% 10%" tts:extent="80% 80%" tts:displayAlign="after" tts:showBackground="whenActive"/></layout>
  </head>
  <body>
    <div>
${list.map((c, i) => `      <p xml:id="c${i + 1}" region="bottom" style="s1" begin="${c.from}f" end="${c.to}f">${c.lines.map(xml).join('<br/>')}</p>`).join('\n')}
    </div>
  </body>
</tt>
`;
}

// Line 21 captions, for American television --------------------------------------------------------------------------
/** Characters that stand somewhere else in the television's own table than in ASCII. */
const ODD: Record<string, number> = { 'á': 0x2a, 'é': 0x5c, 'í': 0x5e, 'ó': 0x5f, 'ú': 0x60, 'ç': 0x7b, '÷': 0x7c, 'Ñ': 0x7d, 'ñ': 0x7e }, GONE = '*\\^_`{|}~';
const parity = (v: number) => { let n = v; n ^= n >> 4; n ^= n >> 2; n ^= n >> 1; return n & 1 ? v : v | 0x80; };
/** A line in the television's own letters, or null when it has letters that it cannot show. */
function grid(line: string): number[] | null {
  const plain = line.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...'), out: number[] = [];
  for (const c of plain) {
    if (ODD[c] !== undefined) { out.push(ODD[c]); continue; }
    const bare = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), code = bare.length === 1 ? bare.charCodeAt(0) : 0;
    if (code < 0x20 || code > 0x7e) return null;
    if (!GONE.includes(bare)) out.push(code);
  }
  return out;
}
/** Rows 14 and 15, at the bottom of the picture. */
const ROW = { 14: [0x14, 0x40], 15: [0x14, 0x60] } as const;
/**
 * Closed captions as Scenarist writes them (CEA-608, pop-on): each caption is sent before it is due, two letters a frame, and appears at once.
 * `start` is the timecode of the first picture, in seconds. Answers with why it cannot be done when the words need letters that television does not have.
 */
export function toScc(list: Cue[], r: Rate, start = 3600): CaptionKindText {
  const tv = rateOf(30, 'ntsc'), at = (frame: number) => Math.round((frame / perSecond(r)) * perSecond(tv)), hour = start === 3600 ? 107892 : Math.round(start * perSecond(tv));
  const word = (a: number, b: number) => ((parity(a) << 8) | parity(b)).toString(16).padStart(4, '0'), twice = (a: number, b: number) => [word(a, b), word(a, b)];
  const out: { at: number; words: string[] }[] = []; let free = 0, clear: number | null = null;
  const wipe = () => { if (clear !== null) { const t: number = Math.max(free, clear); out.push({ at: t, words: twice(0x14, 0x2c) }); free = t + 2; clear = null; } };
  for (const [i, c] of list.entries()) {
    const words = [...twice(0x14, 0x20), ...twice(0x14, 0x2e)];
    for (const [k, line] of c.lines.slice(-2).entries()) {
      const g = grid(line); if (!g) return { why: `American television captions have no letters for "${line.slice(0, 40)}".` };
      const text = g.slice(0, 32), row = ROW[c.lines.length > 1 && k === 0 ? 14 : 15], indent = Math.floor((32 - text.length) / 2), tab = indent % 4;
      // The row and a jump of four columns at a time, then up to three single steps.
      words.push(...twice(row[0], row[1] | 0x10 | (Math.floor(indent / 4) << 1)), ...(tab ? twice(0x17, 0x20 + tab) : []));
      for (let j = 0; j < text.length; j += 2) words.push(word(text[j], text[j + 1] ?? 0));
    }
    words.push(...twice(0x14, 0x2f));
    const from = at(c.from); let send = Math.max(free, from - words.length + 2);
    if (clear !== null) {
      // The caption before has to go while this one is already on its way: the word for it is slipped in between two others.
      if (clear + 2 <= send) wipe();
      else { send = Math.max(free, from - words.length); let k = Math.max(0, clear - send); while (k > 0 && k < words.length && words[k] === words[k - 1]) k++; if (k >= words.length - 2) k = words.length - 2; words.splice(k, 0, ...twice(0x14, 0x2c)); clear = null; }
    }
    out.push({ at: send, words }); free = send + words.length;
    const to = at(c.to), next = list[i + 1]; if (!next || at(next.from) > to + 2) clear = to;
  }
  wipe();
  return { text: `Scenarist_SCC V1.0\n\n${out.map((x) => `${toTimecode(hour + x.at, tv)}\t${x.words.join(' ')}\n`).join('\n')}` };
}

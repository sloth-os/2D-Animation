import { guessWidth } from './fonts.ts';
import { mouthFromText } from './lipsync.ts';
import type { Content, MouthCue, Project } from './types.ts';

/** The film in another language. Only words and voices are kept here: pictures, timing and music are the film's own, so a change there reaches every language. */
export interface Tongue {
  /** Such as de or pt-BR. */
  code: string;
  /** With voices of its own. Without them the first voices are heard and only what is written changes. */
  dub: boolean;
  lines: Record<string, { text: string; assetId?: string; duration?: number; mouth?: MouthCue[]; volume?: number }>;
  /** Words on the screen, by layer, and by the part of a chart or page they belong to: "lay_x" or "lay_x:title". */
  words: Record<string, string>;
}
/** Parts of what is drawn that hold words, by their names. */
export const PARTS_WITH_WORDS: Partial<Record<Content['type'], string[]>> = { text: ['text'], chart: ['title', 'source', 'data'], diagram: ['source'], screen: ['source'], code: ['title'], number: ['prefix', 'suffix'] };
export interface Entry { key: string; kind: 'line' | 'written'; where: string; scene: number | null; who: string; seconds: number; text: string }

/** Everything in a film that has to be translated, in the order it is met. */
export function entries(p: Project): Entry[] {
  const out: Entry[] = [], line = (sceneId: string | null, scene: number | null) => { for (const c of [...p.audio].filter((c) => c.track === 'dialogue' && c.sceneId === sceneId && c.text.trim()).sort((a, b) => a.start - b.start)) out.push({ key: c.id, kind: 'line', where: 'spoken', scene, who: p.characters.find((x) => x.id === c.characterId)?.name ?? 'Narrator', seconds: Math.round((c.duration / p.fps) * 100) / 100, text: c.text }); };
  line(null, null); p.scenes.forEach((s, i) => { for (const l of s.layers) for (const part of PARTS_WITH_WORDS[l.content.type] ?? []) { const text = String((l.content as unknown as Record<string, unknown>)[part] ?? ''); if (/\p{L}/u.test(text)) out.push({ key: part === 'text' ? l.id : `${l.id}:${part}`, kind: 'written', where: part === 'text' ? l.name : `${l.name}, ${part}`, scene: i + 1, who: '', seconds: Math.round((((l.end ?? s.duration) - l.start) / p.fps) * 100) / 100, text }); } line(s.id, i + 1); });
  return out;
}
export const missing = (p: Project, t: Tongue) => entries(p).filter((e) => !(e.kind === 'line' ? t.lines[e.key]?.text : t.words[e.key])?.trim());

/** The film as it is heard and read in one of its languages. */
export function inLanguage(p: Project, code: string): Project {
  const t = p.tongues?.find((x) => x.code === code); if (!t) return p;
  return { ...p, language: t.code, tongues: undefined,
    audio: p.audio.map((c) => {
      const own = c.track === 'dialogue' ? t.lines[c.id] : undefined; if (!own?.text) return t.dub && c.track === 'dialogue' && c.text.trim() ? { ...c, source: { type: 'silent' } } : c; if (!t.dub) return { ...c, text: own.text };
      const duration = own.duration ?? c.duration; return { ...c, text: own.text, duration, offset: 0, source: own.assetId ? { type: 'asset', assetId: own.assetId } : { type: 'silent' }, mouth: own.mouth ?? mouthFromText(own.text, duration / p.fps, undefined, t.code), ...(own.volume !== undefined && { volume: own.volume }) };
    }),
    scenes: p.scenes.map((s) => (s.layers.some((l) => (PARTS_WITH_WORDS[l.content.type] ?? []).some((part) => t.words[part === 'text' ? l.id : `${l.id}:${part}`])) ? { ...s, layers: s.layers.map((l) => {
      const parts = PARTS_WITH_WORDS[l.content.type]; if (!parts) return l; let c = l.content as Content & Record<string, unknown>; for (const part of parts) { const said = t.words[part === 'text' ? l.id : `${l.id}:${part}`]; if (said) c = { ...c, [part]: said }; }
      // German is a third longer than English: longer words get smaller letters, and not a wider place.
      if (c !== l.content && c.type === 'text' && l.content.type === 'text' && !c.width) { const wide = (x: string) => Math.max(...x.replaceAll('*', '').split('\n').map((r) => guessWidth(r, 100, c.weight as number, c.font as string))), k = Math.max(0.55, Math.min(1, (wide(l.content.text) * 1.08) / Math.max(1, wide(c.text as string)))); if (k < 1) c = { ...c, size: Math.round((c.size as number) * k * 10) / 10 }; }
      return c === l.content ? l : { ...l, content: c as Content };
    }) } : s)) };
}
/** Recordings that do not fit where the first ones stood: they run into the next voice, or out of their scene. */
export function tooLong(p: Project, t: Tongue): { key: string; over: number; text: string }[] {
  const q = inLanguage(p, t.code), out: { key: string; over: number; text: string }[] = []; if (!t.dub) return out;
  for (const c of q.audio.filter((x) => x.track === 'dialogue' && t.lines[x.id]?.assetId)) { const s = p.scenes.find((x) => x.id === c.sceneId), next = q.audio.filter((x) => x.track === 'dialogue' && x !== c && x.sceneId === c.sceneId && x.start > c.start).sort((a, b) => a.start - b.start)[0], room = Math.min(s ? s.duration - c.start : Infinity, next ? next.start - c.start : Infinity); if (c.duration > room + p.fps * 0.1) out.push({ key: c.id, over: Math.round(((c.duration - room) / p.fps) * 100) / 100, text: c.text }); }
  return out;
}

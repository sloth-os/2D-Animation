import { inLanguage } from '../engine/tongue.ts';
import { inView } from '../engine/view.ts';
import type { Project } from '../engine/types.ts';
import { csv } from './papers.ts';
import { entries, type Tongue } from '../engine/tongue.ts';
import { readTable } from '../notes/notes.ts';

/** One film in one shape and one language. Null is the film's own. */
export interface Variant { view: string | null; tongue: string | null }
export const variantName = (p: Project, v: Variant) => [v.view ? p.views?.find((x) => x.id === v.view)?.name ?? v.view : '', v.tongue ?? ''].filter(Boolean).join(' ') || 'As it is';
export function variant(p: Project, v: Variant): Project {
  let q = v.tongue ? inLanguage(p, v.tongue) : p; const view = v.view ? p.views?.find((x) => x.id === v.view) : null; if (v.view && !view) throw new Error('This film has no such size.'); if (v.tongue && !p.tongues?.some((t) => t.code === v.tongue)) throw new Error(`This film has no version in ${v.tongue}.`);
  if (view) q = inView(q, view); return q;
}
/** Every pair of a chosen size and a chosen language. */
export const pairs = (views: (string | null)[], tongues: (string | null)[]): Variant[] => (views.length ? views : [null]).flatMap((view) => (tongues.length ? tongues : [null]).map((tongue) => ({ view, tongue })));

/** The table that goes to a translator, and comes back. */
export function translationTable(p: Project, codes = (p.tongues ?? []).map((t) => t.code)): string {
  const has = (code: string, e: ReturnType<typeof entries>[number]) => { const t = p.tongues?.find((x) => x.code === code); return (e.kind === 'line' ? t?.lines[e.key]?.text : t?.words[e.key]) ?? ''; };
  return csv([['Key', 'Scene', 'What', 'Who', 'Seconds', p.language || 'en', ...codes], ...entries(p).map((e) => [e.key, e.scene ?? '', e.where, e.who, e.seconds, e.text, ...codes.map((c) => has(c, e))])]);
}
/** Take a translated table in. New languages are made as they come. */
export function takeTranslations(d: Project, text: string): { languages: string[]; changed: number } {
  const rows = readTable(text.replace(/^\ufeff/, '')), head = rows[0]?.map((h) => h.trim()) ?? [], key = head.findIndex((h) => h.toLowerCase() === 'key'), first = head.findIndex((h) => h.toLowerCase() === 'seconds') + 2; if (key < 0 || first < 2) throw new Error('This is not a translation table from this studio: it needs the columns Key and Seconds.');
  const known = new Map(entries(d).map((e) => [e.key, e])), codes = head.map((h, i) => [h, i] as const).filter(([h, i]) => i >= first && /^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(h)); let changed = 0;
  for (const [code, col] of codes) for (const r of rows.slice(1)) { const e = known.get(r[key]?.trim()), said = r[col]?.replace(/^'(?=[=+@-])/, '').trim(); if (e && said && put(d, code, e.key, said)) changed++; }
  return { languages: codes.map(([c]) => c), changed };
}
/** Write one translation. A line that says something else now needs a new recording. */
export function put(d: Project, code: string, key: string, text: string): boolean {
  const t = tongueOf(d, code), e = entries(d).find((x) => x.key === key); if (!e) return false; if (e.kind === 'written') { if (t.words[key] === text) return false; t.words[key] = text; return true; } if (t.lines[key]?.text === text) return false; t.lines[key] = { text }; return true;
}
export function tongueOf(d: Project, code: string): Tongue { d.tongues ??= []; let t = d.tongues.find((x) => x.code === code); if (!t) { d.tongues.push({ code, dub: false, lines: {}, words: {} }); t = d.tongues[d.tongues.length - 1]; } return t; }

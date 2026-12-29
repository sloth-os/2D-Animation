import { uid } from '../engine/defaults.ts';
import { filmLength, spans } from '../engine/film.ts';
import { approval, note } from '../engine/sanitize.ts';
import type { Approval, Note, Project } from '../engine/types.ts';
import { csv } from '../deliver/papers.ts';
import { fromTimecode, oneHour, rateOf, toTimecode } from '../deliver/timecode.ts';

/** Where a note stands in the film as it is now, or null when its scene is gone or it is about the whole film. */
export function noteFrame(p: Project, n: Pick<Note, 'sceneId' | 'frame'>, all = spans(p)): number | null {
  const i = n.sceneId ? p.scenes.findIndex((s) => s.id === n.sceneId) : -1; return i < 0 ? null : all[i].start + Math.min(n.frame, p.scenes[i].duration - 1);
}
/** The scene at a frame of the film, and the frame inside it. */
export function placeAt(p: Project, frame: number): { sceneId: string; frame: number } { const all = spans(p); let at = all[0]; for (const s of all) if (frame >= s.start) at = s; return { sceneId: p.scenes[at.index].id, frame: Math.max(0, Math.min(p.scenes[at.index].duration - 1, Math.round(frame) - at.start)) }; }
export const inOrder = (p: Project, notes = p.notes ?? []) => { const all = spans(p); return notes.map((n) => ({ n, at: noteFrame(p, n, all) })).sort((a, b) => (a.at ?? -1) - (b.at ?? -1) || a.n.at.localeCompare(b.n.at)); };
/** Notes of the same scene that show around this moment. */
export const showing = (p: Project, sceneId: string, frame: number) => (p.notes ?? []).filter((n) => n.sceneId === sceneId && n.state === 'open' && Math.abs(n.frame - frame) <= Math.max(1, p.fps / 4));
export const makeNote = (p: Project, o: { frame: number; text: string; by: string; spot?: [number, number]; lines?: number[][]; whole?: boolean }): Note => ({ id: uid('nte'), ...(o.whole ? { sceneId: null, frame: 0 } : placeAt(p, o.frame)), text: o.text.trim(), by: o.by.trim() || 'Somebody', at: new Date().toISOString(), state: 'open', ...(o.spot && { spot: o.spot }), ...(o.lines?.length && { lines: o.lines }), ...(p.job?.version && { version: p.job.version }) });

export interface Coming { notes: Note[]; approvals: Approval[] }
/** Notes from a review copy, or from the table that Frame.io and other review tools write. */
export function readNotes(p: Project, text: string): Coming {
  const raw = text.replace(/^\ufeff/, '').trim(); if (!raw) throw new Error('This file is empty.');
  if (raw.startsWith('{')) {
    let o: { format?: string; film?: string; notes?: unknown[]; approvals?: unknown[] }; try { o = JSON.parse(raw); } catch { throw new Error('This file is damaged.'); }
    if (o.format !== '2d-animation-notes') throw new Error('This file holds no notes from a review copy.'); if (o.film !== p.id) throw new Error('These notes are about another film.');
    return { notes: (o.notes ?? []).map(note).filter((n) => n !== null), approvals: (o.approvals ?? []).map(approval).filter((a) => a !== null) };
  }
  const rows = readTable(raw), head = rows[0]?.map((h) => h.toLowerCase().trim()) ?? [], col = (...names: string[]) => names.map((n) => head.findIndex((h) => h === n)).find((i) => i >= 0) ?? names.map((n) => head.findIndex((h) => h.includes(n))).find((i) => i >= 0) ?? -1;
  const words = col('comment', 'note', 'text', 'body'), when = col('timecode in', 'timecode', 'time', 'frame'), who = col('commenter', 'author', 'by', 'name', 'reviewer'); if (words < 0) throw new Error('This table has no column with comments.');
  const rate = rateOf(p.fps, 'film'), end = filmLength(p), hour = oneHour(rate);
  const notes = rows.slice(1).flatMap((r) => {
    const said = r[words]?.trim(); if (!said) return []; const t = r[when]?.trim() ?? '', clock = /^\d+:\d+(:\d+)?([.,]\d+)?$/.exec(t); let f: number | null = /^\d+$/.test(t) ? Number(t) : fromTimecode(t.replace(';', ':'), rate);
    if (f === null && clock) f = Math.round(t.replace(',', '.').split(':').reduce((n, x) => n * 60 + Number(x), 0) * p.fps); if (f !== null && f >= hour) f -= hour;
    return [note({ ...makeNote(p, { frame: f ?? 0, text: said, by: r[who] ?? '', whole: f === null || f > end }) })!];
  });
  return { notes, approvals: [] };
}
/** Add what came in. The same note is never there twice, and an answer to one that is there is added to it. */
export function takeIn(d: Project, c: Coming): number {
  d.notes ??= []; let fresh = 0;
  for (const n of c.notes) { const have = d.notes.find((x) => x.id === n.id) ?? d.notes.find((x) => x.text === n.text && x.by === n.by && x.sceneId === n.sceneId && x.frame === n.frame); if (!have) { d.notes.push(n); fresh++; } else for (const a of n.answers ?? []) if (!have.answers?.some((x) => x.at === a.at && x.text === a.text)) (have.answers ??= []).push(a); }
  for (const a of c.approvals) if (!(d.approvals ??= []).some((x) => x.by === a.by && x.at === a.at)) { d.approvals.push(a); fresh++; }
  if (!d.notes.length) delete d.notes; return fresh;
}
export function notesTable(p: Project): string {
  const r = rateOf(p.fps, 'film'), hour = oneHour(r); return csv([['Number', 'Timecode', 'Scene', 'Comment', 'Commenter', 'Date', 'State', 'Version', 'Answers'], ...inOrder(p).map(({ n, at }, i) => [i + 1, at === null ? '' : toTimecode(hour + at, r), p.scenes.find((s) => s.id === n.sceneId)?.name ?? 'Whole film', n.text, n.by, n.at.slice(0, 16).replace('T', ' '), { open: 'Open', done: 'Done', kept: 'Left as it is' }[n.state], n.version ?? '', (n.answers ?? []).map((a) => `${a.by}: ${a.text}`).join(' | ')])]);
}
/** What the crew is told when it is to see to the notes. */
export function brief(p: Project, only = (p.notes ?? []).filter((n) => n.state === 'open')): string {
  const r = rateOf(p.fps, 'film'), all = spans(p);
  return `See to these notes on the film, one after another. Change only what each note asks for. Look at the picture before and after. When a note is done, call settle_note with its id and one plain sentence on what you changed. When you cannot do it, answer it with why and leave it open.\n\n${only.map((n) => { const at = noteFrame(p, n, all), i = p.scenes.findIndex((s) => s.id === n.sceneId); return `- id ${n.id}, ${i < 0 ? 'whole film' : `scene ${i + 1}, ${(n.frame / p.fps).toFixed(2)} s into it (film ${toTimecode(at ?? 0, r)})`}${n.spot ? `, at ${Math.round(n.spot[0] * 100)}% across and ${Math.round(n.spot[1] * 100)}% down` : ''}: ${n.text.replace(/\s+/g, ' ')}`; }).join('\n')}`;
}
/** Rows of a comma-separated table, with quoted commas and line breaks. */
export function readTable(text: string): string[][] {
  const rows: string[][] = [[]], mark = (text.split('\n')[0].match(/\t/g)?.length ?? 0) > 1 ? '\t' : (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','; let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; } else if (c === '"') quoted = true; else if (c === mark) { rows[rows.length - 1].push(cell); cell = ''; } else if (c === '\n') { rows[rows.length - 1].push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); } else cell += c; }
  rows[rows.length - 1].push(cell.replace(/\r$/, '')); return rows.filter((r) => r.some((c) => c.trim()));
}

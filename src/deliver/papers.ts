import { clipStart, filmLength, spans } from '../engine/film.ts';
import type { AudioClip, Project } from '../engine/types.ts';
import { oneHour, toTimecode, type Rate } from './timecode.ts';

export interface Check { what: string; /** Null when there is nothing to say yes or no to. */ ok: boolean | null; text: string }
export interface DeliveryRecord {
  format: '2d-animation-delivery'; version: 1; name: string; to: string; when: string; seconds: number; timecode: string; start: string;
  facts: [string, string][]; checks: Check[]; files: { name: string; what: string }[];
}
/** Spreadsheets run what begins with = or @, so such words get a quote mark in front. */
export const csv = (rows: (string | number)[][]) => `\ufeff${rows.map((r) => r.map((v) => { const s = typeof v === 'string' && /^[=+@\t\r-]/.test(v) ? `'${v}` : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n')}\r\n`;

/** Who made a piece of music, as far as the film knows. */
export function maker(p: Project, c: AudioClip): string {
  if (c.source.type === 'music' || c.source.type === 'sfx') return 'Made by the studio’s own synthesiser';
  const a = c.source.type === 'asset' ? p.assets.find((x) => x.id === (c.source as { assetId: string }).assetId) : null;
  return a?.rights?.owner || (a?.provenance.origin === 'gateway' ? `Generated with ${a.provenance.model ?? 'a model'}` : 'To be filled in');
}
/** The list of music that broadcasters send on to collecting societies. */
export function cueSheet(p: Project, r: Rate): string {
  const all = spans(p), end = filmLength(p), from = oneHour(r);
  const rows = p.audio.filter((c) => c.track === 'music' && c.source.type !== 'silent').map((c) => ({ c, at: clipStart(p, c, all) })).filter((x): x is { c: AudioClip; at: number } => x.at !== null && x.at < end).sort((a, b) => a.at - b.at);
  return csv([['Cue', 'Title', 'Starts', 'Ends', 'Length', 'Use', 'Composer', 'Licence'], ...rows.map(({ c, at }, i) => { const to = Math.min(end, at + c.duration), a = c.source.type === 'asset' ? p.assets.find((x) => x.id === (c.source as { assetId: string }).assetId) : null; return [i + 1, c.name || (c.source.type === 'music' ? c.source.mood : 'Music'), toTimecode(from + at, r), toTimecode(from + to, r), toTimecode(to - at, r), 'Background, instrumental', maker(p, c), a ? a.rights?.licence ?? 'To be filled in' : 'No outside rights'] as (string | number)[]; })]);
}

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
export const PAPER = 'body{font:16px/1.5 Inter,"Helvetica Neue",Arial,sans-serif;max-width:860px;margin:40px auto;padding:0 20px;color:#1d1b22;background:#fff}h1{font-size:28px;margin:0 0 4px}h2{font-size:18px;margin:32px 0 8px}p{margin:0 0 12px}table{border-collapse:collapse;width:100%}td,th{text-align:left;vertical-align:top;padding:7px 14px 7px 0;border-bottom:1px solid #e4e1ea;overflow-wrap:anywhere}th{font-weight:600}.no{color:#a3231c;font-weight:600}.yes{color:#1c6b3c;font-weight:600}.dim{color:#6a6573}@media print{body{margin:0}}';
export const sheet = (title: string, body: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>${PAPER}</style><h1>${esc(title)}</h1>${body}</html>`;
export const table = (head: string[], rows: string[][]) => `<table>${head.length ? `<tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>` : ''}${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
export { esc };

/** The delivery on one page: what it is, how it measured, and what lies in the folder. */
export function page(d: DeliveryRecord): string {
  const bad = d.checks.filter((c) => c.ok === false).length;
  return sheet(d.name, `<p class="dim">${esc(d.to)}, ${esc(d.when.slice(0, 10))}. The file starts at ${d.start}, and the film at 01:00:00.</p><p>${bad ? `<span class="no">${bad} thing${bad > 1 ? 's' : ''} to look at before it is sent.</span>` : '<span class="yes">Everything that was measured is as this destination asks.</span>'}</p>
<h2>Checked</h2>${table([], d.checks.map((c) => [esc(c.what), c.ok === null ? '<span class="dim">Not needed</span>' : c.ok ? '<span class="yes">Yes</span>' : '<span class="no">Look</span>', esc(c.text)]))}
<h2>The film</h2>${table([], d.facts.map(([a, b]) => [esc(a), esc(b)]))}
<h2>Files</h2>${table([], d.files.map((f) => [esc(f.name), esc(f.what)]))}`);
}

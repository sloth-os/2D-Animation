import { checkFilm } from '../engine/check.ts';
import { spans } from '../engine/film.ts';
import type { Project } from '../engine/types.ts';
import { DEPTHS, drawLarge, lookAt, plan, type Ask, type Depth } from './look.ts';
import { checkFile, CHECKS, fold, measureSound, Watcher, type Busy } from './measure.ts';
import { clock, finding, type Finding, type Review, type Source } from './types.ts';

export interface ReviewOptions {
  /** The film behind a file, so that its own mistakes are found too. */
  project?: Project;
  brief?: string;
  /** False when a silent film is meant to be silent. */
  sound?: boolean;
  /** Without a model, only what can be counted is checked. */
  model?: { ask: Ask; name: string; depth: Depth };
  signal?: AbortSignal;
  onProgress?(stage: 'frames' | 'sound' | 'pictures' | 'looking', done: number, total: number): void;
}
export interface Measured { review: Review; busy: Busy[] }
const SERIOUS = { blocker: 0, issue: 1, note: 2 };
export const inOrder = (a: Finding[]) => [...a].sort((x, y) => SERIOUS[x.level] - SERIOUS[y.level] || (x.at ?? -1) - (y.at ?? -1));

/** Count what can be counted, on every frame. */
export async function measure(source: Source, o: ReviewOptions = {}): Promise<Measured> {
  const w = new Watcher(source.small, source.fps), total = Math.max(1, Math.round(source.seconds * source.fps)); let n = 0;
  for await (const g of source.watch({ signal: o.signal })) { w.frame(g); if (++n % 12 === 0) { o.onProgress?.('frames', Math.min(n, total), total); await new Promise((r) => setTimeout(r)); } }
  const seconds = n / source.fps || source.seconds, seen = w.done(); o.onProgress?.('sound', 0, 1);
  const pcm = await source.sound(), heard = measureSound(pcm, seconds, o.sound ?? (o.project ? o.project.audio.length > 0 : false)), findings = [...checkFile(source), ...seen.findings, ...heard.findings];
  if (o.project) { const all = spans(o.project), own = checkFilm(o.project).filter((i) => i.scene || !/no sound/i.test(i.text)).map((i) => finding({ level: i.level === 'problem' ? 'issue' : 'note', kind: 'film', source: 'measured', ...(i.scene && { at: (all[parseInt(i.scene, 10) - 1]?.start ?? 0) / o.project!.fps }), text: `${i.scene ? `Scene ${i.scene}: ` : ''}${i.text}` })); findings.push(...fold(own)); }
  const sorted = inOrder(findings), shown = sorted.filter((f) => f.at !== undefined && !['loudness', 'silence', 'clipping', 'length', 'sound'].includes(f.kind)).slice(0, 24);
  for (const [i, f] of shown.entries()) { o.signal?.throwIfAborted(); o.onProgress?.('pictures', i, shown.length); f.picture = await drawLarge(source, f.until && f.kind !== 'pace' ? (f.at! + f.until) / 2 : f.at!, 480, 0.75); }
  return { busy: seen.busy, review: { format: '2d-animation-review', version: 1, name: source.name, when: new Date().toISOString(), seconds, width: source.width, height: source.height, fps: source.fps, file: source.file, ...(o.brief && { brief: o.brief }), findings: sorted, shots: seen.shots, sound: heard.sound, looked: null, checks: source.file ? [...CHECKS, 'file format'] : CHECKS } };
}
/** How many pictures a model will be sent at most, to say so before anything is sent. */
export const picturesFor = (m: Measured, depth: Depth) => { const n = plan(m.review.shots, m.review.seconds, m.busy, DEPTHS[depth].sheets, m.review.fps).length; return { least: n, most: n + DEPTHS[depth].second }; };

/** Let a model look at the pictures of a film that was measured. */
export async function look(source: Source, m: Measured, o: ReviewOptions & { model: NonNullable<ReviewOptions['model']> }): Promise<Review> {
  const { sheets, second } = DEPTHS[o.model.depth], pages = plan(m.review.shots, m.review.seconds, m.busy, sheets, source.fps);
  const r = await lookAt(source, pages, { ask: o.model.ask, brief: o.brief, second, signal: o.signal, onProgress: (d, t) => o.onProgress?.('looking', d, t) });
  if (r.lost === pages.length) throw new Error('The model’s answers could not be read. Try another model that can see pictures.');
  return { ...m.review, when: new Date().toISOString(), findings: inOrder([...m.review.findings.filter((f) => f.source === 'measured'), ...r.findings]), looked: { model: o.model.name, pictures: r.pictures, moments: pages.reduce((n, p) => n + p.cells.length, 0), lost: r.lost, ...(r.cost && { cost: r.cost }) } };
}
export async function review(source: Source, o: ReviewOptions = {}): Promise<Review> {
  const m = await measure(source, o); return o.model ? look(source, m, o as never) : m.review;
}

export function verdict(r: Review): { level: Finding['level'] | 'good'; title: string; text: string } {
  const open = r.findings.filter((f) => !f.dismissed), n = (l: Finding['level']) => open.filter((f) => f.level === l).length, b = n('blocker'), i = n('issue'), s = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const how = r.looked ? `Every frame was measured, and a model looked at ${r.looked.moments} moments. Neither watched the film in motion, so watch it once yourself before you send it.` : 'Every frame was measured. Nobody has looked at the pictures yet, so a badly drawn hand or a wrong word would not show here.';
  if (b) return { level: 'blocker', title: `${s(b, 'thing', 'things')} to fix before you send it${i ? `, and ${i} to check` : ''}`, text: how };
  if (i) return { level: 'issue', title: `${s(i, 'thing', 'things')} to check before you send it`, text: how };
  return { level: 'good', title: 'Nothing found that should hold it back', text: how };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), LABEL = { blocker: 'Fix', issue: 'Check', note: 'Note' };
/** The review as one page that opens anywhere, with its pictures inside. */
export function reviewPage(r: Review): string {
  const v = verdict(r), item = (f: Finding) => `<li class="${f.level}${f.dismissed ? ' off' : ''}">${f.picture && /^image\/(jpeg|png|webp)$/.test(f.picture.mimeType) && /^[A-Za-z0-9+/=]+$/.test(f.picture.data) ? `<img alt="The picture at ${clock(f.at ?? 0)}" src="data:${f.picture.mimeType};base64,${f.picture.data}">` : ''}<div><p class="top"><b>${LABEL[f.level]}</b>${f.at === undefined ? 'Whole film' : clock(f.at) + (f.until && f.until - f.at > 0.5 ? ` to ${clock(f.until)}` : '')}${f.source === 'seen' ? `<i>${f.unsure ? 'seen by the model, not confirmed' : 'seen by the model twice'}</i>` : ''}${f.dismissed ? '<i>marked as fine</i>' : ''}</p><p>${esc(f.text)}</p>${f.fix ? `<p class="fix">${esc(f.fix)}</p>` : ''}${f.more?.length ? `<p class="fix">Also at ${f.more.slice(0, 20).map(clock).join(', ')}${f.more.length > 20 ? ' and more' : ''}</p>` : ''}</div></li>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>Review of ${esc(r.name)}</title><style>
:root{color-scheme:light dark;--bg:#fbfaf7;--ink:#26222e;--soft:#6a6475;--line:#dedae3;--card:#fff;--fix:#b3261e;--check:#8a5a00;--note:#4b5a73}@media(prefers-color-scheme:dark){:root{--bg:#17151c;--ink:#f0edf5;--soft:#aaa3b6;--line:#393442;--card:#211e28;--fix:#ff9a8f;--check:#ffc861;--note:#a9bbdb}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}main{max-width:820px;margin:0 auto;padding:32px 20px}h1{font-size:26px;margin:0 0 4px;line-height:1.25}h2{font-size:18px;margin:28px 0 8px}.soft,.fix{color:var(--soft)}ul{list-style:none;padding:0;margin:0;display:grid;gap:12px}li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;display:flex;gap:14px;flex-wrap:wrap}li img{width:240px;max-width:100%;border-radius:8px;align-self:flex-start}li div{flex:1;min-width:220px}p{margin:0 0 6px}.top{font-size:14px;color:var(--soft);display:flex;gap:10px;flex-wrap:wrap}.top b{color:var(--note)}.blocker .top b{color:var(--fix)}.issue .top b{color:var(--check)}.top i{font-style:normal}.off{opacity:.55}dl{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:0}dt{color:var(--soft)}dd{margin:0}</style></head><body><main>
<p class="soft">${esc(r.name)}</p><h1>${esc(v.title)}</h1><p>${esc(v.text)}</p>
${r.findings.length ? `<h2>What was found</h2><ul>${r.findings.map(item).join('')}</ul>` : ''}
<h2>The film</h2><dl><dt>Length</dt><dd>${clock(r.seconds)}, ${r.shots.length} ${r.shots.length === 1 ? 'shot' : 'shots'}</dd><dt>Picture</dt><dd>${r.width} by ${r.height}, ${r.fps} frames a second${r.file ? `, ${esc(r.file.video.toUpperCase())}` : ''}</dd><dt>Sound</dt><dd>${r.sound ? `${r.sound.loudness} LUFS, peak ${r.sound.peak} dB` : 'none'}</dd><dt>Counted</dt><dd>${esc(r.checks.join(', '))}</dd><dt>Looked at</dt><dd>${r.looked ? `${r.looked.moments} moments, by ${esc(r.looked.model)}${r.looked.lost ? `. ${r.looked.lost} answers could not be read` : ''}` : 'no model was asked'}</dd></dl>
<p class="soft">${esc(new Date(r.when).toUTCString())}</p></main></body></html>`;
}

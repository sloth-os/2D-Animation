import type { Studio } from '../studio.ts';
import { db } from '../storage/db.ts';
import type { Depth } from './look.ts';
import type { Measured } from './review.ts';
import type { Review, Source } from './types.ts';

export type Subject = { kind: 'film' } | { kind: 'file'; blob: Blob; name: string; /** Where it lies in the asset folder. */ path?: string };
/** The review in progress: what is being checked, how far it is, and what came out. */
export class Desk {
  subject: Subject = { kind: 'film' }; stage = ''; done = 0; total = 0; error = ''; review: Review | null = null;
  private s: Studio; private source: Source | null = null; private measured: Measured | null = null; private stopper: AbortController | null = null; private film = ''; private version = -1;
  constructor(s: Studio) { this.s = s; }
  get busy() { return !!this.stopper; }
  /** The film was changed after it was reviewed. */
  get stale() { return this.subject.kind === 'film' && !!this.review && this.version >= 0 && this.version !== this.s.store.version; }
  stop() { this.stopper?.abort(); }
  /** Bring back the last review of the open film. */
  async recall() { const id = this.s.project.id; if (this.busy || this.film === id || this.subject.kind === 'file') return; this.film = id; this.clear(); const r = await db.get<Review>('settings', `review:${id}`).catch(() => undefined); if (r?.format === '2d-animation-review' && !this.review && this.film === id) { this.review = r; this.version = -1; this.s.emit(); } }
  choose(subject: Subject) { this.stop(); this.clear(); this.subject = subject; this.film = subject.kind === 'film' ? '' : 'file'; this.s.emit(); if (subject.kind === 'film') void this.recall(); }
  private clear() { this.source?.close?.(); this.source = null; this.measured = null; this.review = null; this.error = ''; this.version = -1; }
  private async run(work: (signal: AbortSignal) => Promise<void>) {
    if (this.busy) return; this.stopper = new AbortController(); this.error = ''; this.s.stop(); this.s.emit(); const { signal } = this.stopper;
    try { await work(signal); await this.keep(); } catch (e) { if (!signal.aborted) this.error = e instanceof Error ? e.message : 'The review did not work.'; }
    this.stopper = null; this.stage = ''; this.s.emit();
  }
  private report = (stage: string, done: number, total: number) => { this.stage = { frames: 'Measuring every frame', sound: 'Listening', pictures: 'Drawing the moments', looking: 'The model is looking' }[stage] ?? ''; this.done = done; this.total = total; this.s.emit(); };
  measure = () => this.run(async (signal) => {
    const [{ measure }, { openFilm, videoFile }] = await Promise.all([import('./review.ts'), import('./browser.ts')]), old = this.review, p = this.s.project; this.stage = 'Opening'; this.s.emit(); this.source?.close?.();
    if (this.subject.kind === 'film') await this.s.media.load(p); this.version = this.s.store.version;
    this.source = this.subject.kind === 'film' ? openFilm(p, this.s.media) : await videoFile(this.subject.blob, this.subject.name);
    this.measured = await measure(this.source, { ...(this.subject.kind === 'film' ? { project: p } : {}), signal, onProgress: this.report }); this.review = this.remember(this.measured.review, old);
  });
  /** What was marked as fine stays fine in the next review. */
  private remember(r: Review, old: Review | null): Review { for (const f of r.findings) if (old?.findings.some((o) => o.dismissed && o.kind === f.kind && Math.abs((o.at ?? -1) - (f.at ?? -1)) < 0.5)) f.dismissed = true; return r; }
  async pictures(depth: Depth) { if (!this.measured) return null; const { picturesFor } = await import('./review.ts'); return picturesFor(this.measured, depth); }
  get canLook() { return !!this.measured && !!this.source && !this.stale; }
  look = (depth: Depth, brief: string) => this.run(async (signal) => {
    if (!this.source || !this.measured) throw new Error('Check it first.'); const [{ look }, { askModel }, { connect }] = await Promise.all([import('./review.ts'), import('./look.ts'), import('../agents/models.ts')]), c = await connect(this.s.settings.brain);
    this.review = this.remember(await look(this.source, this.measured, { brief: brief.trim() || undefined, signal, onProgress: this.report, model: { ask: askModel(c), name: c.model.name || c.model.id, depth } }), this.review);
  });
  toggle(id: string) { const f = this.review?.findings.find((x) => x.id === id); if (f) { f.dismissed = !f.dismissed; void this.keep(); this.s.emit(); } }
  private async keep() {
    if (!this.review) return; if (this.subject.kind === 'film') { await db.set(`review:${this.s.project.id}`, this.review).catch(() => {}); return; }
    // Beside a deliverable, the review is a file too, so that whoever gets the folder gets both.
    if (this.subject.path && this.s.shelf) { const { reviewPage } = await import('./review.ts'), name = this.subject.path.replace(/\.[^.]+$/, ''); const put = (path: string, blob: Blob): Promise<unknown> => (this.s.keeper ? this.s.keeper.post(path, blob) : this.s.shelf!.put(path, blob)); await put(`${name}.review.html`, new Blob([reviewPage(this.review)], { type: 'text/html' })).catch((e) => { this.error = `The review could not be saved beside the file: ${e.message}`; }); await put(`${name}.review.json`, new Blob([JSON.stringify(this.review)], { type: 'application/json' })).catch(() => {}); }
  }
  async page() { const { reviewPage } = await import('./review.ts'); return new Blob([reviewPage(this.review!)], { type: 'text/html' }); }
  /** The open findings in words, for the crew to work on. */
  async forCrew() { const { describe } = await import('./measure.ts'); return `The film was reviewed. Look at each of these moments, and mend what is really wrong. Leave alone what is meant to be so, and say which is which.\n${this.review!.findings.filter((f) => !f.dismissed).slice(0, 30).map((f) => `- ${describe(f)}`).join('\n')}`; }
}

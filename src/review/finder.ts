import type { Detail } from '../engine/details.ts';
import type { Studio } from '../studio.ts';

/** The search for what is painted in the film's pictures, while it runs. */
export class Finder {
  stage = ''; done = 0; total = 0; error = ''; /** What the last search could not find again, for its picture. */ unsure: { assetId: string; names: string[] } | null = null;
  private s: Studio; private stopper: AbortController | null = null;
  constructor(s: Studio) { this.s = s; }
  get busy() { return !!this.stopper; }
  stop() { this.stopper?.abort(); }
  /** Look at some pictures and name what the lines speak of. What was found before a stop or a fault is kept, because it was paid for. */
  async run(ids: string[]) {
    if (this.busy) return; const stopper = (this.stopper = new AbortController()), film = this.s.project.id, found: { id: string; details: Detail[] }[] = [], unsure: string[] = []; let cost = 0; this.error = ''; this.unsure = null; this.stage = 'Asking the model'; this.done = 0; this.total = ids.length; this.s.emit();
    try {
      const [{ addDetails, findDetails }, { askModel }, { connect }] = await Promise.all([import('./find.ts'), import('./look.ts'), import('../agents/models.ts')]), ask = askModel(await connect(this.s.settings.brain)); await this.s.media.load(this.s.project);
      try {
        for (const [i, id] of ids.entries()) { const r = await findDetails(this.s.project, id, this.s.sight, { ask, signal: stopper.signal, onProgress: (d, t) => { this.stage = ids.length > 1 ? `Picture ${i + 1} of ${ids.length}` : d < t ? 'Looking closely at each thing' : 'Done'; this.done = i + d / t; this.s.emit(); } }); cost += r.cost; unsure.push(...r.unsure); if (r.details.length) found.push({ id, details: r.details }); }
      } finally { if (found.length && this.s.project.id === film) this.s.store.update('Find what is painted', (d) => { for (const f of found) addDetails(d, f.id, f.details); }); }
      if (unsure.length && ids.length === 1) this.unsure = { assetId: ids[0], names: unsure };
      const names = found.flatMap((f) => f.details.map((d) => d.name.split(',')[0])), paid = cost >= 0.005 ? ` It cost about $${cost.toFixed(2)}.` : cost ? ' It cost less than a cent.' : '';
      if (names.length) this.s.note(`Found: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}.${paid}`, 'info', { label: 'Undo', run: () => this.s.store.undo() }); else this.s.note(`Nothing new was found.${paid}`);
    } catch (e) { if (!stopper.signal.aborted) this.error = e instanceof Error ? e.message : 'The search did not work.'; }
    this.stopper = null; this.stage = ''; this.s.emit();
  }
}

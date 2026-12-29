import type { Order } from '../deliver/deliver.ts';
import type { DeliveryRecord } from '../deliver/papers.ts';
import type { Project } from '../engine/types.ts';
import type { Media } from '../state/media.ts';
import { chooseFolder, deliverHere, type Folder } from './deliver.ts';
import { fileName } from './other.ts';

export interface Made { name: string; what: string; size: number }
/** One delivery at a time. It goes on when its window is closed, and works from the film as it was when it began. */
export class Dispatch {
  run: { what: string; done: number; total: number; film: string } | null = null; record: DeliveryRecord | null = null; folder: Folder | null = null; made: Made[] = []; error = '';
  private stopper: AbortController | null = null; private changed: () => void;
  constructor(changed: () => void) { this.changed = changed; }
  async start(p: Project, media: Media, order: Order, id: string) {
    if (this.run) return; this.error = ''; let folder: Folder;
    // The folder is asked for first, while the browser still counts the click.
    try { folder = await chooseFolder(fileName(p.name, ` for ${id}`)); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) this.error = e instanceof Error ? e.message : 'The folder could not be opened.'; this.changed(); return; }
    const stop = this.stopper = new AbortController(), made: Made[] = [], leave = (e: BeforeUnloadEvent) => e.preventDefault(); let told = 0;
    this.record = null; this.made = []; this.folder = folder; this.run = { what: 'Getting ready', done: 0, total: 1, film: p.name }; this.changed(); window.addEventListener('beforeunload', leave);
    try {
      await media.load(p);
      const watch: Folder = { ...folder, put: async (name) => { const f = await folder.put(name); let size = 0; return { write: (b) => { size += b instanceof Blob ? b.size : b.length; return f.write(b); }, at: f.at, close: async () => { await f.close(); made.push({ name, what: '', size }); } }; } };
      this.record = await deliverHere(p, media, order, watch, { signal: stop.signal, progress: (what, done, total) => { this.run = { what, done, total, film: p.name }; const now = Date.now(); if (now - told > 150 || done === total) { told = now; this.changed(); } } });
      this.made = made.map((m) => ({ ...m, what: this.record!.files.find((f) => f.name === m.name)?.what ?? '' }));
    } catch (e) { if (!stop.signal.aborted) { console.error(e); this.error = e instanceof Error ? e.message : 'The delivery could not be finished.'; } }
    window.removeEventListener('beforeunload', leave); this.run = null; this.changed();
  }
  stop() { this.stopper?.abort(); }
}

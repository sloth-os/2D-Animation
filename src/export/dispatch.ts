import type { Order } from '../deliver/deliver.ts';
import type { DeliveryRecord } from '../deliver/papers.ts';
import { variant, variantName, type Variant } from '../deliver/variants.ts';
import type { Project } from '../engine/types.ts';
import type { Media } from '../state/media.ts';
import { chooseFolder, deliverHere, type Folder } from './deliver.ts';
import { fileName } from './other.ts';

export interface Made { name: string; what: string; size: number }
/** One delivery at a time. It goes on when its window is closed, and works from the film as it was when it began. */
export class Dispatch {
  run: { what: string; done: number; total: number; film: string } | null = null; records: { name: string; record: DeliveryRecord }[] = []; folder: Folder | null = null; made: Made[] = []; error = '';
  private stopper: AbortController | null = null; private changed: () => void; private done: (text: string) => void;
  constructor(changed: () => void, done: (text: string) => void = () => {}) { this.changed = changed; this.done = done; }
  async start(p: Project, media: Media, order: Order, id: string, variants: Variant[] = [{ view: null, tongue: null }]) {
    if (this.run) return; this.error = ''; let folder: Folder;
    // The folder is asked for first, while the browser still counts the click.
    try { folder = await chooseFolder(fileName(p.name, ` for ${id}`)); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) this.error = e instanceof Error ? e.message : 'The folder could not be opened.'; this.changed(); return; }
    const stop = this.stopper = new AbortController(), made: Made[] = [], leave = (e: BeforeUnloadEvent) => e.preventDefault(); let told = 0;
    this.records = []; this.made = []; this.folder = folder; this.run = { what: 'Getting ready', done: 0, total: 1, film: p.name }; this.changed(); window.addEventListener('beforeunload', leave);
    try {
      await media.load(p);
      let into = ''; const watch: Folder = { ...folder, put: async (short) => { const name = into + short; const f = await folder.put(name); let size = 0; return { write: (b) => { size += b instanceof Blob ? b.size : b.length; return f.write(b); }, at: f.at, close: async () => { await f.close(); made.push({ name, what: '', size }); } }; } };
      for (const [i, v] of variants.entries()) {
        const name = variantName(p, v), many = variants.length > 1; into = many ? `${name.replace(/[^\p{L}\p{N}. -]+/gu, 'x')}/` : ''; const before = made.length;
        const record = await deliverHere(variant(p, v), media, order, watch, { signal: stop.signal, progress: (what, done, total) => { this.run = { what: many ? `${name} (${i + 1} of ${variants.length}): ${what}` : what, done, total, film: p.name }; const now = Date.now(); if (now - told > 150 || done === total) { told = now; this.changed(); } } });
        this.records = [...this.records, { name: many ? name : '', record }]; this.made = [...this.made, ...made.slice(before).map((m) => ({ ...m, what: record.files.find((f) => into + f.name === m.name)?.what ?? '' }))];
      }
      this.done(`${id}, ${made.length} files`);
    } catch (e) { if (!stop.signal.aborted) { console.error(e); this.error = e instanceof DOMException && e.name === 'QuotaExceededError' ? (folder.picked ? 'The disk has no more room for the files.' : 'This browser has no more room for the files. Make fewer versions at once or a smaller picture, or use Chrome or Edge on a computer, which write straight into a folder of yours.') : e instanceof Error ? e.message : 'The delivery could not be finished.'; } }
    window.removeEventListener('beforeunload', leave); this.run = null; this.changed();
  }
  stop() { this.stopper?.abort(); }
}

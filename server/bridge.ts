import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Outcome } from '../src/tools/registry.ts';

interface Tab { id: string; res: ServerResponse; front: number }
/** Sends tool calls to the studio tab the person used last and waits for its answer. */
export class Bridge {
  private tabs = new Map<string, Tab>();
  private waiting = new Map<string, { resolve: (r: Outcome) => void; tab: string; timer: NodeJS.Timeout }>();
  private n = 0;
  private timeoutMs: number;
  constructor(timeoutMs = 30 * 60_000) { this.timeoutMs = timeoutMs; }
  get connected() { return this.tabs.size > 0; }

  open(id: string, req: IncomingMessage, res: ServerResponse) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write(': hello\n\n');
    this.tabs.get(id)?.res.end();
    const tab = { id, res, front: Date.now() }; this.tabs.set(id, tab);
    const beat = setInterval(() => res.write(': beat\n\n'), 15_000);
    req.on('close', () => {
      clearInterval(beat);
      if (this.tabs.get(id) !== tab) return;
      this.tabs.delete(id);
      for (const [call, w] of this.waiting) if (w.tab === id) this.finish(call, { text: 'The studio tab was closed before it answered.', isError: true });
    });
  }
  focus(id: string) { const t = this.tabs.get(id); if (t) t.front = Date.now(); }
  result(tab: string, id: string, r: Outcome) { if (this.waiting.get(id)?.tab === tab) this.finish(id, r); }
  private finish(id: string, r: Outcome) { const w = this.waiting.get(id); if (w) { clearTimeout(w.timer); this.waiting.delete(id); w.resolve(r); } }

  call(name: string, args: unknown, signal?: AbortSignal): Promise<Outcome> {
    const tab = [...this.tabs.values()].sort((a, b) => b.front - a.front)[0];
    if (!tab) return Promise.resolve({ text: 'No film is open. Open the studio in a browser first.', isError: true });
    const id = `c${++this.n}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.finish(id, { text: 'The studio did not answer in time.', isError: true }), this.timeoutMs);
      this.waiting.set(id, { resolve, tab: tab.id, timer });
      signal?.addEventListener('abort', () => this.finish(id, { text: 'Cancelled.', isError: true }), { once: true });
      tab.res.write(`event: call\ndata: ${JSON.stringify({ id, name, args })}\n\n`);
    });
  }
}

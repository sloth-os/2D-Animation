import type { GatewayHost } from '../tools/gateway-tools.ts';
import { allTools, findTool, runTool, type Outcome } from '../tools/registry.ts';

export interface Call { id: string; name: string; args: unknown }
export type BridgeState = 'off' | 'connecting' | 'on';

/** A call that can cost money waits for a yes in the studio, whoever sent it. */
async function answer(host: GatewayHost, call: Call, allow: (call: Call) => Promise<boolean>): Promise<Outcome> {
  if (findTool(call.name)?.spends && !(await allow(call))) return { text: 'The person using the studio declined this generation.', isError: true };
  return runTool(allTools, call.name, call.args, host);
}

/**
 * Lets MCP clients work on the film that is open in this tab. The companion server owns the MCP endpoint and sends
 * each call here over server-sent events; the tab runs it on the live film and posts the answer back.
 */
export function startBridge(host: GatewayHost, on: (state: BridgeState) => void, allow: (call: Call) => Promise<boolean>, onCall: (call: Call, ok: boolean) => void): () => void {
  const tab = Math.random().toString(36).slice(2), source = new EventSource(`/bridge/events?tab=${tab}`);
  const post = (path: string, body: unknown) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  source.onopen = () => on('on');
  source.onerror = () => on(source.readyState === EventSource.CLOSED ? 'off' : 'connecting');
  source.addEventListener('call', async (e) => {
    const call: Call = JSON.parse((e as MessageEvent).data), r = await answer(host, call, allow);
    onCall(call, !r.isError);
    await post('/bridge/result', { tab, id: call.id, ...r }).catch(() => {});
  });
  const front = () => { if (document.visibilityState === 'visible') void post('/bridge/focus', { tab }).catch(() => {}); };
  document.addEventListener('visibilitychange', front); window.addEventListener('focus', front);
  return () => { source.close(); document.removeEventListener('visibilitychange', front); window.removeEventListener('focus', front); on('off'); };
}

/**
 * WebMCP: a browser that has the draft `document.modelContext` API can call the same tools with no server at all.
 * Returns null where the browser does not have it.
 */
export function registerWebMcp(host: GatewayHost, allow: (call: Call) => Promise<boolean>, onCall: (call: Call, ok: boolean) => void): (() => void) | null {
  const context = (document as any).modelContext ?? (navigator as any).modelContext;
  if (typeof context?.registerTool !== 'function') return null;
  const stop = new AbortController();
  for (const t of allTools) {
    try {
      void Promise.resolve(context.registerTool({
        name: t.name, description: t.description, inputSchema: t.parameters, annotations: { readOnlyHint: !!t.readOnly, consequentialHint: !!t.spends },
        execute: async (args: unknown, extra?: { signal?: AbortSignal }) => {
          const r = await answer(Object.assign(Object.create(host), { signal: extra?.signal }) as GatewayHost, { id: '', name: t.name, args }, allow);
          onCall({ id: '', name: t.name, args }, !r.isError);
          return { content: [{ type: 'text', text: r.text }, ...(r.images ?? []).map((i) => ({ type: 'image', ...i }))], isError: !!r.isError };
        },
      }, { signal: stop.signal })).catch(() => {});
    } catch { return null; }
  }
  return () => stop.abort();
}

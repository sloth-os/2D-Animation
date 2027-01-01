import { betweenTools } from './between-tools.ts';
import { cameraTools } from './camera-tools.ts';
import { drawTools } from './draw-tools.ts';
import { filmTools, ToolError, type Tool, type ToolHost, type ToolResult } from './film-tools.ts';
import { faceTools } from './face-tools.ts';
import { gatewayTools, type GatewayHost } from './gateway-tools.ts';
import { motionTools } from './motion-tools.ts';
import { productionTools } from './production-tools.ts';
import { puppetTools } from './puppet-tools.ts';
import { validate } from './schema.ts';
import { holdTools } from './hold-tools.ts';
import { setTools } from './set-tools.ts';
import { actionTools } from './action-tools.ts';
import { powerTools } from './power-tools.ts';
import { physicsTools } from './physics-tools.ts';

/** Every tool, for the built-in agents, MCP and WebMCP alike. */
export const allTools: Tool<GatewayHost>[] = [...(physicsTools as Tool<GatewayHost>[]), ...(faceTools as Tool<GatewayHost>[]), ...(productionTools as Tool<GatewayHost>[]), ...(filmTools as Tool<GatewayHost>[]), ...(drawTools as Tool<GatewayHost>[]), ...(motionTools as Tool<GatewayHost>[]), ...(puppetTools as Tool<GatewayHost>[]), ...(setTools as Tool<GatewayHost>[]), ...(actionTools as Tool<GatewayHost>[]), ...(powerTools as Tool<GatewayHost>[]), ...(holdTools as Tool<GatewayHost>[]), ...(cameraTools as Tool<GatewayHost>[]), ...(betweenTools as Tool<GatewayHost>[]), ...gatewayTools];
export const findTool = (name: string) => allTools.find((t) => t.name === name);

export type Outcome = ToolResult & { isError?: boolean };

/** Run a tool. A mistake comes back as words the caller can act on, never as a crash. */
export async function runTool<H extends ToolHost>(tools: Tool<H>[], name: string, args: unknown, host: H): Promise<Outcome> {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return { text: `There is no tool "${name}".`, isError: true };
  const input = tool.external ? args ?? {} : dropNulls(args ?? {}), bad = tool.external ? null : validate(tool.parameters, input);
  if (bad) return { text: bad, isError: true };
  if (host.store?.locked && !tool.readOnly) return { text: `${host.store.locked} The film can only be looked at.`, isError: true };
  try { return await tool.run(input, host); }
  catch (error) {
    if (host.signal?.aborted) return { text: 'Stopped.', isError: true };
    if (!(error instanceof ToolError) && !(error instanceof Error && error.name === 'GatewayError')) console.error(error);
    return { text: error instanceof Error ? error.message : String(error), isError: true };
  }
}
/** Models often send null for "not given". */
function dropNulls(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(dropNulls);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, dropNulls(x)]));
  return v;
}

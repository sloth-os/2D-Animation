import { fromJsonSchema, McpServer } from '@modelcontextprotocol/server';
import type { Outcome } from '../src/tools/registry.ts';
import type { Tool } from '../src/tools/film-tools.ts';

export type CallTool = (name: string, args: unknown, signal?: AbortSignal) => Promise<Outcome>;
const GUIDE = `2D Animation Studio makes 2D animated films, motion graphics, data stories, explainers, promos and interface demos. Read the film with get_film and what can be drawn offline with list_library. Then cast characters (add_character), add scenes, stage them back to front (add_prop, place_character), direct the acting (direct_character), animate layers or the camera (animate), and add lines and sound. For motion graphics read list_motion, choose a theme (set_theme), and build scenes with add_template, add_chart, add_diagram, add_code, add_formula, add_plot and add_screen; what happens inside them over time are cues (set_cues). Look at your work with look and check_film. Times are seconds; positions are pixels, y down. Tools named generate_* ask mm-gateway for material and can cost money.`;

/** A fresh MCP server over the studio's tools. The SDK serves it to old and new protocol versions alike. */
export function mcpServer(tools: Tool<any>[], call: CallTool): McpServer {
  const server = new McpServer({ name: '2d-animation-studio', title: '2D Animation Studio', version: '0.1.0' }, { instructions: GUIDE });
  for (const t of tools) {
    server.registerTool(t.name, {
      title: t.title, description: t.description, inputSchema: fromJsonSchema<Record<string, unknown>>(t.parameters as never),
      annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: !!t.destructive, openWorldHint: !!t.spends },
    }, async (args: Record<string, unknown>, ctx: any) => {
      const r = await call(t.name, args, ctx?.mcpReq?.signal ?? ctx?.signal);
      return { content: [{ type: 'text' as const, text: r.text }, ...(r.images ?? []).map((i) => ({ type: 'image' as const, data: i.data, mimeType: i.mimeType }))], isError: !!r.isError };
    });
  }
  return server;
}

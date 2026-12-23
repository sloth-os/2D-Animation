import type { Tool, ToolImage } from '../tools/film-tools.ts';
import type { GatewayHost } from '../tools/gateway-tools.ts';
import { ToolError } from '../tools/film-tools.ts';
import type { Schema } from '../tools/schema.ts';

/** Another MCP server whose tools the agents may use, such as a stock-art library or a story database. */
export interface McpServerSettings { id: string; name: string; url: string; token?: string; enabled: boolean }
export interface McpConnection { tools: Tool<GatewayHost>[]; close(): Promise<void> }

export async function connectMcp(server: McpServerSettings): Promise<McpConnection> {
  const { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client');
  const client = new Client({ name: '2d-animation-studio', version: '0.1.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(server.url, location.href), server.token ? { requestInit: { headers: { authorization: `Bearer ${server.token}` } } } : undefined));
  const { tools } = await client.listTools(), prefix = server.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || 'mcp';
  return {
    close: () => client.close(),
    tools: tools.map((t) => ({
      name: `${prefix}__${t.name}`.slice(0, 64), title: `${server.name}: ${t.title ?? t.name}`, description: `From the MCP server "${server.name}". ${t.description ?? ''}`.slice(0, 1000), parameters: t.inputSchema as Schema, external: true, readOnly: t.annotations?.readOnlyHint,
      run: async (args: Record<string, unknown>, host: GatewayHost) => {
        const r = await client.callTool({ name: t.name, arguments: args }, { signal: host.signal }) as { content?: any[]; isError?: boolean; structuredContent?: unknown };
        const text = (r.content ?? []).map((c) => (c.type === 'text' ? c.text : c.type === 'resource_link' ? c.uri : '')).filter(Boolean).join('\n') || (r.structuredContent ? JSON.stringify(r.structuredContent) : 'Done.');
        if (r.isError) throw new ToolError(text);
        const images: ToolImage[] = (r.content ?? []).filter((c) => c.type === 'image').map((c) => ({ data: c.data, mimeType: c.mimeType }));
        return { text, images };
      },
    })),
  };
}

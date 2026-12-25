import { homedir } from 'node:os';
import { join } from 'node:path';

/** Settings of the companion server, from the environment. Every one is optional. */
export interface Config {
  host: string; port: number;
  /** Host names a browser may use to reach the server, besides this computer's own. */
  allowedHosts: string[];
  gatewayUrl: string; gatewayKey: string;
  llmUrl: string; llmKey: string; llmModel: string;
  /** Other MCP servers offered to the agents: {"name": {"url": "...", "headers": {...}}}. */
  mcpServers: Record<string, { url: string; headers?: Record<string, string> }>;
  /** The asset folder: where it is, and who may open it over the network (WebDAV, at /dav/). */
  files: string; davUser: string; davPassword: string; davWrite: boolean; davOff: boolean;
  /** Somebody's WebDAV server for the material of the films made here, with its sign-in, and the hosts the editor may name itself. */
  webdavUrl: string; webdavUser: string; webdavPassword: string; webdavToken: string; webdavHosts: string[];
}
export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  let mcpServers: Config['mcpServers'] = {};
  if (env.STUDIO_MCP_SERVERS) {
    try { mcpServers = JSON.parse(env.STUDIO_MCP_SERVERS); } catch { throw new Error('STUDIO_MCP_SERVERS is not valid JSON.'); }
  }
  const url = (v = '') => v.trim().replace(/\/+$/, '');
  return {
    host: env.HOST || '127.0.0.1', port: Number(env.PORT) || 5178, allowedHosts: (env.STUDIO_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    gatewayUrl: url(env.MM_GATEWAY_URL ?? 'http://127.0.0.1:8000'), gatewayKey: env.MM_GATEWAY_KEY ?? '', llmUrl: url(env.LLM_BASE_URL), llmKey: env.LLM_API_KEY ?? '', llmModel: env.LLM_MODEL ?? '', mcpServers,
    files: env.STUDIO_FILES?.trim() || join(homedir(), '2D Animation Studio'), davUser: env.STUDIO_DAV_USER || 'studio', davPassword: env.STUDIO_DAV_PASSWORD ?? '', davWrite: env.STUDIO_DAV !== 'read', davOff: env.STUDIO_DAV === 'off',
    webdavUrl: env.STUDIO_WEBDAV_URL?.trim() ? `${url(env.STUDIO_WEBDAV_URL)}/` : '', webdavUser: env.STUDIO_WEBDAV_USER ?? '', webdavPassword: env.STUDIO_WEBDAV_PASSWORD ?? '', webdavToken: env.STUDIO_WEBDAV_TOKEN ?? '', webdavHosts: (env.STUDIO_WEBDAV_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  };
}

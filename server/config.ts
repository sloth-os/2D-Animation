import { homedir } from 'node:os';
import { join } from 'node:path';
import { SOURCE } from '../src/about.ts';
import type { HouseSettings } from './house/house.ts';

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
  /** Accounts and shared films for several people. Off while no folder is given. */
  house: HouseSettings | null; /** Where the source of this studio lies, for whoever uses it over a network. Empty hides it, which the open license does not allow for a changed version. */ source: string;
}
function readHouse(env: Record<string, string | undefined>, url: (v?: string) => string): HouseSettings | null {
  const dir = env.STUDIO_HOUSE?.trim(); if (!dir) return null; const role = env.STUDIO_OIDC_JOIN?.trim() || 'viewer', domains = (env.STUDIO_OIDC_DOMAINS ?? '').split(',').map((s) => s.trim().toLowerCase().replace(/^@/, '')).filter(Boolean), issuer = env.STUDIO_OIDC_ISSUER?.trim(), address = url(env.STUDIO_URL);
  if (role !== 'viewer' && role !== 'maker') throw new Error('STUDIO_OIDC_JOIN is viewer or maker.'); if (issuer && (!env.STUDIO_OIDC_CLIENT || !env.STUDIO_OIDC_SECRET)) throw new Error('STUDIO_OIDC_ISSUER needs STUDIO_OIDC_CLIENT and STUDIO_OIDC_SECRET.'); if (issuer && !/^https:\/\//.test(issuer) && !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(issuer)) throw new Error('STUDIO_OIDC_ISSUER has to begin with https://.'); if (address && !/^https?:\/\/[^/]+$/.test(address)) throw new Error('STUDIO_URL is an address such as https://studio.example.'); if (env.STUDIO_PASSWORDS === 'off' && !issuer) throw new Error('STUDIO_PASSWORDS=off needs STUDIO_OIDC_ISSUER.');
  return { dir, url: address, idleHours: Number(env.STUDIO_IDLE_HOURS) || 12, second: env.STUDIO_SECOND_STEP === 'everybody', proxy: env.STUDIO_PROXY === 'yes', only: env.STUDIO_PASSWORDS === 'off', oidc: issuer ? { issuer, client: env.STUDIO_OIDC_CLIENT!, secret: env.STUDIO_OIDC_SECRET!, name: env.STUDIO_OIDC_NAME?.trim() || 'your studio account', trust: env.STUDIO_OIDC_TRUST === 'yes' } : null, join: domains.length ? { domains, role } : null };
}
export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  let mcpServers: Config['mcpServers'] = {};
  if (env.STUDIO_MCP_SERVERS) {
    try { mcpServers = JSON.parse(env.STUDIO_MCP_SERVERS); } catch { throw new Error('STUDIO_MCP_SERVERS is not valid JSON.'); }
  }
  const url = (v = '') => v.trim().replace(/\/+$/, '');
  return {
    host: env.HOST || '127.0.0.1', port: Number(env.PORT) || 5178, allowedHosts: (env.STUDIO_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).concat(env.STUDIO_HOUSE && env.STUDIO_URL ? [new URL(env.STUDIO_URL).hostname] : []),
    house: readHouse(env, url), source: env.STUDIO_SOURCE?.trim() === 'off' ? '' : url(env.STUDIO_SOURCE) || SOURCE,
    gatewayUrl: url(env.MM_GATEWAY_URL ?? 'http://127.0.0.1:8000'), gatewayKey: env.MM_GATEWAY_KEY ?? '', llmUrl: url(env.LLM_BASE_URL), llmKey: env.LLM_API_KEY ?? '', llmModel: env.LLM_MODEL ?? '', mcpServers,
    files: env.STUDIO_FILES?.trim() || join(homedir(), '2D Animation Studio'), davUser: env.STUDIO_DAV_USER || 'studio', davPassword: env.STUDIO_DAV_PASSWORD ?? '', davWrite: env.STUDIO_DAV !== 'read', davOff: env.STUDIO_DAV === 'off',
    webdavUrl: env.STUDIO_WEBDAV_URL?.trim() ? `${url(env.STUDIO_WEBDAV_URL)}/` : '', webdavUser: env.STUDIO_WEBDAV_USER ?? '', webdavPassword: env.STUDIO_WEBDAV_PASSWORD ?? '', webdavToken: env.STUDIO_WEBDAV_TOKEN ?? '', webdavHosts: (env.STUDIO_WEBDAV_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  };
}

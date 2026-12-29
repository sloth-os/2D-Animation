import type { IncomingMessage, ServerResponse } from 'node:http';

export const MAX_BODY = 96 * 1024 * 1024;
export class TooBig extends Error {}
/** Said to whoever asked, with a sentence they can read. */
export class Said extends Error { status: number; more: Record<string, unknown>; constructor(status: number, text: string, more: Record<string, unknown> = {}) { super(text); this.status = status; this.more = more; } }
export async function read(req: IncomingMessage, max = MAX_BODY): Promise<Buffer> {
  const parts: Buffer[] = []; let size = 0;
  for await (const part of req) { if ((size += part.length) > max) throw new TooBig(); parts.push(part); }
  return Buffer.concat(parts);
}
export const json = (req: IncomingMessage) => /^application\/json\b/.test(req.headers['content-type'] ?? '');
export function send(res: ServerResponse, status: number, body: unknown, more: Record<string, string> = {}) { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...more }).end(JSON.stringify(body)); }
/** What the request says as JSON. Other sites cannot send this kind without being asked first, which they are not. */
export async function ask(req: IncomingMessage, max = 1 << 20): Promise<Record<string, any>> { if (!json(req)) throw new Said(415, 'Send JSON.'); let o: unknown; try { o = JSON.parse((await read(req, max)).toString('utf8')); } catch (e) { if (e instanceof TooBig) throw e; throw new Said(400, 'This is not JSON.'); } if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Said(400, 'Send an object.'); return o as Record<string, any>; }

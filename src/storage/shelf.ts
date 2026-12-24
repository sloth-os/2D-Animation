/** The studio server's asset folder, as the editor uses it: the same WebDAV address that Finder and Explorer open. */
export interface ShelfFile { path: string; name: string; folder: boolean; size: number; modified: number; etag: string; type: string }
export class ShelfError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
const WHY: Record<number, string> = { 401: 'The folder needs its name and password.', 403: 'This is not allowed in this folder.', 404: 'This file is not there any more.', 409: 'The folder for it is not there.', 412: 'There is a file of this name already.', 423: 'Another program is working on this file.', 507: 'The disk is full.' };

export class Shelf {
  private base: string; private http: typeof fetch;
  constructor(base = '/dav/', http: typeof fetch = (...a) => fetch(...a)) { this.base = base.replace(/\/*$/, ''); this.http = http; }
  private url(path: string) { return `${this.base}/${path.split('/').filter(Boolean).map(encodeURIComponent).join('/')}`; }
  private async call(method: string, path: string, init: RequestInit = {}): Promise<Response> {
    let r: Response; try { r = await this.http(this.url(path), { ...init, method, cache: 'no-store' }); } catch { throw new ShelfError(0, 'The studio’s server does not answer.'); }
    if (!r.ok) { const text = /text\/plain/.test(r.headers.get('content-type') ?? '') ? (await r.text()).slice(0, 200) : ''; throw new ShelfError(r.status, text || WHY[r.status] || `The folder answered ${r.status}.`); } return r;
  }
  private async find(path: string, depth: '0' | '1'): Promise<ShelfFile[]> {
    const r = await this.call('PROPFIND', path, { headers: { depth } }), doc = new DOMParser().parseFromString(await r.text(), 'application/xml'), text = (e: Element, name: string) => e.getElementsByTagNameNS('DAV:', name)[0]?.textContent ?? '';
    return [...doc.getElementsByTagNameNS('DAV:', 'response')].map((e) => {
      const at = decodeURIComponent(new URL(text(e, 'href'), location.href).pathname).slice(this.base.length).replace(/^\/|\/$/g, ''), folder = e.getElementsByTagNameNS('DAV:', 'collection').length > 0;
      return { path: at, name: at.split('/').at(-1)!, folder, size: Number(text(e, 'getcontentlength')) || 0, modified: Date.parse(text(e, 'getlastmodified')) || 0, etag: text(e, 'getetag'), type: text(e, 'getcontenttype') };
    });
  }
  async list(path: string): Promise<ShelfFile[]> { const clean = path.replace(/^\/|\/$/g, ''); return (await this.find(clean, '1')).filter((f) => f.path !== clean).sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name)); }
  async about(path: string): Promise<ShelfFile | null> { try { return (await this.find(path, '0'))[0] ?? null; } catch (e) { if (e instanceof ShelfError && e.status === 404) return null; throw e; } }
  async get(path: string): Promise<{ blob: Blob; etag: string }> { const r = await this.call('GET', path); return { blob: await r.blob(), etag: r.headers.get('etag') ?? '' }; }
  /** Save a file. With `fresh`, one that is there already is never replaced: the new one gets a number. */
  async put(path: string, blob: Blob, fresh = false): Promise<{ path: string; etag: string }> {
    for (let i = 1; ; i++) {
      const to = i === 1 ? path : path.replace(/(\.[^./]+(?:\.(?:html|json))?)?$/, ` ${i}$1`);
      try { const r = await this.call('PUT', to, { body: blob, headers: { 'content-type': blob.type || 'application/octet-stream', ...(fresh && { 'if-none-match': '*' }) } }); return { path: to, etag: r.headers.get('etag') ?? '' }; }
      catch (e) { if (!(fresh && e instanceof ShelfError && e.status === 412 && i < 100)) throw e; }
    }
  }
  async makeFolder(path: string) { await this.call('MKCOL', path); }
}

/** Just enough XML for WebDAV: elements with their namespaces. No document types and no entities of their own, so nothing can be smuggled in. */
export interface Node { ns: string; name: string; children: Node[]; text: string; /** The element as it was written, with the namespaces it needs. */ raw: string }
export class BadXml extends Error {}
const ENTITY: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (_, e: string) => { if (e[0] !== '#') { if (ENTITY[e] === undefined) throw new BadXml('unknown entity'); return ENTITY[e]; } const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); if (!(n > 0 && n <= 0x10ffff)) throw new BadXml('bad character'); return String.fromCodePoint(n); });
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');

export function parseXml(text: string): Node {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new BadXml('document types are not accepted');
  // Read from one `<` to the next: the first that begins nothing ends it, so a long text of them costs no more than a short one.
  const tag = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<(\/?)([^\s/<>]+)((?:\s+[^\s=<>/]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
  type Open = Node & { scope: Record<string, string>; tag: string; from: number; given: Record<string, string> };
  const stack: Open[] = []; let root: Node | null = null, at = 0;
  const words = (s: string) => { const top = stack.at(-1); if (top) top.text += decode(s); else if (s.trim()) throw new BadXml('text outside'); };
  const close = (n: Open, to: number) => {
    // Kept as it came, plus the namespaces that were declared further out.
    const source = text.slice(n.from, to), extra = Object.entries(n.scope).filter(([p, u]) => n.given[p] === undefined && u && p !== 'xml').map(([p, u]) => ` xmlns${p && `:${p}`}="${esc(u)}"`).join('');
    n.raw = source.replace(/^<[^\s/>]+/, (t) => t + extra); const node: Node = { ns: n.ns, name: n.name, children: n.children, text: n.text, raw: n.raw };
    if (stack.length) stack.at(-1)!.children.push(node); else if (root) throw new BadXml('two roots'); else root = node;
  };
  for (let from; (from = text.indexOf('<', at)) >= 0; at = tag.lastIndex) {
    tag.lastIndex = from; const m = tag.exec(text); if (!m) throw new BadXml('broken tag'); words(text.slice(at, from));
    if (m[1] !== undefined) { const top = stack.at(-1); if (top) top.text += m[1]; continue; }
    if (!m[3]) continue;
    if (m[2]) { const n = stack.pop(); if (!n || n.tag !== m[3]) throw new BadXml('tags do not match'); close(n, tag.lastIndex); continue; }
    if (stack.length > 40) throw new BadXml('too deep');
    const scope = { ...(stack.at(-1)?.scope ?? { '': '', xml: 'http://www.w3.org/XML/1998/namespace' }) }, given: Record<string, string> = {};
    for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) { const x = /^xmlns(?::(.+))?$/.exec(a[1]); if (x) { const uri = decode(a[2] ?? a[3] ?? ''); if (x[1] && !uri) throw new BadXml('empty namespace'); scope[x[1] ?? ''] = given[x[1] ?? ''] = uri; } }
    const [prefix, name] = m[3].includes(':') ? m[3].split(':', 2) : ['', m[3]]; if (scope[prefix] === undefined) throw new BadXml('unknown namespace');
    const n: Open = { ns: scope[prefix], name, children: [], text: '', raw: '', scope, given, tag: m[3], from: m.index };
    if (m[5]) close(n, tag.lastIndex); else stack.push(n);
  }
  words(text.slice(at)); if (stack.length || !root) throw new BadXml('not finished'); return root;
}

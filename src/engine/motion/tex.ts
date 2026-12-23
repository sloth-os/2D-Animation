import type { Content, Formula } from '../types.ts';

/** The typesetter is large, so it is fetched only when a formula is written. What it makes is kept in the film. */
let ready: Promise<(tex: string) => Formula> | null = null;
export async function typeset(tex: string): Promise<Formula> { return (await (ready ??= load()))(tex); }
/** Typeset every formula a block uses that it does not have yet, and drop the ones it no longer uses. */
export async function typesetAll(c: Extract<Content, { type: 'formula' }>): Promise<Record<string, Formula>> {
  const set: Record<string, Formula> = {};
  for (const tex of new Set([c.tex, ...c.cues.filter((q) => q.do === 'tex').map((q) => q.text)])) set[tex] = c.set[tex] ?? await typeset(tex);
  return set;
}

async function load() {
  const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }] = await Promise.all([
    import('mathjax-full/js/mathjax.js'), import('mathjax-full/js/input/tex.js'), import('mathjax-full/js/output/svg.js'), import('mathjax-full/js/adaptors/liteAdaptor.js'), import('mathjax-full/js/handlers/html.js'),
    import('mathjax-full/js/input/tex/base/BaseConfiguration.js'), import('mathjax-full/js/input/tex/ams/AmsConfiguration.js'), import('mathjax-full/js/input/tex/color/ColorConfiguration.js'),
  ]);
  const adaptor = liteAdaptor(); RegisterHTMLHandler(adaptor);
  const page = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'color'] }), OutputJax: new SVG({ fontCache: 'none' }) });
  type Node = { kind: string; attributes: Record<string, string>; children: Node[]; value?: string };
  type M = { x: number; y: number; sx: number; sy: number };
  const move = (m: M, text = ''): M => {
    for (const [, kind, args] of text.matchAll(/(translate|scale)\(([^)]*)\)/g)) { const [a, b] = args.split(/[\s,]+/).map(Number); m = kind === 'translate' ? { ...m, x: m.x + m.sx * a, y: m.y + m.sy * (b || 0) } : { ...m, sx: m.sx * a, sy: m.sy * (b ?? a) }; }
    return m;
  };
  return (tex: string): Formula => {
    const box = page.convert(tex.slice(0, 4000), { display: true }) as unknown as Node, find = (n: Node): Node | undefined => (n.kind === 'svg' ? n : n.children?.map(find).find(Boolean)), svg = find(box);
    if (!svg) throw new Error('The formula could not be read.');
    const [, top, width, height] = svg.attributes.viewBox.split(/\s+/).map(Number), marks: Formula['marks'] = [], n = (v: string | undefined) => Number(v) || 0, tidy = (v: number) => Math.round(v * 10) / 10;
    const visit = (node: Node, m: M, color: string) => {
      const a = node.attributes ?? {};
      if (a['data-mjx-error']) throw new Error(`The formula has a mistake: ${a['data-mjx-error']}`);
      if (a.fill && a.fill !== 'currentColor' && a.fill !== 'none') color = a.fill;
      m = move(m, a.transform);
      if (node.kind === 'svg' && node !== svg && a.viewBox) { const [vx, vy, vw, vh] = a.viewBox.split(/\s+/).map(Number); m = { x: m.x + m.sx * n(a.x), y: m.y + m.sy * n(a.y), sx: m.sx * (n(a.width) / (vw || 1) || 1), sy: m.sy * (n(a.height) / (vh || 1) || 1) }; m = { ...m, x: m.x - m.sx * vx, y: m.y - m.sy * vy }; }
      if (marks.length > 3000) throw new Error('The formula is too long.');
      if (node.kind === 'path' && a.d) marks.push({ shape: a.d, x: tidy(m.x), y: tidy(m.y), sx: m.sx, sy: m.sy, color });
      if (node.kind === 'rect' && a['data-background'] !== 'true') marks.push({ shape: `M0 0H${tidy(n(a.width))}V${tidy(n(a.height))}H0Z`, x: tidy(m.x + m.sx * n(a.x)), y: tidy(m.y + m.sy * n(a.y)), sx: m.sx, sy: m.sy, color });
      if (node.kind === 'text') marks.push({ shape: `text:${(node.children ?? []).map((c) => c.value ?? '').join('')}`, x: tidy(m.x), y: tidy(m.y), sx: m.sx, sy: m.sy, color });
      else for (const c of node.children ?? []) if (c.kind && c.kind[0] !== '#') visit(c, m, color);
    };
    visit(svg, { x: 0, y: 0, sx: 1, sy: 1 }, '');
    return { width: tidy(width), ascent: tidy(-top), descent: tidy(height + top), marks };
  };
}

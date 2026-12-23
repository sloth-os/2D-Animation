import { clamp, ease, lerp } from '../anim.ts';
import type { Content, Formula } from '../types.ts';
import { common, go, memo, setFont, version, write, type Draw } from './cues.ts';
import { readPath, strokePart, trace } from './path.ts';

export type FormulaBlock = Extract<Content, { type: 'formula' }>;
type Mark = Formula['marks'][number];
const ORDER = 0.75;

export function drawFormula(c: FormulaBlock, d: Draw) {
  const { ctx, look } = d, v = version(c.tex, 'tex', c.cues, d, 1.1), a = c.set[v.from], b = c.set[v.to], color = c.color || look.text;
  if (!b) { write(ctx, v.to, 0, 0, { size: c.size * 0.7, weight: 500, font: 'mono', color, align: 'center', max: c.width }); return; }
  const fit = (f: Formula) => Math.min(c.size / 1000, c.width / Math.max(1, f.width), c.height / Math.max(1, f.ascent + f.descent)), kb = fit(b), ka = a ? fit(a) : kb;
  const spot = (f: Formula, m: Mark, k: number) => ({ x: (m.x - f.width / 2) * k, y: (m.y + (f.ascent - f.descent) / 2) * k, sx: m.sx * k, sy: m.sy * k });
  const paint = (m: Mark, p: { x: number; y: number; sx: number; sy: number }, alpha: number, drawn = 1) => {
    if (alpha <= 0.004 || drawn <= 0) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(p.x, p.y); ctx.scale(p.sx, p.sy); ctx.fillStyle = ctx.strokeStyle = m.color || color;
    if (m.shape.startsWith('text:')) { ctx.globalAlpha *= drawn; setFont(ctx, 884, 400, 'serif'); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(m.shape.slice(5), 0, 0); ctx.restore(); return; }
    const path = readPath(m.shape);
    if (drawn < 1) { ctx.lineWidth = 22; ctx.lineJoin = ctx.lineCap = 'round'; strokePart(ctx, path, clamp(drawn / 0.62, 0, 1)); ctx.globalAlpha *= clamp((drawn - 0.5) / 0.5, 0, 1); }
    ctx.beginPath(); trace(ctx, path); ctx.fill(); ctx.restore();
  };
  if (v.k < 1 && a) {
    // Marks with the same outline travel; the rest leave first and arrive last.
    const pairs = memo(`tex:${v.from}\u0000${v.to}`, () => match(a.marks, b.marks)), gone = new Set(pairs.map((p) => p[0])), come = new Set(pairs.map((p) => p[1])), k = ease('inOut', clamp((v.k - 0.1) / 0.65, 0, 1));
    a.marks.forEach((m, i) => { if (!gone.has(i)) paint(m, spot(a, m, ka), 1 - clamp(v.k / 0.3, 0, 1)); });
    b.marks.forEach((m, i) => { if (!come.has(i)) paint(m, spot(b, m, kb), clamp((v.k - 0.6) / 0.4, 0, 1)); });
    for (const [i, j] of pairs) { const p = spot(a, a.marks[i], ka), q = spot(b, b.marks[j], kb); paint(b.marks[j], { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), sx: lerp(p.sx, q.sx, k), sy: lerp(p.sy, q.sy, k) }, 1); }
    return;
  }
  const n = b.marks.length, total = clamp(0.5 + n * 0.05, 0.7, 2.4), writing = c.writing && !v.index;
  b.marks.forEach((m, i) => paint(m, spot(b, m, kb), 1, writing ? go(d.t, (i / Math.max(1, n)) * total * ORDER, total * (1 - ORDER) + 0.25, 'linear') : 1));
}
/** First the parts that keep their order, then whatever else has a twin. */
function match(a: Mark[], b: Mark[]): [number, number][] {
  const pairs = common(a.map((m) => m.shape), b.map((m) => m.shape)), i = new Set(pairs.map((p) => p[0])), j = new Set(pairs.map((p) => p[1]));
  a.forEach((m, x) => { if (i.has(x)) return; const y = b.findIndex((q, k) => !j.has(k) && q.shape === m.shape); if (y >= 0) { pairs.push([x, y]); i.add(x); j.add(y); } });
  return pairs;
}
export const writingEnd = (c: FormulaBlock) => { const n = c.set[c.tex]?.marks.length ?? 0; return c.writing ? clamp(0.5 + n * 0.05, 0.7, 2.4) + 0.25 : 0; };

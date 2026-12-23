import type { Content, Cue, Cued, Ctx } from '../types.ts';
import { chartProblem, drawChart, readTable } from './chart.ts';
import { drawCode, lineNumbers } from './code.ts';
import { CUES, figure, go, isCued, names, setFont, type Draw } from './cues.ts';
import { diagramProblem, drawDiagram, readDiagram } from './diagram.ts';
import { drawFormula } from './formula.ts';
import { iconName } from './icon.ts';
import { drawPlot, plotProblem, readPlot } from './plot.ts';
import { drawScreen, screenCueProblem, screenProblem } from './screen.ts';

export type Block = Extract<Content, { type: 'number' }> | Cued;
/** Draw a motion graphics block around the middle of its box. */
export function drawBlock(c: Block, d: Draw) {
  switch (c.type) {
    case 'number': return drawNumber(c, d);
    case 'chart': return drawChart(c, d);
    case 'plot': return drawPlot(c, d);
    case 'diagram': return drawDiagram(c, d);
    case 'code': return drawCode(c, d);
    case 'formula': return drawFormula(c, d);
    case 'screen': return drawScreen(c, d);
  }
}
type NumberBlock = Extract<Content, { type: 'number' }>;
export const numberText = (c: NumberBlock, v: number) => `${v < 0 ? '−' : ''}${c.prefix}${figure(Math.abs(v), c.decimals)}${c.suffix}`;
export function numberWidth(ctx: Ctx, c: NumberBlock) { setFont(ctx, c.size, c.weight, c.font); return Math.max(...[c.from, c.to].map((v) => ctx.measureText(numberText(c, v)).width)); }
function drawNumber(c: NumberBlock, d: Draw) {
  const { ctx } = d, k = go(d.t, 0, c.seconds, 'expo'), text = numberText(c, c.from + (c.to - c.from) * k); setFont(ctx, c.size, c.weight, c.font); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = c.color || d.look.text;
  // Every digit gets the same room, so the number does not shiver while it counts.
  const wide = Math.max(...'0123456789'.split('').map((x) => ctx.measureText(x).width)), chars = [...text], widths = chars.map((x) => (/\d/.test(x) ? wide : ctx.measureText(x).width)), total = widths.reduce((a, b) => a + b, 0); let x = c.align === 'left' ? 0 : c.align === 'right' ? -total : -total / 2;
  chars.forEach((q, i) => { ctx.fillText(q, x + (/\d/.test(q) ? (wide - ctx.measureText(q).width) / 2 : 0), 0); x += widths[i]; });
}

/** Why a block would not read well, in words someone can act on, or null. */
export function blockProblem(c: Content): string | null {
  switch (c.type) {
    case 'chart': return chartProblem(c); case 'plot': return plotProblem(c); case 'diagram': return diagramProblem(c); case 'screen': return screenProblem(c);
    case 'code': return c.code.trim() ? null : 'the code is empty'; case 'formula': return c.tex.trim() ? null : 'the formula is empty'; case 'icon': return iconName(c.name) ? null : `there is no icon "${c.name}"`;
    default: return null;
  }
}
/** Why a cue would do nothing, or null. */
export function cueProblem(c: Content, q: Cue): string | null {
  if (!isCued(c)) return 'only charts, plots, diagrams, code, formulas and screens have cues';
  const known = CUES[c.type]; if (!Object.hasOwn(known, q.do)) return `a ${c.type} has no "${q.do}". It has: ${Object.keys(known).join(', ')}`;
  const missing = (want: string[], have: string[], what: string) => { const lost = want.find((x) => !have.some((y) => y.toLowerCase() === x)); return lost === undefined ? null : `there is no ${what} "${lost}". It has: ${[...new Set(have)].slice(0, 40).join(', ')}`; };
  switch (c.type) {
    case 'chart': { const tables = [c.data, ...c.cues.filter((x) => x.do === 'data').map((x) => x.text)].map(readTable), all = tables.flatMap((t) => [...t.rows.map((r) => r.name), ...t.columns]); if (q.do === 'data') return chartProblem({ ...c, data: q.text }); return missing(q.do === 'note' ? [q.target.trim().toLowerCase()].filter(Boolean) : names(q.target), all, 'row or column'); }
    case 'diagram': { const have = readDiagram(c.source).nodes.map((n) => n.name); if (q.do !== 'flow') return missing(names(q.target), have, 'box'); const way = q.target.split(/\s*(?:->|→|>|,)\s*/).map((x) => x.trim().toLowerCase()).filter(Boolean); return way.length < 2 ? 'flow needs a way, such as "Browser -> Server"' : missing(way, have, 'box'); }
    case 'code': return q.do === 'highlight' && q.target.trim() && !lineNumbers(q.target).size ? 'highlight takes line numbers, such as 2-4' : q.do === 'code' && !q.text.trim() ? 'the new code is missing' : null;
    case 'formula': return q.text.trim() ? null : 'the new formula is missing';
    case 'plot': { const p = readPlot(c.functions); if (q.do === 'set') { const bad = q.text.split(/[,;]/).find((x) => !/^\s*[a-z]\s*=\s*-?[\d.]+\s*$/i.test(x)); return bad === undefined ? null : `"${bad}" should look like a = 3`; } const have = p.curves.flatMap((x, i) => [x.name, x.source, String(i + 1)]); return missing(q.target.trim() ? [q.target.trim().toLowerCase()] : [], have, 'curve'); }
    case 'screen': return screenCueProblem(c, q);
  }
}

import { clamp, ease, lerp } from '../anim.ts';
import type { Content, Flow } from '../types.ts';
import { at, emphasis, go, memo, names, round, setFont, write, type Draw } from './cues.ts';
import { drawIcon, iconName } from './icon.ts';
import { mix } from './theme.ts';

export type Diagram = Extract<Content, { type: 'diagram' }>;
export interface Node { id: string; name: string; icon: string; note: string }
export interface Edge { from: number; to: number; label: string; dashed: boolean; both: boolean; plain: boolean }
export interface Graph { nodes: Node[]; edges: Edge[] }
const key = (s: string) => s.trim().toLowerCase();

/**
 * Boxes and arrows as text, one line each:
 *   Browser (globe) | what people see
 *   Browser -> Server (server): request
 *   Server --> Cache     dashed
 *   Server <-> Queue     both ways
 *   Queue -- Worker      no arrowhead
 */
export function readDiagram(source: string): Graph {
  return memo(`dia:${source}`, () => {
    const g: Graph = { nodes: [], edges: [] };
    const node = (raw: string) => {
      const [head, note = ''] = raw.split('|').map((x) => x.trim()), m = /^(.*?)\s*\(([^()]+)\)$/.exec(head), icon = m ? iconName(m[2]) : null, name = (icon && m ? m[1] : head).trim() || (m?.[2] ?? '');
      let i = g.nodes.findIndex((n) => n.id === key(name));
      if (i < 0) { if (g.nodes.length >= 40) return -1; i = g.nodes.push({ id: key(name), name, icon: icon ?? '', note }) - 1; } else { if (icon) g.nodes[i].icon = icon; if (note) g.nodes[i].note = note; }
      return i;
    };
    for (const raw of source.split('\n').slice(0, 200)) {
      const line = raw.replace(/#.*$/, '').trim();
      if (!line) continue;
      const parts = line.split(/\s*(<->|<-->|-->|->|<-|--|→|↔)\s*/);
      if (parts.length < 3) { node(line); continue; }
      let label = ''; const end = parts.at(-1)!, colon = end.search(/:\s/); if (colon >= 0) { label = end.slice(colon + 1).trim(); parts[parts.length - 1] = end.slice(0, colon); }
      for (let i = 0; i + 2 < parts.length; i += 2) {
        const a = node(parts[i]), b = node(parts[i + 2]), arrow = parts[i + 1]; if (a < 0 || b < 0) continue;
        g.edges.push({ from: arrow === '<-' ? b : a, to: arrow === '<-' ? a : b, label: i + 4 >= parts.length ? label : '', dashed: arrow === '-->' || arrow === '<-->', both: arrow === '<->' || arrow === '<-->' || arrow === '↔', plain: arrow === '--' });
      }
    }
    return g;
  });
}
interface Place { x: number; y: number }
/** Where each box goes, as parts of the block's width and height, and which way things run. */
function arrange(g: Graph, flow: Flow, wide: boolean): { places: Place[]; way: Exclude<Flow, 'auto'> } {
  const n = g.nodes.length, out = g.nodes.map(() => [] as number[]), into = g.nodes.map(() => [] as number[]);
  for (const e of g.edges) if (e.from !== e.to) { out[e.from].push(e.to); into[e.to].push(e.from); }
  let way: Exclude<Flow, 'auto'> = flow === 'auto' ? (wide ? 'right' : 'down') : flow;
  if (flow === 'auto' && n >= 3) {
    if (g.edges.length === n && out.every((x) => x.length === 1) && into.every((x) => x.length === 1)) { let i = 0, seen = 0; do { i = out[i][0]; seen++; } while (i !== 0 && seen <= n); if (seen === n) way = 'cycle'; }
    if (n >= 5) for (let i = 0; i < n; i++) if (new Set([...out[i], ...into[i]]).size === n - 1 && g.edges.length <= n) way = 'hub';
  }
  if (way === 'cycle') return { way, places: g.nodes.map((_, i) => ({ x: 0.5 + 0.5 * Math.sin((i / n) * Math.PI * 2), y: 0.5 - 0.5 * Math.cos((i / n) * Math.PI * 2) })) };
  if (way === 'hub') {
    const deg = g.nodes.map((_, i) => new Set([...out[i], ...into[i]]).size), hub = deg.indexOf(Math.max(...deg)); let k = 0;
    return { way, places: g.nodes.map((_, i) => { if (i === hub) return { x: 0.5, y: 0.5 }; const a = (k++ / Math.max(1, n - 1)) * Math.PI * 2 - Math.PI / 2 + (n === 5 ? Math.PI / 4 : 0); return { x: 0.5 + 0.5 * Math.cos(a), y: 0.5 + 0.5 * Math.sin(a) }; }) };
  }
  // Layers: an arrow points to a later layer, unless it closes a loop.
  const rank = new Array<number>(n).fill(0), state = new Array<number>(n).fill(0), back = new Set<string>();
  const visit = (i: number) => { state[i] = 1; for (const j of out[i]) { if (state[j] === 1) back.add(`${i}>${j}`); else if (!state[j]) visit(j); } state[i] = 2; };
  for (let i = 0; i < n; i++) if (!state[i] && !into[i].length) visit(i); for (let i = 0; i < n; i++) if (!state[i]) visit(i);
  for (let pass = 0; pass < n; pass++) { let moved = false; for (let i = 0; i < n; i++) for (const j of out[i]) if (!back.has(`${i}>${j}`) && rank[j] < rank[i] + 1) { rank[j] = rank[i] + 1; moved = true; } if (!moved) break; }
  const layers: number[][] = []; rank.forEach((r, i) => (layers[r] ??= []).push(i));
  const L = layers.filter(Boolean), spot = new Array<number>(n).fill(0.5);
  const spread = () => { for (const l of L) l.forEach((i, k) => { spot[i] = l.length === 1 ? spot[i] : k / (l.length - 1); }); };
  spread();
  for (let pass = 0; pass < 6; pass++) for (const l of pass % 2 ? [...L].reverse() : L) {
    const near = (i: number) => { const x = (pass % 2 ? out[i] : into[i]); return x.length ? x.reduce((s, j) => s + spot[j], 0) / x.length : spot[i]; };
    if (l.length > 1) { l.map((i) => [i, near(i)] as const).sort((a, b) => a[1] - b[1]).forEach(([i], k) => { l[k] = i; }); l.forEach((i, k) => { spot[i] = k / (l.length - 1); }); } else spot[l[0]] = clamp(near(l[0]), 0, 1);
  }
  // A layer with few boxes keeps the same gaps as the fullest one, centred.
  const most = Math.max(...L.map((l) => l.length));
  for (const l of L) if (l.length > 1 && l.length < most) l.forEach((i, k) => { spot[i] = 0.5 + ((k - (l.length - 1) / 2) / most) * 1.15; }); else if (l.length === 1 && most > 1) spot[l[0]] = lerp(spot[l[0]], 0.5, L.length > 2 && L.every((x) => x.length <= 1 || x.length === most) ? 0.6 : 0.5);
  const places: Place[] = []; L.forEach((l, r) => l.forEach((i) => { const a = L.length === 1 ? 0.5 : r / (L.length - 1), b = most === 1 ? 0.5 : spot[i]; places[i] = way === 'right' ? { x: a, y: b } : { x: b, y: a }; }));
  return { places, way };
}
interface Box { x: number; y: number; w: number; h: number }
function layout(c: Diagram, d: Draw): { boxes: Box[]; way: Exclude<Flow, 'auto'>; size: number; g: Graph } {
  const g = readDiagram(c.source);
  return memo(`lay:${c.width}:${c.height}:${c.flow}:${d.look.font}:${c.source}`, () => {
    const { places, way } = arrange(g, c.flow, c.width > c.height * 1.15), n = g.nodes.length, icons = g.nodes.some((x) => x.icon), tall = icons && way !== 'down';
    let size = clamp(Math.min(c.height * 0.08, c.width * (way === 'right' ? 0.036 : 0.062)), 12, 64), W = 0, H = 0;
    const steps = (f: (p: Place) => number) => { const v = [...new Set(places.map((p) => Math.round(f(p) * 1000)))].sort((a, b) => a - b); return v.length < 2 ? 1 : Math.min(...v.slice(1).map((x, i) => x - v[i])) / 1000; };
    for (let turn = 0; turn < 14; turn++) {
      setFont(d.ctx, size, 650, d.look.font); W = Math.max(size * 5, ...g.nodes.map((x) => d.ctx.measureText(x.name).width + size * (x.icon && !tall ? 3 : 1.7)));
      setFont(d.ctx, size * 0.7, 450, d.look.font); W = Math.max(W, ...g.nodes.map((x) => Math.min(size * 14, d.ctx.measureText(x.note).width) + size * 1.5));
      H = size * (tall ? 3.9 : 2.3) + (g.nodes.some((x) => x.note) ? size * 0.95 : 0);
      const labels = g.edges.some((e) => e.label); setFont(d.ctx, size * 0.74, 500, d.look.font); const lw = labels ? Math.max(...g.edges.map((e) => d.ctx.measureText(e.label).width)) + size * 1.4 : size * 2.4;
      const across = c.width - W, down = c.height - H, sx = steps((p) => p.x) * across, sy = steps((p) => p.y) * down, ranks = new Set(places.map((p) => Math.round((way === 'right' ? p.x : p.y) * 1000))).size;
      const ok = n < 2 || (way === 'right' ? (ranks < 2 || sx >= W + lw) && (new Set(places.map((p) => Math.round(p.y * 1000))).size < 2 || sy >= H * 1.18) : way === 'down' ? (ranks < 2 || sy >= H + size * (labels ? 2.6 : 1.7)) && (new Set(places.map((p) => Math.round(p.x * 1000))).size < 2 || sx >= W * 1.08) : across > W * 1.1 && down > H * 1.6 && Math.min(...places.flatMap((p, i) => places.slice(i + 1).map((q) => Math.max((Math.abs(p.x - q.x) * across) / (W * 1.12), (Math.abs(p.y - q.y) * down) / (H * 1.3))))) >= 1);
      if (ok && W <= c.width && H <= c.height) break;
      size *= 0.91;
    }
    // Keep arrows from growing longer than they need to be.
    let kx = 1, ky = 1; const across = c.width - W, down = c.height - H;
    if (way === 'right') { const s = steps((p) => p.x) * across; if (s > W * 2.3) kx = (W * 2.3) / s; const t = steps((p) => p.y) * down; if (t > H * 2.4) ky = (H * 2.4) / t; }
    if (way === 'down') { const s = steps((p) => p.y) * down; if (s > H * 3) ky = (H * 3) / s; const t = steps((p) => p.x) * across; if (t > W * 1.7) kx = (W * 1.7) / t; }
    if (way === 'cycle' || way === 'hub') { const r = Math.min(across / down, 1.9); kx = r < across / down ? (r * down) / across : 1; }
    return { g, way, size, boxes: places.map((p) => ({ x: (p.x - 0.5) * across * kx, y: (p.y - 0.5) * down * ky, w: W, h: H })) };
  });
}
type P = [number, number];
/** The line between two boxes: four points of a curve. */
function route(a: Box, b: Box, way: Exclude<Flow, 'auto'>, bend: number): [P, P, P, P] {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (a === b) return [[a.x + a.w * 0.2, a.y - a.h / 2], [a.x + a.w * 0.25, a.y - a.h * 1.3], [a.x + a.w * 0.75, a.y - a.h * 0.9], [a.x + a.w / 2, a.y - a.h * 0.1]];
  if (way === 'right' && dx > a.w * 0.9) { const m = dx - a.w; return [[a.x + a.w / 2, a.y + bend * 0.3], [a.x + a.w / 2 + m * 0.5, a.y + bend], [b.x - b.w / 2 - m * 0.5, b.y + bend], [b.x - b.w / 2, b.y + bend * 0.3]]; }
  if (way === 'down' && dy > a.h * 0.9) { const m = dy - a.h; return [[a.x + bend * 0.3, a.y + a.h / 2], [a.x + bend, a.y + a.h / 2 + m * 0.5], [b.x + bend, b.y - b.h / 2 - m * 0.5], [b.x + bend * 0.3, b.y - b.h / 2]]; }
  if (way === 'right' && dx < -a.w * 0.5) { const r = a.h * 1.15 + Math.abs(dx) * 0.05; return [[a.x, a.y + a.h / 2], [a.x - a.w * 0.1, a.y + a.h / 2 + r], [b.x + b.w * 0.1, b.y + b.h / 2 + r], [b.x, b.y + b.h / 2]]; }
  if (way === 'down' && dy < -a.h * 0.5) { const r = a.w * 0.5 + Math.abs(dy) * 0.06; return [[a.x + a.w / 2, a.y], [a.x + a.w / 2 + r, a.y], [b.x + b.w / 2 + r, b.y], [b.x + b.w / 2, b.y]]; }
  const edge = (q: Box, ux: number, uy: number): P => { const k = Math.min(Math.abs(ux) > 1e-6 ? q.w / 2 / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? q.h / 2 / Math.abs(uy) : Infinity); return [q.x + ux * k, q.y + uy * k]; };
  const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, p = edge(a, ux, uy), q = edge(b, -ux, -uy), s = (way === 'cycle' ? -l * 0.1 : 0) + bend, nx = -uy * s, ny = ux * s;
  return [p, [lerp(p[0], q[0], 0.33) - nx, lerp(p[1], q[1], 0.33) - ny], [lerp(p[0], q[0], 0.67) - nx, lerp(p[1], q[1], 0.67) - ny], q];
}
const on = ([a, b, c, d]: [P, P, P, P], t: number): P => { const u = 1 - t, f = (i: 0 | 1) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]; return [f(0), f(1)]; };

export function drawDiagram(c: Diagram, d: Draw) {
  const { ctx, look } = d, { boxes, way, size, g } = layout(c, d), n = g.nodes.length;
  if (!n) { write(ctx, 'Write one line for each arrow, such as Browser -> Server', 0, 0, { size: c.height * 0.05, color: look.muted, align: 'center', max: c.width }); return; }
  // When each box comes in: with its cue, or in turn.
  const shows = c.cues.filter((q) => q.do === 'show'), told = new Map<string, number>(), step = c.seconds / Math.max(1, n + g.edges.length * 0.5);
  for (const q of shows) for (const x of names(q.target)) if (!told.has(x)) told.set(x, at(q, d.fps));
  let turn = 0; const starts = g.nodes.map((x) => told.get(x.id) ?? 0.1 + step * turn++), strong = emphasis(c.cues, d, 0.2), colors = c.colors.length ? c.colors : [look.accent];
  const begin = (e: Edge) => Math.max(starts[e.from], starts[e.to]) + 0.2, line = Math.max(1.5, size * 0.09);
  const paths = g.edges.map((e) => { const twin = way !== 'right' && way !== 'down' && g.edges.some((x) => x !== e && x.from === e.to && x.to === e.from); return route(boxes[e.from], boxes[e.to], way, twin ? size * 0.9 * (e.from < e.to ? 1 : -1) : 0); });
  const quiet = mix(look.bg, look.text, 0.42), labels: (() => void)[] = [];
  g.edges.forEach((e, i) => {
    const k = go(d.t, begin(e), 0.55, 'inOut'); if (k <= 0) return;
    const p = paths[i], a = Math.min(strong(g.nodes[e.from].id), strong(g.nodes[e.to].id)), lit = strong.picked.length > 1 && strong.picked.includes(g.nodes[e.from].id) && strong.picked.includes(g.nodes[e.to].id);
    ctx.save(); ctx.globalAlpha *= a; ctx.strokeStyle = ctx.fillStyle = lit ? look.accent : quiet; ctx.lineWidth = lit ? line * 1.5 : line; ctx.lineCap = 'round';
    ctx.beginPath(); const [sx, sy] = on(p, 0); ctx.moveTo(sx, sy); const steps = 28; for (let s = 1; s <= steps; s++) { const [x, y] = on(p, (s / steps) * k); ctx.lineTo(x, y); }
    if (e.dashed) ctx.setLineDash([size * 0.35, size * 0.32]); ctx.stroke(); ctx.setLineDash([]);
    const head = (t: number, back: number) => { const [x, y] = on(p, t), [bx, by] = on(p, back), q = Math.atan2(y - by, x - bx), r = size * 0.42; ctx.beginPath(); ctx.moveTo(x + Math.cos(q) * line, y + Math.sin(q) * line); ctx.lineTo(x - Math.cos(q - 0.5) * r, y - Math.sin(q - 0.5) * r); ctx.lineTo(x - Math.cos(q + 0.5) * r, y - Math.sin(q + 0.5) * r); ctx.closePath(); ctx.fill(); };
    if (!e.plain) { head(k, Math.max(0, k - 0.06)); if (e.both) head(0, 0.06); }
    ctx.restore();
    if (e.label) labels.push(() => {
      const s = go(d.t, begin(e) + 0.3, 0.35, 'out'), [x, y] = on(p, 0.5); ctx.save(); ctx.globalAlpha *= a * s; setFont(ctx, size * 0.74, 500, look.font); const w = ctx.measureText(e.label).width, room = way === 'right' ? Math.max(size * 3, Math.abs(paths[i][3][0] - paths[i][0][0]) - size * 0.7) : c.width, tw = Math.min(w, room);
      const over = way === 'right' && Math.abs(p[0][1] - p[3][1]) < size && boxes[e.to].x > boxes[e.from].x, ly = over ? y - size * 0.75 + (p[1][1] - p[0][1]) * 0.6 : y;
      if (!over) { round(ctx, x - tw / 2 - size * 0.35, ly - size * 0.55, tw + size * 0.7, size * 1.1, size * 0.3); ctx.fillStyle = look.bg; ctx.fill(); }
      write(ctx, e.label, x, ly, { size: size * 0.74, weight: 500, font: look.font, color: look.muted, align: 'center', max: room }); ctx.restore();
    });
  });
  labels.forEach((f) => f());
  // Pulses that run along the arrows.
  const pulses: { x: number; y: number; k: number; text: string; below: boolean }[] = [], touched = new Map<number, number>();
  for (const q of c.cues) if (q.do === 'flow') {
    const way_ = q.target.split(/\s*(?:->|→|>|,)\s*/).map(key).filter(Boolean).map((x) => g.nodes.findIndex((m) => m.id === x)), hop = 0.75, t = d.t - at(q, d.fps);
    if (t < 0 || t > hop * way_.length) continue;
    const i = Math.floor(t / hop), a = way_[i], b = way_[i + 1], k = ease('inOut', clamp((t - i * hop) / (hop * 0.88), 0, 1));
    if (a >= 0) touched.set(a, Math.max(touched.get(a) ?? 0, 1 - clamp((t - i * hop) / 0.5, 0, 1)));
    if (a === undefined || b === undefined || a < 0 || b < 0) continue;
    const j = g.edges.findIndex((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a)); if (j < 0) continue;
    const back = g.edges[j].from !== a, [x, y] = on(paths[j], back ? 1 - k : k);
    for (let s = 1; s <= 6; s++) { const kk = clamp(k - s * 0.035, 0, 1), [tx, ty] = on(paths[j], back ? 1 - kk : kk); ctx.save(); ctx.globalAlpha *= 0.32 * (1 - s / 7); ctx.beginPath(); ctx.arc(tx, ty, size * 0.34 * (1 - s / 9), 0, 7); ctx.fillStyle = look.accent; ctx.fill(); ctx.restore(); }
    pulses.push({ x, y, k, text: q.text, below: !!g.edges[j].label && way === 'right' });
  }
  g.nodes.forEach((m, i) => {
    const k = go(d.t, starts[i], 0.45, 'back'); if (k <= 0) return;
    const b = boxes[i], lit = strong.picked.includes(m.id) ? strong.k : strong.before.includes(m.id) ? 1 - strong.k : 0, hit = touched.get(i) ?? 0, color = colors[i % colors.length], glow = Math.max(lit, hit), s = Math.max(0.001, k) * (1 + hit * 0.05), r = size * 0.55, x0 = -b.w / 2, y0 = -b.h / 2;
    ctx.save(); ctx.globalAlpha *= clamp(k * 1.4, 0, 1) * strong(m.id); ctx.translate(b.x, b.y); ctx.scale(s, s);
    if (glow > 0) { ctx.save(); ctx.globalAlpha *= 0.28 * glow; round(ctx, x0 - size * 0.3, y0 - size * 0.3, b.w + size * 0.6, b.h + size * 0.6, r * 1.5); ctx.fillStyle = color; ctx.fill(); ctx.restore(); }
    round(ctx, x0, y0, b.w, b.h, r); ctx.fillStyle = look.surface; ctx.fill(); ctx.strokeStyle = glow > 0.05 ? mix(mix(look.bg, look.text, 0.3), color, glow) : mix(look.bg, look.text, 0.3); ctx.lineWidth = line * (1 + glow * 0.8); ctx.stroke();
    const noted = g.nodes.some((x) => x.note), tall = g.nodes.some((x) => x.icon) && way !== 'down', mid = m.note ? -size * 0.45 : 0;
    if (tall) { const lift = noted ? size * 0.45 : 0; if (m.icon) drawIcon(ctx, m.icon, 0, -size * 0.75 - lift, size * 1.6, size * 1.6, color, 2); write(ctx, m.name, 0, m.icon ? size * 1.05 - (m.note ? size * 0.45 : 0) : mid, { size, weight: 650, font: look.font, color: look.text, align: 'center', max: b.w - size }); if (m.note) write(ctx, m.note, 0, m.icon ? size * 1.65 : size * 0.6, { size: size * 0.7, weight: 450, font: look.font, color: look.muted, align: 'center', max: b.w - size }); }
    else { setFont(ctx, size, 650, look.font); const w = Math.min(ctx.measureText(m.name).width, b.w - size * (m.icon ? 2.6 : 1)), left = m.icon ? -(w + size * 1.6) / 2 : -w / 2; if (m.icon) drawIcon(ctx, m.icon, left + size * 0.6, mid, size * 1.25, size * 1.25, color, 2.1); write(ctx, m.name, left + (m.icon ? size * 1.6 : 0), mid, { size, weight: 650, font: look.font, color: look.text, max: b.w - size * (m.icon ? 2.6 : 1) }); if (m.note) write(ctx, m.note, 0, size * 0.62, { size: size * 0.7, weight: 450, font: look.font, color: look.muted, align: 'center', max: b.w - size }); }
    ctx.restore();
  });
  for (const p of pulses) { ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, size * 0.38, 0, 7); ctx.fillStyle = look.accent; ctx.fill(); ctx.strokeStyle = look.bg; ctx.lineWidth = line; ctx.stroke(); if (p.text) { const drop = p.below ? size * 2.6 : 0; setFont(ctx, size * 0.78, 700, look.font); const w = ctx.measureText(p.text).width + size * 0.9; round(ctx, p.x - w / 2, p.y - size * 1.95 + drop, w, size * 1.3, size * 0.35); ctx.fillStyle = look.accent; ctx.fill(); write(ctx, p.text, p.x, p.y - size * 1.28 + drop, { size: size * 0.78, weight: 700, font: look.font, color: look.dark ? look.bg : '#ffffff', align: 'center' }); } ctx.restore(); }
}
export function diagramProblem(c: Diagram): string | null {
  const g = readDiagram(c.source);
  return g.nodes.length ? null : 'the diagram needs lines such as "Browser -> Server: request"';
}

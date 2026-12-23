import type { Ctx } from '../types.ts';

/** An outline as plain moves, lines and curves, in absolute numbers. */
export interface Path { ops: (['M' | 'L', number, number] | ['C', number, number, number, number, number, number] | ['Z'])[]; length: number }
const known = new Map<string, Path>();

/** Read an SVG path (every command, arcs included), so that the same outline draws in a browser and in Node, and can be drawn on. */
export function readPath(d: string): Path {
  let path = known.get(d);
  if (path) return path;
  const ops: Path['ops'] = [], tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, last = '', cmd = '';
  const isNumber = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]), n = () => Number(tokens[i++] ?? 0) || 0;
  /** Arc flags may be written without spaces, as in "a1 1 0 011 1". */
  const flag = () => { const t = tokens[i] ?? '0'; if (t.length > 1 && /^[01]/.test(t)) { tokens[i] = t.slice(1); return Number(t[0]); } i++; return Number(t) ? 1 : 0; };
  const curve = (a: number, b: number, c: number, e: number, f: number, g: number) => { ops.push(['C', a, b, c, e, f, g]); x = f; y = g; };
  while (i < tokens.length) {
    if (!isNumber()) cmd = tokens[i++];
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { ops.push(['Z']); x = sx; y = sy; last = C; cmd = ''; continue; }
    if (C === 'M') { x = ox + n(); y = oy + n(); sx = x; sy = y; ops.push(['M', x, y]); cmd = rel ? 'l' : 'L'; }
    else if (C === 'L') { x = ox + n(); y = oy + n(); ops.push(['L', x, y]); }
    else if (C === 'H') { x = ox + n(); ops.push(['L', x, y]); }
    else if (C === 'V') { y = oy + n(); ops.push(['L', x, y]); }
    else if (C === 'C' || C === 'S') {
      const a = C === 'C' ? ox + n() : last === 'C' || last === 'S' ? 2 * x - cx : x, b = C === 'C' ? oy + n() : last === 'C' || last === 'S' ? 2 * y - cy : y;
      cx = ox + n(); cy = oy + n(); curve(a, b, cx, cy, ox + n(), oy + n());
    } else if (C === 'Q' || C === 'T') {
      const smooth = last === 'Q' || last === 'T', qx = C === 'Q' ? ox + n() : smooth ? 2 * x - cx : x, qy = C === 'Q' ? oy + n() : smooth ? 2 * y - cy : y, ex = ox + n(), ey = oy + n();
      cx = qx; cy = qy; curve(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey);
    } else if (C === 'A') {
      const rx = Math.abs(n()), ry = Math.abs(n()), turn = (n() * Math.PI) / 180, large = flag(), sweep = flag(), ex = ox + n(), ey = oy + n();
      arc(x, y, rx, ry, turn, large, sweep, ex, ey, curve); x = ex; y = ey;
    } else { i++; continue; }
    last = C;
  }
  path = { ops, length: 0 };
  walk(path, (a, b, c, e) => { path!.length += Math.hypot(c - a, e - b); });
  if (known.size > 4000) known.clear();
  known.set(d, path);
  return path;
}
function arc(x: number, y: number, rx: number, ry: number, turn: number, large: number, sweep: number, ex: number, ey: number, curve: (a: number, b: number, c: number, d: number, e: number, f: number) => void) {
  if ((x === ex && y === ey) || !rx || !ry) { curve(x, y, ex, ey, ex, ey); return; }
  const cos = Math.cos(turn), sin = Math.sin(turn), dx = (x - ex) / 2, dy = (y - ey) / 2, px = cos * dx + sin * dy, py = -sin * dx + cos * dy;
  const grow = Math.sqrt(Math.max(1, (px / rx) ** 2 + (py / ry) ** 2)); rx *= grow; ry *= grow;
  const k = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px))) * (large === sweep ? -1 : 1);
  const qx = (k * rx * py) / ry, qy = (-k * ry * px) / rx, mx = cos * qx - sin * qy + (x + ex) / 2, my = sin * qx + cos * qy + (y + ey) / 2;
  const a0 = Math.atan2((py - qy) / ry, (px - qx) / rx); let da = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - a0;
  if (sweep && da < 0) da += Math.PI * 2; if (!sweep && da > 0) da -= Math.PI * 2;
  const parts = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-6)), step = da / parts, h = (4 / 3) * Math.tan(step / 4);
  const at = (u: number, v: number): [number, number] => [mx + cos * rx * u - sin * ry * v, my + sin * rx * u + cos * ry * v];
  for (let i = 0; i < parts; i++) {
    const a = a0 + i * step, b = a + step, p = at(Math.cos(a) - h * Math.sin(a), Math.sin(a) + h * Math.cos(a)), q = at(Math.cos(b) + h * Math.sin(b), Math.sin(b) - h * Math.cos(b)), end = at(Math.cos(b), Math.sin(b));
    curve(p[0], p[1], q[0], q[1], end[0], end[1]);
  }
}
/** Visit the outline as short straight pieces. */
export function walk(path: Path, piece: (x0: number, y0: number, x1: number, y1: number) => void) {
  let x = 0, y = 0, sx = 0, sy = 0;
  for (const op of path.ops) {
    if (op[0] === 'M') { x = sx = op[1]; y = sy = op[2]; }
    else if (op[0] === 'L') { piece(x, y, op[1], op[2]); x = op[1]; y = op[2]; }
    else if (op[0] === 'Z') { piece(x, y, sx, sy); x = sx; y = sy; }
    else {
      const [, a, b, c, d, e, f] = op as ['C', number, number, number, number, number, number]; let px = x, py = y;
      for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t, nx = u * u * u * x + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * e, ny = u * u * u * y + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * f; piece(px, py, nx, ny); px = nx; py = ny; }
      x = e; y = f;
    }
  }
}
/** Put the outline on the context's current path. */
export function trace(ctx: Ctx, path: Path) {
  for (const op of path.ops) {
    if (op[0] === 'M') ctx.moveTo(op[1], op[2]); else if (op[0] === 'L') ctx.lineTo(op[1], op[2]);
    else if (op[0] === 'C') ctx.bezierCurveTo(op[1], op[2], op[3], op[4], op[5], op[6]); else ctx.closePath();
  }
}
/** Stroke the first part of an outline, as a pen drawing it would. Every piece of the outline starts together. */
export function strokePart(ctx: Ctx, path: Path, k: number) {
  if (k <= 0) return;
  ctx.beginPath(); trace(ctx, path);
  if (k >= 1) { ctx.stroke(); return; }
  const length = path.length || 1;
  ctx.setLineDash([length * k, length]); ctx.stroke(); ctx.setLineDash([]);
}

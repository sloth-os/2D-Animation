import { clamp } from './anim.ts';
import type { Cel, Ctx, Stroke } from './types.ts';

/** The cel on show at a frame of the layer, or null before the first one. Cels are kept sorted. */
export function celAt(cels: Cel[], frame: number): Cel | null {
  let found: Cel | null = null;
  for (const cel of cels) { if (cel.frame <= frame) found = cel; else break; }
  return found;
}

const WIDTH = { pencil: 0.45, ink: 1, marker: 1.8, eraser: 1.6, fill: 1 } as const;

export function drawStroke(ctx: Ctx, stroke: Stroke, tint?: string) {
  const { points: p, tool, size } = stroke, n = p.length / 3;
  if (!n) return;
  ctx.save();
  if (tool === 'eraser') ctx.globalCompositeOperation = 'destination-out';
  else if (tool === 'marker') ctx.globalAlpha *= 0.55;
  else if (tool === 'pencil') ctx.globalAlpha *= 0.85;
  ctx.fillStyle = ctx.strokeStyle = tool === 'eraser' ? '#000' : tint ?? stroke.color;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (tool === 'fill') {
    ctx.beginPath(); trace(ctx, p, n); ctx.closePath(); ctx.fill();
  } else if (n === 1) {
    ctx.beginPath(); ctx.arc(p[0], p[1], (size * WIDTH[tool] * p[2]) / 2 || 0.5, 0, Math.PI * 2); ctx.fill();
  } else if (tool === 'marker' || uniform(p, n)) {
    ctx.beginPath(); trace(ctx, p, n); ctx.lineWidth = size * WIDTH[tool] * (p[2] || 0.5); ctx.stroke();
  } else {
    // Pressure changes the width along the line, so draw it as one outline: overlapping segments would show.
    const left: number[] = [], right: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], len = Math.hypot(dx, dy) || 1;
      const r = Math.max(0.3, (size * WIDTH[tool] * p[i * 3 + 2]) / 2);
      left.push(p[i * 3] - (dy / len) * r, p[i * 3 + 1] + (dx / len) * r);
      right.push(p[i * 3] + (dy / len) * r, p[i * 3 + 1] - (dx / len) * r);
    }
    ctx.beginPath(); ctx.moveTo(left[0], left[1]);
    for (let i = 2; i < left.length; i += 2) ctx.lineTo(left[i], left[i + 1]);
    for (let i = right.length - 2; i >= 0; i -= 2) ctx.lineTo(right[i], right[i + 1]);
    ctx.closePath(); ctx.fill();
    for (const i of [0, n - 1]) { ctx.beginPath(); ctx.arc(p[i * 3], p[i * 3 + 1], Math.max(0.3, (size * WIDTH[tool] * p[i * 3 + 2]) / 2), 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

const uniform = (p: number[], n: number) => { for (let i = 1; i < n; i++) if (Math.abs(p[i * 3 + 2] - p[2]) > 0.02) return false; return true; };

function trace(ctx: Ctx, p: number[], n: number) {
  ctx.moveTo(p[0], p[1]);
  if (n === 2) { ctx.lineTo(p[3], p[4]); return; }
  for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(p[i * 3], p[i * 3 + 1], (p[i * 3] + p[i * 3 + 3]) / 2, (p[i * 3 + 1] + p[i * 3 + 4]) / 2);
  ctx.lineTo(p[n * 3 - 3], p[n * 3 - 2]);
}

/** Drop points that add nothing (Ramer–Douglas–Peucker), so long strokes stay light, and round to 0.1px. */
export function simplify(points: number[], tolerance = 0.6): number[] {
  const n = points.length / 3;
  const round = (v: number) => Math.round(v * 10) / 10;
  if (n <= 2) return points.map((v, i) => (i % 3 === 2 ? Math.round(v * 100) / 100 : round(v)));
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = points[a * 3], ay = points[a * 3 + 1], ap = points[a * 3 + 2];
    const dx = points[b * 3] - ax, dy = points[b * 3 + 1] - ay, dp = points[b * 3 + 2] - ap, len2 = dx * dx + dy * dy;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = points[i * 3] - ax, py = points[i * 3 + 1] - ay;
      const t = len2 ? clamp((px * dx + py * dy) / len2, 0, 1) : 0;
      const off = Math.hypot(px - t * dx, py - t * dy) + Math.abs(points[i * 3 + 2] - (ap + dp * t)) * 4;
      if (off > worst) { worst = off; at = i; }
    }
    if (worst > tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(round(points[i * 3]), round(points[i * 3 + 1]), Math.round(points[i * 3 + 2] * 100) / 100);
  return out;
}

export function strokesBounds(strokes: Stroke[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) if (s.tool !== 'eraser') for (let i = 0; i < s.points.length; i += 3) {
    x0 = Math.min(x0, s.points[i] - s.size / 2); x1 = Math.max(x1, s.points[i] + s.size / 2);
    y0 = Math.min(y0, s.points[i + 1] - s.size / 2); y1 = Math.max(y1, s.points[i + 1] + s.size / 2);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

import { clamp, ease, lerp } from '../anim.ts';
import type { Content } from '../types.ts';
import { at, emphasis, figure, go, memo, round, setFont, write, type Draw } from './cues.ts';
import { niceStep } from './chart.ts';
import { compile, variables } from './expr.ts';
import { alpha } from './theme.ts';

export type Plot = Extract<Content, { type: 'plot' }>;
export interface Curve { name: string; source: string }
/** Curves and numbers, one a line: "sin(a x) : wave", "y = x^2", "a = 2". */
export function readPlot(text: string): { curves: Curve[]; numbers: Record<string, number>; problems: string[] } {
  return memo(`plot:${text}`, () => {
    const curves: Curve[] = [], numbers: Record<string, number> = {}, problems: string[] = [];
    for (const raw of text.split('\n').slice(0, 24)) {
      const line = raw.trim(); if (!line) continue;
      const n = /^([a-wA-W_])\s*=\s*(-?[\d.]+(?:e-?\d+)?)$/.exec(line); if (n) { numbers[n[1].toLowerCase()] = Number(n[2]); continue; }
      const colon = line.lastIndexOf(':'), body = (colon > 0 ? line.slice(0, colon) : line).replace(/^\s*(?:y|[a-z]\(x\))\s*=\s*/i, '').trim(), name = colon > 0 ? line.slice(colon + 1).trim() : body;
      try { compile(body); curves.push({ name, source: body }); } catch (e) { problems.push((e as Error).message); }
    }
    for (const c of curves) for (const v of variables(c.source)) if (v !== 'x' && v !== 't' && !(v in numbers)) problems.push(`"${c.source}" uses ${v}, which has no value. Add a line such as "${v} = 1".`);
    return { curves: curves.slice(0, 8), numbers, problems: [...new Set(problems)] };
  });
}
export const plotProblem = (c: Plot) => { const p = readPlot(c.functions); return p.problems[0] ?? (p.curves.length ? null : 'the plot needs at least one function of x, such as "sin(x)"'); };
const assign = (text: string) => { const m = /([a-z])\s*=\s*(-?[\d.]+)/i.exec(text) ?? (/^\s*(-?[\d.]+)\s*$/.exec(text) ? ['', 'x', text.trim()] : null); return m && Number.isFinite(Number(m[2])) ? { name: m[1].toLowerCase(), value: Number(m[2]) } : null; };

export function drawPlot(c: Plot, d: Draw) {
  const { ctx, look } = d, { curves, numbers } = readPlot(c.functions), w = c.width, h = c.height, fs = clamp(Math.min(h * 0.05, w * 0.032), 11, 38), [x0, x1] = c.x[1] > c.x[0] ? c.x : [c.x[0], c.x[0] + 1], colors = look.palette.map((x, i) => c.colors[i] || (curves.length < 2 && !i ? look.accent : x));
  const vars = { ...numbers, t: d.t };
  for (const q of c.cues) if (q.do === 'set' && at(q, d.fps) <= d.t) for (const part of q.text.split(/[,;]/)) { const s = assign(part); if (s) (vars as Record<string, number>)[s.name] = lerp((vars as Record<string, number>)[s.name] ?? 0, s.value, go(d.t, at(q, d.fps), 1.3)); }
  const f = curves.map((k) => { const run = compile(k.source); return (x: number) => run({ ...vars, x }); }), many = 320;
  // Without a range, the picture is fitted to the curves as they first stand.
  let [y0, y1] = c.y;
  if (!(y1 > y0)) [y0, y1] = memo(`fit:${c.functions}:${c.x}`, () => { const v = curves.flatMap((k) => { const run = compile(k.source); return Array.from({ length: 101 }, (_, i) => run({ ...numbers, t: 0, x: lerp(x0, x1, i / 100) })); }).filter(Number.isFinite).sort((a, b) => a - b); if (!v.length) return [-1, 1]; const lo = v[Math.floor(v.length * 0.02)], hi = v[Math.ceil(v.length * 0.98) - 1], pad = (hi - lo || 2) * 0.14; return [lo - pad, hi + pad]; });
  const X = (x: number) => -w / 2 + ((x - x0) / (x1 - x0)) * w, Y = (y: number) => h / 2 - ((y - y0) / (y1 - y0)) * h, intro = go(d.t, 0, 0.7, 'out'), hair = Math.max(1, fs * 0.055);
  ctx.save();
  const sx = niceStep(x1 - x0, 7), sy = niceStep(y1 - y0, 5), dec = (s: number) => Math.min(4, Math.max(0, -Math.floor(Math.log10(s) + 1e-9))), axisX = clamp(X(0), -w / 2, w / 2), axisY = clamp(Y(0), -h / 2, h / 2);
  ctx.globalAlpha *= intro; ctx.lineWidth = hair; ctx.strokeStyle = look.grid; ctx.beginPath();
  const xs: number[] = [], ys: number[] = []; for (let x = Math.ceil(x0 / sx - 1e-9) * sx; x <= x1 + sx * 1e-6; x += sx) xs.push(Math.abs(x) < sx * 1e-6 ? 0 : x); for (let y = Math.ceil(y0 / sy - 1e-9) * sy; y <= y1 + sy * 1e-6; y += sy) ys.push(Math.abs(y) < sy * 1e-6 ? 0 : y);
  for (const x of xs) { ctx.moveTo(X(x), -h / 2); ctx.lineTo(X(x), -h / 2 + h * intro); } for (const y of ys) { ctx.moveTo(-w / 2, Y(y)); ctx.lineTo(-w / 2 + w * intro, Y(y)); } ctx.stroke();
  ctx.strokeStyle = look.muted; ctx.lineWidth = hair * 1.8; ctx.beginPath(); ctx.moveTo(-w / 2, axisY); ctx.lineTo(-w / 2 + w * intro, axisY); ctx.moveTo(axisX, h / 2); ctx.lineTo(axisX, h / 2 - h * intro); ctx.stroke();
  const o = { size: fs * 0.74, weight: 500, font: look.font, color: look.muted }, low = axisY + fs * 1.4 > h / 2, left = axisX - fs * 2 < -w / 2;
  for (const x of xs) if (x !== 0) write(ctx, figure(x, dec(sx)), X(x), axisY + (low ? -fs * 0.7 : fs * 0.75), { ...o, align: X(x) > w / 2 - fs ? 'right' : X(x) < -w / 2 + fs ? 'left' : 'center' });
  for (const y of ys) if (y !== 0 && Math.abs(Y(y)) < h / 2 - fs * 0.3) write(ctx, figure(y, dec(sy)), axisX + (left ? fs * 0.4 : -fs * 0.4), Y(y), { ...o, align: left ? 'left' : 'right' });
  ctx.globalAlpha /= intro || 1;
  const strong = emphasis(c.cues, d, 0.18), drawn = go(d.t, 0.35, Math.max(0.05, c.seconds), 'inOut'), which = (target: string) => { const k = target.trim().toLowerCase(), i = curves.findIndex((q) => q.name.toLowerCase() === k || q.source.toLowerCase() === k); return i >= 0 ? i : /^\d+$/.test(k) && curves[Number(k) - 1] ? Number(k) - 1 : 0; };
  ctx.save(); ctx.beginPath(); ctx.rect(-w / 2, -h / 2 - fs, w, h + 2 * fs); ctx.clip();
  for (const q of c.cues) if (q.do === 'area' && at(q, d.fps) <= d.t && f.length) {
    const m = q.text.match(/-?[\d.]+(?:e-?\d+)?(?=\s*(?:\.\.|to|,|–|$))/gi)?.map((x) => Number(x.replace(/\.+$/, ''))) ?? [], i = which(q.target), a = Math.min(m[0] ?? x0, m[1] ?? x1), b = Math.max(m[0] ?? x0, m[1] ?? x1), k = go(d.t, at(q, d.fps), 1), to = lerp(a, b, k); ctx.beginPath(); ctx.moveTo(X(a), Y(0));
    for (let s = 0; s <= 120; s++) { const x = lerp(a, to, s / 120), y = f[i](x); if (Number.isFinite(y)) ctx.lineTo(X(x), Y(clamp(y, y0 - (y1 - y0), y1 + (y1 - y0)))); } ctx.lineTo(X(to), Y(0)); ctx.closePath(); ctx.fillStyle = alpha(colors[i % 8], 0.24); ctx.fill();
  }
  f.forEach((run, i) => {
    const delay = f.length > 1 ? (i / f.length) * 0.35 : 0, k = clamp((drawn - delay) / (1 - 0.35 * (f.length > 1 ? (f.length - 1) / f.length : 0)), 0, 1); if (k <= 0) return;
    ctx.save(); ctx.globalAlpha *= strong(curves[i].name); ctx.beginPath(); let down = false, prev = NaN;
    for (let s = 0; s <= many; s++) { const x = lerp(x0, x1, (s / many) * k), y = run(x); if (!Number.isFinite(y) || (down && Math.abs(y - prev) > (y1 - y0) * 1.5)) { down = false; prev = y; continue; } const py = Y(clamp(y, y0 - (y1 - y0), y1 + (y1 - y0))); down ? ctx.lineTo(X(x), py) : ctx.moveTo(X(x), py); down = true; prev = y; }
    ctx.strokeStyle = colors[i % 8]; ctx.lineWidth = fs * 0.17; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); ctx.restore();
  });
  ctx.restore();
  if (curves.length > 1 || (curves[0] && curves[0].name !== curves[0].source)) { let ly = -h / 2 + fs * 0.9; ctx.save(); ctx.globalAlpha *= intro; const widest = Math.max(...curves.map((q) => { setFont(ctx, fs * 0.86, 600, look.font); return ctx.measureText(q.name).width; })), lx = w / 2 - widest - fs * 1.6; round(ctx, lx - fs * 0.6, -h / 2, widest + fs * 2.2, curves.length * fs * 1.35 + fs * 0.45, fs * 0.35); ctx.fillStyle = alpha(look.bg, 0.86); ctx.fill(); curves.forEach((q, i) => { ctx.save(); ctx.globalAlpha *= strong(q.name); ctx.strokeStyle = colors[i % 8]; ctx.lineWidth = fs * 0.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + fs * 0.85, ly); ctx.stroke(); write(ctx, q.name, lx + fs * 1.3, ly, { size: fs * 0.86, weight: 600, font: look.font, color: look.text }); ctx.restore(); ly += fs * 1.35; }); ctx.restore(); }
  // One travelling point for each curve that has one.
  const spots = new Map<number, { x: number; tangent: number; show: number }>();
  for (const q of c.cues) if ((q.do === 'point' || q.do === 'tangent') && at(q, d.fps) <= d.t && f.length) { const i = which(q.target), s = assign(q.text), k = go(d.t, at(q, d.fps), 1.4), old = spots.get(i), x = s?.name === 'x' || s ? s!.value : (x0 + x1) / 2; spots.set(i, { x: old ? lerp(old.x, x, k) : x, tangent: q.do === 'tangent' ? (old ? Math.max(old.tangent, k) : ease('out', clamp((d.t - at(q, d.fps)) / 0.6, 0, 1))) : (old?.tangent ?? 0) * (1 - k), show: old ? 1 : go(d.t, at(q, d.fps), 0.4, 'back') }); }
  for (const [i, s] of spots) {
    const y = f[i](s.x), px = X(s.x), py = Y(y), e = (x1 - x0) * 1e-4, slope = (f[i](s.x + e) - f[i](s.x - e)) / (2 * e); if (!Number.isFinite(y)) continue;
    ctx.save(); ctx.lineCap = 'round';
    if (s.tangent > 0 && Number.isFinite(slope)) { const dx = X(1) - X(0), dy = Y(slope) - Y(0), l = Math.hypot(dx, dy) || 1, r = w * 0.17 * s.tangent; ctx.strokeStyle = look.text; ctx.lineWidth = fs * 0.12; ctx.beginPath(); ctx.moveTo(px - (dx / l) * r, py - (dy / l) * r); ctx.lineTo(px + (dx / l) * r, py + (dy / l) * r); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(px, py, fs * 0.46 * s.show, 0, 7); ctx.fillStyle = look.bg; ctx.fill(); ctx.beginPath(); ctx.arc(px, py, fs * 0.33 * s.show, 0, 7); ctx.fillStyle = colors[i % 8]; ctx.fill();
    const label = s.tangent > 0.5 ? `slope ${figure(slope, 2)}` : `(${figure(s.x, 2)}, ${figure(y, 2)})`; setFont(ctx, fs * 0.82, 650, look.font); const tw = ctx.measureText(label).width + fs, bx = clamp(px - tw / 2, -w / 2, w / 2 - tw), by = py - fs * 2.3 < -h / 2 ? py + fs * 0.9 : py - fs * 2.3; ctx.globalAlpha *= clamp(s.show, 0, 1); round(ctx, bx, by, tw, fs * 1.45, fs * 0.35); ctx.fillStyle = look.text; ctx.fill(); write(ctx, label, bx + tw / 2, by + fs * 0.75, { size: fs * 0.82, weight: 650, font: look.font, color: look.bg, align: 'center' }); ctx.restore();
  }
  ctx.restore();
}

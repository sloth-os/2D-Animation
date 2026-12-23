import { clamp, ease, lerp } from '../anim.ts';
import type { Content } from '../types.ts';
import { at, compact, emphasis, figure, go, memo, round, setFont, version, write, type Draw } from './cues.ts';
import { alpha } from './theme.ts';

export type Chart = Extract<Content, { type: 'chart' }>;
export interface Table { corner: string; columns: string[]; rows: { name: string; values: (number | null)[] }[] }

/** Read CSV: the first row names the columns, the first column the rows. Tabs work too, as spreadsheets paste them. */
export function readTable(csv: string): Table {
  return memo(`csv:${csv}`, () => {
    const sep = csv.includes('\t') ? '\t' : ',', lines: string[][] = [[]];
    let cell = '', quoted = false;
    for (let i = 0; i < csv.length; i++) {
      const c = csv[i];
      if (quoted) { if (c === '"') { if (csv[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
      else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === sep) { lines.at(-1)!.push(cell.trim()); cell = ''; }
      else if (c === '\n') { lines.at(-1)!.push(cell.trim()); cell = ''; lines.push([]); } else if (c !== '\r') cell += c;
    }
    lines.at(-1)!.push(cell.trim());
    const [head = [], ...rest] = lines.filter((l) => l.some(Boolean)).slice(0, 401), width = Math.min(200, Math.max(head.length, ...rest.map((r) => r.length)));
    const number = (s = '') => { const n = Number(s.replace(/[\s,_$€£%]/g, '').replace('−', '-')); return s.trim() && Number.isFinite(n) ? n : null; };
    return { corner: head[0] ?? '', columns: Array.from({ length: Math.max(0, width - 1) }, (_, i) => head[i + 1] ?? ''), rows: rest.map((r) => ({ name: r[0] ?? '', values: Array.from({ length: Math.max(0, width - 1) }, (_, i) => number(r[i + 1])) })) };
  });
}
/** A round step that cuts a range into about `n` parts. */
export function niceStep(range: number, n = 4) { const raw = Math.max(1e-12, range) / n, p = 10 ** Math.floor(Math.log10(raw)), k = raw / p; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * p; }

interface Bar { name: string; at: number; order: number; show: number; values: number[] }
interface Range { lo: number; hi: number; step: number }
/** Tables as they stand at a moment: rows and columns with the same names travel from one table to the next. */
function blend(a: Table, b: Table, k: number): { columns: { name: string; show: number }[]; rows: Bar[] } {
  const only = (t: Table) => ({ columns: t.columns.map((name) => ({ name, show: 1 })), rows: t.rows.map((r, i) => ({ name: r.name, at: i, order: i, show: 1, values: r.values.map((v) => v ?? NaN) })) });
  if (k >= 1 || a === b) return only(b);
  const columns = [...b.columns, ...a.columns.filter((c) => !b.columns.includes(c))].map((name) => ({ name, show: b.columns.includes(name) ? (a.columns.includes(name) ? 1 : k) : 1 - k }));
  const find = (t: Table, name: string, col: string) => { const i = t.columns.indexOf(col); return i < 0 ? null : t.rows.find((r) => r.name === name)?.values[i] ?? null; };
  // With one column in each, a renamed column is still the same measure.
  const paired = a.columns.length === 1 && b.columns.length === 1, cols = paired ? [{ name: b.columns[0], show: 1 }] : columns;
  const names = [...b.rows.map((r) => r.name), ...a.rows.map((r) => r.name).filter((n) => !b.rows.some((r) => r.name === n))];
  return { columns: cols, rows: names.map((name) => {
    const i = a.rows.findIndex((r) => r.name === name), j = b.rows.findIndex((r) => r.name === name);
    return { name, order: j < 0 ? i : j, at: i < 0 ? j : j < 0 ? i : lerp(i, j, k), show: i < 0 ? k : j < 0 ? 1 - k : 1, values: cols.map((c) => { const x = find(a, name, paired ? a.columns[0] : c.name), y = find(b, name, c.name); return x === null && y === null ? NaN : lerp(x ?? 0, y ?? 0, k); }) };
  }) };
}
function range(t: Table, stacked: boolean, fromZero: boolean): Range {
  const all = t.rows.flatMap((r) => (stacked ? [r.values.reduce<number>((n, v) => n + Math.max(0, v ?? 0), 0), r.values.reduce<number>((n, v) => n + Math.min(0, v ?? 0), 0)] : r.values.filter((v) => v !== null)));
  let hi = Math.max(...all, -Infinity), lo = Math.min(...all, Infinity);
  if (!all.length) return { lo: 0, hi: 1, step: 0.25 };
  if (fromZero || lo > 0 && lo < hi * 0.72) lo = Math.min(0, lo);
  if (fromZero) hi = Math.max(0, hi);
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo);
  return { lo: Math.floor(lo / step + 1e-9) * step, hi: Math.ceil(hi / step - 1e-9) * step, step };
}

export const chartEnd = (c: Chart) => c.seconds;

export function drawChart(c: Chart, d: Draw) {
  const { ctx, look } = d, w = c.width, h = c.height, fs = clamp(Math.min(h * 0.052, w * 0.034), 11, 40), gap = fs * 0.7;
  const v = version(c.data, 'data', c.cues, d, 1.1), A = readTable(v.from), B = readTable(v.to), k = ease('inOut', v.k);
  // One series is the subject, so it wears the accent. Several keep an order of hues that can be told apart.
  const alone = !['race', 'pie', 'donut'].includes(c.kind) && (c.kind === 'scatter' || Math.max(A.columns.length, B.columns.length) < 2), colors = look.palette.map((x, i) => c.colors[i] || (alone && !i ? look.accent : x));
  ctx.save(); ctx.translate(-w / 2, -h / 2);
  let top = 0;
  const intro = go(d.t, 0, 0.5, 'out');
  if (c.title) { ctx.globalAlpha *= intro; write(ctx, c.title, 0, fs * 0.8, { size: fs * 1.45, weight: 700, font: look.font, color: look.text, max: w }); ctx.globalAlpha /= intro || 1; top = fs * 2.3; }
  const bottom = c.source ? h - fs * 1.7 : h;
  if (c.source) { ctx.save(); ctx.globalAlpha *= intro; write(ctx, c.source, 0, h - fs * 0.45, { size: fs * 0.72, weight: 400, font: look.font, color: look.muted, max: w }); ctx.restore(); }
  const strong = emphasis(c.cues, d);
  if (!B.rows.length || !B.columns.length) write(ctx, 'Add a table with one row for each bar', w / 2, h / 2, { size: fs, color: look.muted, align: 'center', max: w });
  else if (c.kind === 'race') race(c, d, B, { x: 0, y: top, w, h: bottom - top }, fs, colors, strong);
  else if (c.kind === 'pie' || c.kind === 'donut') pie(c, d, A, B, k, { x: 0, y: top, w, h: bottom - top }, fs, colors, strong);
  else {
    const now = blend(A, B, k), scatter = c.kind === 'scatter', lines = c.kind === 'line' || c.kind === 'area', stacked = c.kind === 'stacked';
    const ends = lines && now.columns.length > 1 && now.columns.length <= 4;
    if (now.columns.length > 1 && !scatter && !(ends && apart(c, B, bottom - top, fs))) { legend(d, now.columns.map((x, i) => ({ ...x, color: colors[i % 8] })), top, w, fs, intro); top += fs * 1.9; }
    axes(c, d, A, B, now, k, { x: 0, y: top + fs * 0.5, w, h: bottom - top - fs * 0.5 }, fs, gap, colors, strong, { scatter, lines, stacked, ends: ends && apart(c, B, bottom - top, fs) });
  }
  ctx.restore();
}
/** Whether every line's end is far enough from the others to carry its own name. */
function apart(c: Chart, t: Table, height: number, fs: number) {
  const r = range(t, false, c.kind === 'area'), y = t.columns.map((_, i) => { const v = [...t.rows].reverse().map((x) => x.values[i]).find((x) => x !== null); return ((v ?? 0) - r.lo) / (r.hi - r.lo) * height * 0.8; }).sort((a, b) => a - b);
  return y.every((v, i) => !i || v - y[i - 1] > fs * 1.25);
}
function legend({ ctx, look }: Draw, items: { name: string; color: string; show: number }[], y: number, w: number, fs: number, k: number) {
  let x = 0; ctx.save();
  for (const it of items) {
    setFont(ctx, fs * 0.86, 500, look.font); const tw = ctx.measureText(it.name).width;
    if (x + tw + fs * 1.4 > w) break;
    ctx.globalAlpha = k * it.show; round(ctx, x, y + fs * 0.12, fs * 0.72, fs * 0.72, fs * 0.18); ctx.fillStyle = it.color; ctx.fill();
    write(ctx, it.name, x + fs * 1.05, y + fs * 0.5, { size: fs * 0.86, weight: 500, font: look.font, color: look.muted }); x += tw + fs * 2.3;
  }
  ctx.restore();
}
interface Frame { x: number; y: number; w: number; h: number }
const say = (c: Chart, v: number, step = 0) => { const big = Math.abs(v) >= 10000 || step >= 5000, d = big ? 0 : step ? Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (step / 10 ** Math.floor(Math.log10(step) + 1e-9) === 2.5 ? 1 : 0)) : Number.isInteger(v) ? 0 : Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2; return `${v < 0 ? '−' : ''}${c.prefix}${big ? compact(Math.abs(v)) : figure(Math.abs(v), Math.min(6, d))}${c.suffix}`; };
/** The same number of decimals on every mark of a chart, taken from its table. */
const places = (t: Table) => Math.min(3, Math.max(0, ...t.rows.flatMap((r) => r.values.map((v) => (v === null || Number.isInteger(v) ? 0 : (String(v).split('.')[1] ?? '').length)))));
const value = (c: Chart, v: number, d: number) => (Math.abs(v) >= 1e5 ? say(c, Math.round(v)) : `${v < 0 ? '−' : ''}${c.prefix}${figure(Math.abs(v), d)}${c.suffix}`);

function axes(c: Chart, d: Draw, A: Table, B: Table, now: ReturnType<typeof blend>, k: number, f: Frame, fs: number, gap: number, colors: string[], strong: ReturnType<typeof emphasis>, o: { scatter: boolean; lines: boolean; stacked: boolean; ends: boolean }) {
  const { ctx, look } = d, small = fs * 0.82, flat = c.kind === 'bars', zero = !o.lines && !o.scatter, digits = places(B);
  const pick = (t: Table): Table => (o.scatter ? { ...t, rows: t.rows.map((r) => ({ ...r, values: [r.values[1] ?? null] })) } : t);
  const ra = range(pick(A), o.stacked, zero || c.kind === 'area'), rb = range(pick(B), o.stacked, zero || c.kind === 'area'), lo = lerp(ra.lo, rb.lo, k), hi = lerp(ra.hi, rb.hi, k);
  setFont(ctx, small, 500, look.font);
  const ticks = (r: Range) => { const out: number[] = []; for (let v = r.lo; v <= r.hi + r.step * 1e-6; v += r.step) out.push(Math.abs(v) < r.step * 1e-6 ? 0 : v); return out; };
  // One series with a value on every bar needs no scale beside it.
  const marked = c.values && !o.lines && !o.scatter && now.columns.length === 1 && !o.stacked, scale = !marked;
  const nameWidth = flat ? Math.min(f.w * 0.34, Math.max(...now.rows.map((r) => ctx.measureText(r.name).width))) : 0, scaleWidth = !flat && scale ? Math.max(...ticks(rb).map((t) => ctx.measureText(say(c, t, rb.step)).width)) : 0;
  const right = o.ends ? Math.min(f.w * 0.26, Math.max(...now.columns.map((x) => ctx.measureText(x.name).width)) + fs * 0.9) : o.lines ? fs * 2.6 : flat ? fs * (marked ? 4.2 : 0.6) : 0;
  const x0 = f.x + (flat ? nameWidth + gap : scale ? scaleWidth + gap : 0), x1 = f.x + f.w - right, y0 = f.y + (marked && !flat ? fs * 1.5 : fs * 0.4), y1 = f.y + f.h - (flat && !scale ? 0 : fs * (o.scatter ? 2.9 : 1.75)), W = x1 - x0, H = y1 - y0;
  const pos = (v: number) => (v - lo) / (hi - lo || 1), Y = (v: number) => y1 - pos(v) * H, X = (v: number) => x0 + pos(v) * W;
  const intro = go(d.t, 0, 0.6, 'out'), hair = Math.max(1, fs * 0.055);
  // Scale: hairlines that stay behind the data.
  if (scale) for (const [r, a] of k < 1 && (ra.step !== rb.step || ra.lo !== rb.lo || ra.hi !== rb.hi) ? [[ra, 1 - k], [rb, k]] as const : [[rb, 1]] as const) for (const t of ticks(r)) {
    if (pos(t) < -0.01 || pos(t) > 1.01) continue;
    ctx.save(); ctx.globalAlpha *= a * intro; ctx.strokeStyle = t === 0 ? look.muted : look.grid; ctx.lineWidth = hair; ctx.beginPath();
    if (flat) { ctx.moveTo(X(t), y0); ctx.lineTo(X(t), y1); } else { ctx.moveTo(x0, Y(t)); ctx.lineTo(x0 + W * intro, Y(t)); } ctx.stroke();
    if (flat) write(ctx, say(c, t, r.step), X(t), y1 + fs * 0.9, { size: small, weight: 500, font: look.font, color: look.muted, align: 'center' }); else write(ctx, say(c, t, r.step), x0 - gap * 0.7, Y(t), { size: small, weight: 500, font: look.font, color: look.muted, align: 'right' });
    ctx.restore();
  }
  else { ctx.save(); ctx.strokeStyle = look.muted; ctx.globalAlpha *= intro * 0.7; ctx.lineWidth = hair; ctx.beginPath(); if (flat) { ctx.moveTo(X(Math.max(0, lo)), y0); ctx.lineTo(X(Math.max(0, lo)), y1); } else { ctx.moveTo(x0, Y(0)); ctx.lineTo(x0 + W * intro, Y(0)); } ctx.stroke(); ctx.restore(); }
  const n = Math.max(1, lerp(A.rows.length, B.rows.length, k)), spots: Record<string, [number, number]> = {}, seconds = Math.max(0.05, c.seconds);

  if (o.scatter) {
    const col = (t: Table) => range({ ...t, rows: t.rows.map((r) => ({ ...r, values: [r.values[0] ?? null] })) }, false, false), xa = col(A), xb = col(B), xl = lerp(xa.lo, xb.lo, k), xh = lerp(xa.hi, xb.hi, k), PX = (v: number) => x0 + ((v - xl) / (xh - xl || 1)) * W;
    for (const t of ticks(xb)) if (t >= xl && t <= xh + 1e-9) { ctx.save(); ctx.globalAlpha *= intro * k; write(ctx, figure(t, Math.min(4, Math.max(0, -Math.floor(Math.log10(xb.step))))), PX(t), y1 + fs * 0.85, { size: small, weight: 500, font: look.font, color: look.muted, align: 'center' }); ctx.restore(); }
    write(ctx, B.columns[0] ?? '', x0 + W / 2, y1 + fs * 2.2, { size: small, weight: 600, font: look.font, color: look.muted, align: 'center' });
    write(ctx, B.columns[1] ?? '', x0, f.y - fs * 0.35, { size: small, weight: 600, font: look.font, color: look.muted });
    const sizes = now.rows.map((r) => r.values[2]).filter((v) => v > 0), most = Math.max(...sizes, 0);
    for (const r of [...now.rows].sort((a, b) => (b.values[2] || 0) - (a.values[2] || 0))) {
      if (!(Number.isFinite(r.values[0]) && Number.isFinite(r.values[1]))) continue;
      const s = go(d.t, (r.order / n) * seconds * 0.7, 0.45, 'back') * r.show, px = PX(r.values[0]), py = Y(r.values[1]), rad = Math.max(0, (most ? Math.sqrt((r.values[2] || 0) / most) * fs * 1.9 + fs * 0.25 : fs * 0.42) * s), e = strong(r.name);
      ctx.save(); ctx.globalAlpha *= e; ctx.beginPath(); ctx.arc(px, py, rad + fs * 0.1 * s, 0, 7); ctx.fillStyle = look.bg; ctx.fill(); ctx.beginPath(); ctx.arc(px, py, rad, 0, 7); ctx.fillStyle = most ? alpha(colors[0], 0.72) : colors[0]; ctx.fill();
      if (strong.picked.includes(r.name.toLowerCase()) || now.rows.length <= 8) { ctx.globalAlpha *= clamp(s, 0, 1); write(ctx, r.name, px + rad + fs * 0.4, py, { size: small, weight: 600, font: look.font, color: look.text }); }
      ctx.restore(); spots[r.name] = [px, py - rad];
    }
  } else if (o.lines) {
    const last = B.rows.length - 1, px = (i: number) => x0 + (n <= 1 ? W / 2 : (i / Math.max(1, n - 1)) * W), rows = [...now.rows].sort((a, b) => a.at - b.at), drawn = go(d.t, 0.25, seconds, 'inOut'), reach = drawn * (rows.length - 1);
    // Only as many names under the axis as fit.
    setFont(ctx, small, 500, look.font);
    const wide = Math.max(...rows.map((r) => ctx.measureText(r.name).width)) + fs * 0.9, every = Math.max(1, Math.ceil((wide * n) / Math.max(1, W)));
    rows.forEach((r, i) => { if (i % every && !(i === last && every > 1 && i % every > every / 2)) return; ctx.save(); ctx.globalAlpha *= intro * r.show; write(ctx, r.name, px(r.at), y1 + fs * 0.95, { size: small, weight: 500, font: look.font, color: look.muted, align: 'center' }); ctx.restore(); });
    now.columns.forEach((col, s) => {
      const color = colors[s % 8], e = strong(col.name) * col.show, pts = rows.map((r) => [px(r.at), Y(r.values[s]), r.values[s]] as const);
      const upto: [number, number, number][] = [];
      pts.forEach((p, i) => { if (!Number.isFinite(p[2])) return; if (i <= reach + 1e-6) upto.push([...p]); else if (i - 1 < reach && Number.isFinite(pts[i - 1]?.[2])) { const q = pts[i - 1], u = reach - (i - 1); upto.push([lerp(q[0], p[0], u), lerp(q[1], p[1], u), lerp(q[2], p[2], u)]); } });
      if (!upto.length) return;
      ctx.save(); ctx.globalAlpha *= e;
      if (c.kind === 'area') { ctx.beginPath(); upto.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.lineTo(upto.at(-1)![0], Y(Math.max(0, lo))); ctx.lineTo(upto[0][0], Y(Math.max(0, lo))); ctx.closePath(); ctx.fillStyle = alpha(color, 0.16); ctx.fill(); }
      ctx.beginPath(); upto.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.strokeStyle = color; ctx.lineWidth = fs * 0.17; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke();
      const [ex, ey, ev] = upto.at(-1)!; ctx.beginPath(); ctx.arc(ex, ey, fs * 0.42, 0, 7); ctx.fillStyle = look.bg; ctx.fill(); ctx.beginPath(); ctx.arc(ex, ey, fs * 0.3, 0, 7); ctx.fillStyle = color; ctx.fill();
      if (o.ends) write(ctx, col.name, ex + fs * 0.7, ey, { size: small, weight: 600, font: look.font, color: look.text });
      if (c.values && (now.columns.length === 1 || o.ends)) write(ctx, value(c, ev, digits), Math.max(ex + (ex > x1 - fs * 2 && !o.ends ? fs * 0.6 : 0), x0 + fs * 1.6), ey - fs * 0.95, { size: fs, weight: 700, font: look.font, color: look.text, align: 'center' });
      ctx.restore();
      if (!s) rows.forEach((r, i) => { if (Number.isFinite(pts[i][2])) spots[r.name] = [pts[i][0], pts[i][1]]; });
    });
  } else {
    const band = (flat ? H : W) / n, series = o.stacked ? 1 : now.columns.length, thick = Math.min(band * 0.62, fs * 4.6 * Math.max(1, series * 0.7)), one = thick / series, space = series > 1 ? Math.min(one * 0.12, fs * 0.14) : 0, r = Math.min(fs * 0.28, one * 0.3);
    setFont(ctx, small, 500, look.font);
    const every = flat ? 1 : Math.max(1, Math.ceil((Math.min(fs * 5, Math.max(...now.rows.map((x) => ctx.measureText(x.name).width))) + fs * 0.4) / band * 0.999));
    for (const row of now.rows) {
      const mid = (row.at + 0.5) * band, grow = go(d.t, 0.2 + (row.order / n) * seconds * 0.55, Math.max(0.3, seconds * 0.45), 'expo') * row.show; let up = 0, down = 0;
      ctx.save(); ctx.globalAlpha *= intro * row.show;
      if (flat) write(ctx, row.name, x0 - gap * 0.8, y0 + mid, { size: small, weight: 600, font: look.font, color: look.text, align: 'right', max: nameWidth }); else if (row.order % every === 0) write(ctx, row.name, x0 + mid, y1 + fs * 0.95, { size: small, weight: 600, font: look.font, color: look.text, align: 'center', max: every > 1 ? band * every : band * 0.98 });
      ctx.restore();
      row.values.forEach((raw, s) => {
        if (!Number.isFinite(raw)) return;
        const v = raw * grow, base = o.stacked ? (v >= 0 ? up : down) : 0, tip = base + v, seen = strong(row.name, now.columns[s].name);
        if (o.stacked) { if (v >= 0) up = tip; else down = tip; }
        const from = (o.stacked ? 0 : -thick / 2 + s * one) + space / 2, size = (o.stacked ? thick : one) - space, a = flat ? X(clamp(base, lo, hi)) : Y(clamp(base, lo, hi)), b = flat ? X(clamp(tip, lo, hi)) : Y(clamp(tip, lo, hi)), len = Math.abs(b - a), q = Math.min(r, len);
        const top = !o.stacked || row.values.slice(s + 1).every((x) => !(x > 0)), seam = o.stacked && !top ? Math.min(fs * 0.1, len) : 0;
        ctx.save(); ctx.globalAlpha *= seen * now.columns[s].show; ctx.fillStyle = colors[s % 8];
        const off = o.stacked ? -thick / 2 : 0;
        if (flat) round(ctx, Math.min(a, b), y0 + mid + from + off, len - seam, size, !top ? 0 : v >= 0 ? [0, q, q, 0] : [q, 0, 0, q]); else round(ctx, x0 + mid + from + off, Math.min(a, b) + seam, size, len - seam, !top ? 0 : v >= 0 ? [q, q, 0, 0] : [0, 0, q, q]);
        ctx.fill();
        if (marked) { ctx.globalAlpha *= clamp(grow * 1.5, 0, 1); const t = value(c, v, digits); if (flat) write(ctx, t, b + (v >= 0 ? fs * 0.45 : -fs * 0.45), y0 + mid, { size: fs * 0.95, weight: 700, font: look.font, color: look.text, align: v >= 0 ? 'left' : 'right' }); else write(ctx, t, x0 + mid, b + (v >= 0 ? -fs * 0.75 : fs * 0.75), { size: fs * 0.95, weight: 700, font: look.font, color: look.text, align: 'center', max: band * 1.1 }); }
        ctx.restore();
        spots[row.name] = flat ? [b, y0 + mid - thick / 2] : [x0 + mid, Math.min(b, spots[row.name]?.[1] ?? Infinity) - (s === 0 && marked ? fs * 1.3 : 0)];
      });
    }
  }
  notes(c, d, spots, fs, f);
}
/** A few words that point at one row. */
function notes(c: Chart, d: Draw, spots: Record<string, [number, number]>, fs: number, f: Frame) {
  const list = c.cues.filter((q) => q.do === 'note' && at(q, d.fps) <= d.t), q = list.at(-1);
  if (!q || !q.text) return;
  const name = Object.keys(spots).find((x) => x.toLowerCase() === q.target.trim().toLowerCase()), { ctx, look } = d;
  if (!name) return;
  const k = go(d.t, at(q, d.fps), 0.45, 'back'), [x, y] = spots[name];
  setFont(ctx, fs * 0.92, 600, look.font);
  const w = ctx.measureText(q.text).width + fs * 1.3, h = fs * 1.9, left = clamp(x - w / 2, f.x, f.x + f.w - w), above = y - h - fs * 0.8 > f.y - fs * 1.6, top = above ? y - h - fs * 0.8 : y + fs * 0.9;
  ctx.save(); ctx.translate(x, y); ctx.scale(Math.max(0.001, k), Math.max(0.001, k)); ctx.translate(-x, -y);
  round(ctx, left, top, w, h, fs * 0.45); ctx.fillStyle = look.text; ctx.fill(); ctx.beginPath();
  const edge = above ? top + h - 1 : top + 1, tip = above ? y - fs * 0.15 : y + fs * 0.2, tx = clamp(x, left + fs * 0.7, left + w - fs * 0.7); ctx.moveTo(tx - fs * 0.35, edge); ctx.lineTo(x, tip); ctx.lineTo(tx + fs * 0.35, edge); ctx.closePath(); ctx.fill();
  write(ctx, q.text, left + w / 2, top + h / 2 + fs * 0.04, { size: fs * 0.92, weight: 600, font: look.font, color: look.bg, align: 'center' }); ctx.restore();
}
function pie(c: Chart, d: Draw, A: Table, B: Table, k: number, f: Frame, fs: number, colors: string[], strong: ReturnType<typeof emphasis>) {
  const { ctx, look } = d, rows = blend({ ...A, columns: A.columns.slice(0, 1) }, { ...B, columns: B.columns.slice(0, 1) }, k).rows.filter((r) => r.values[0] > 0), total = rows.reduce((n, r) => n + r.values[0], 0) || 1;
  const R = Math.min(f.h * 0.46, f.w * 0.27), cx = f.w * 0.5 - (f.w > f.h * 1.15 ? f.w * 0.2 : 0), side = f.w > f.h * 1.15, cy = f.y + (side ? f.h / 2 : R + fs * 0.4), sweep = go(d.t, 0.1, Math.max(0.05, c.seconds), 'inOut'), hole = c.kind === 'donut' ? R * 0.62 : 0, digits = places(B);
  let a = -Math.PI / 2; const spots: Record<string, [number, number]> = {}, line = Math.min(fs * 2.1, (side ? f.h : f.h - 2 * R - fs * 1.4) / Math.max(1, rows.length));
  const longest = Math.max(...rows.map((r) => { setFont(ctx, fs, 600, look.font); return ctx.measureText(r.name).width; }), fs * 4), keyX = side ? cx + R + fs * 2.2 : cx - (longest + fs * 6) / 2, room = f.x + f.w - keyX;
  rows.forEach((r) => {
    const i = [...B.rows.map((x) => x.name), ...A.rows.map((x) => x.name)].indexOf(r.name), color = colors[Math.max(0, i) % 8], e = strong(r.name), part = (r.values[0] / total) * Math.PI * 2 * sweep, m = a + part / 2, out = strong.picked.includes(r.name.toLowerCase()) ? go(d.t, 0, 1) * R * 0.05 * strong.k : 0;
    ctx.save(); ctx.globalAlpha *= e; ctx.translate(cx + Math.cos(m) * out, cy + Math.sin(m) * out); ctx.beginPath();
    if (hole) { ctx.arc(0, 0, R, a, a + part); ctx.arc(0, 0, hole, a + part, a, true); } else { ctx.moveTo(0, 0); ctx.arc(0, 0, R, a, a + part); } ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    if (rows.length > 1) { ctx.strokeStyle = look.bg; ctx.lineWidth = Math.max(2, fs * 0.16); ctx.lineJoin = 'round'; ctx.stroke(); } ctx.restore();
    spots[r.name] = [cx + Math.cos(m) * R * 0.9, cy + Math.sin(m) * R * 0.9]; a += part;
    const ky = (side ? f.y + f.h / 2 - ((rows.length - 1) * line) / 2 : cy + R + fs * 1.6) + r.at * line, s = go(d.t, 0.3 + (r.at / rows.length) * c.seconds, 0.4, 'out') * r.show;
    ctx.save(); ctx.globalAlpha *= e * s; round(ctx, keyX, ky - fs * 0.4, fs * 0.8, fs * 0.8, fs * 0.2); ctx.fillStyle = color; ctx.fill();
    write(ctx, r.name, keyX + fs * 1.25, ky, { size: fs, weight: 600, font: look.font, color: look.text, max: room - fs * 6 }); write(ctx, c.suffix || c.prefix || !c.values ? value(c, r.values[0], digits) : `${Math.round((r.values[0] / total) * 100)}%`, keyX + Math.min(room, longest + fs * 5.6), ky, { size: fs, weight: 700, font: look.font, color: look.text, align: 'right' }); ctx.restore();
  });
  if (hole && strong.picked.length === 1) { const r = rows.find((x) => x.name.toLowerCase() === strong.picked[0]); if (r) { ctx.save(); ctx.globalAlpha *= strong.k; write(ctx, `${Math.round((r.values[0] / total) * 100)}%`, cx, cy, { size: R * 0.42, weight: 800, font: look.font, color: look.text, align: 'center' }); ctx.restore(); } }
  notes(c, d, spots, fs, f);
}
/** Bars that overtake each other as the columns, which are moments, go by. */
function race(c: Chart, d: Draw, t: Table, f: Frame, fs: number, colors: string[], strong: ReturnType<typeof emphasis>) {
  const { ctx, look } = d, last = t.columns.length - 1, wait = 0.5, raw = ((d.t - wait) / Math.max(0.1, c.seconds)) * last, u = clamp(raw, 0, last), pace = last / Math.max(0.1, c.seconds);
  const value_ = (i: number, x: number) => { const a = Math.floor(clamp(x, 0, last)), b = Math.min(last, a + 1), v = t.rows[i].values; return lerp(v[a] ?? 0, v[b] ?? 0, clamp(x, 0, last) - a); };
  const order = (x: number) => { const v = t.rows.map((_, i) => value_(i, x)), s = v.map((_, i) => i).sort((a, b) => v[b] - v[a] || a - b), r: number[] = []; s.forEach((i, n) => { r[i] = n; }); return r; };
  // Places are averaged over half a second, so that one bar glides past another.
  const samples = Array.from({ length: 9 }, (_, i) => order(raw + (i - 4) * 0.075 * pace)), place = t.rows.map((_, i) => samples.reduce((n, s) => n + s[i], 0) / 9), values = t.rows.map((_, i) => value_(i, u));
  const count = Math.min(t.rows.length, 10, Math.max(3, Math.floor(f.h / (fs * 1.9)))), band = f.h / count, most = Math.max(...values, 1e-9);
  setFont(ctx, fs, 600, look.font);
  const names = Math.min(f.w * 0.3, Math.max(...t.rows.map((r) => ctx.measureText(r.name).width))), x0 = f.x + names + fs * 0.8, W = f.w - names - fs * 0.8 - fs * 5, digits = places(t), intro = go(d.t, 0, wait, 'out');
  ctx.save(); ctx.beginPath(); ctx.rect(f.x - fs * 40, f.y, f.w + fs * 80, f.h + 1); ctx.clip();
  t.rows.map((_, i) => i).sort((a, b) => place[b] - place[a]).forEach((i) => {
    if (place[i] > count) return;
    const y = f.y + place[i] * band, r = t.rows[i], len = Math.max(0, (values[i] / most) * W * go(d.t, 0.05 * Math.min(place[i], count), 0.7, 'expo'));
    ctx.save(); ctx.globalAlpha *= strong(r.name) * clamp(count + 0.4 - place[i], 0, 1) * intro; round(ctx, x0, y + band * 0.14, len, band * 0.72, [0, fs * 0.28, fs * 0.28, 0]); ctx.fillStyle = i < 8 ? colors[i] : look.muted; ctx.fill();
    write(ctx, r.name, x0 - fs * 0.5, y + band / 2, { size: Math.min(fs, band * 0.6), weight: 600, font: look.font, color: look.text, align: 'right', max: names }); write(ctx, value(c, values[i], digits), x0 + len + fs * 0.45, y + band / 2, { size: Math.min(fs, band * 0.6), weight: 700, font: look.font, color: look.text }); ctx.restore();
  });
  const a = Math.floor(u), from = t.columns[a] ?? '', to = t.columns[Math.min(last, a + 1)] ?? '', year = /^\d{4}$/, label = year.test(from) && year.test(to) ? String(Math.floor(lerp(Number(from), Number(to), u - a) + 1e-6)) : from;
  ctx.globalAlpha *= intro; write(ctx, label, f.x + f.w, f.y + f.h - fs * 1.7, { size: fs * 3.6, weight: 800, font: look.font, color: alpha(look.text, 0.9), align: 'right' }); ctx.restore();
}
/** What an agent needs to know about a table that does not read well. */
export function chartProblem(c: Chart): string | null {
  const t = readTable(c.data);
  if (!t.rows.length || !t.columns.length) return 'the table needs a first row with column names and then one row for each thing, such as "Year,Users\\n2023,120\\n2024,310"';
  if (!t.rows.some((r) => r.values.some((v) => v !== null))) return 'the table has no numbers in it';
  if (c.kind === 'scatter' && t.columns.length < 2) return 'a scatter chart needs two number columns, across and up';
  if (c.kind === 'race' && t.columns.length < 2) return 'a race needs one column for each moment, such as years';
  if ((c.kind === 'pie' || c.kind === 'donut') && t.rows.length > 8) return 'a pie has room for at most 8 parts; use bars';
  if (!['scatter', 'race', 'pie', 'donut'].includes(c.kind) && t.columns.length > 8) return 'a chart tells at most 8 series apart; put the small ones together as Other';
  return null;
}

import { toTimecode, type Rate } from './timecode.ts';

export const LEADERS = ['none', 'slate', 'full'] as const;
export type Leader = (typeof LEADERS)[number];
/** What stands before the film, in seconds: line-up bars with a tone, then the slate, then black with a beep two seconds before the first picture. */
export const LEADER: Record<Leader, { bars: number; gap: number; slate: number; black: number }> = { none: { bars: 0, gap: 0, slate: 0, black: 0 }, slate: { bars: 0, gap: 0, slate: 7, black: 3 }, full: { bars: 60, gap: 10, slate: 10, black: 10 } };
export const leaderSeconds = (l: Leader) => { const x = LEADER[l]; return x.bars + x.gap + x.slate + x.black; };
/** The beep: two seconds before the film, one picture long. */
export const popAt = (l: Leader) => (l === 'none' ? null : leaderSeconds(l) - 2);

/** The picture of the leader at a number of whole timecode seconds and frames after its start. */
export function drawLeader(ctx: CanvasRenderingContext2D, w: number, h: number, o: { leader: Leader; frame: number; fps: number; facts: [string, string][]; title: string; rate: Rate; start: number }) {
  const l = LEADER[o.leader], t = o.frame / o.fps, slate = l.bars + l.gap;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  if (t < l.bars) bars(ctx, w, h);
  else if (t >= slate && t < slate + l.slate) {
    const u = h / 1080, x = w * 0.08; ctx.fillStyle = '#fff'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    let size = 64 * u; do { ctx.font = `700 ${size}px Inter, "Helvetica Neue", Arial, "DejaVu Sans", sans-serif`; size *= 0.94; } while (ctx.measureText(o.title).width > w * 0.84 && size > 12 * u); ctx.fillText(o.title, x, h * 0.17);
    ctx.fillRect(x, h * 0.2, w * 0.84, Math.max(1, 3 * u));
    const step = Math.min(58 * u, (h * 0.66) / Math.max(1, o.facts.length)), letters = step * 0.6;
    o.facts.forEach(([name, value], i) => { const y = h * 0.28 + i * step; ctx.font = `400 ${letters}px Inter, "Helvetica Neue", Arial, "DejaVu Sans", sans-serif`; ctx.fillStyle = '#9a9a9a'; ctx.fillText(name, x, y); ctx.fillStyle = '#fff'; ctx.fillText(value, x + w * 0.24, y, w * 0.6); });
    ctx.fillStyle = '#fff'; ctx.font = `400 ${36 * u}px "DejaVu Sans Mono", Menlo, Consolas, monospace`; ctx.textAlign = 'right'; ctx.fillText(toTimecode(o.start + o.frame, o.rate), w * 0.92, h * 0.95);
  } else if (o.frame === Math.round(popAt(o.leader)! * o.fps)) { ctx.fillStyle = '#fff'; ctx.font = `700 ${h * 0.4}px Inter, "Helvetica Neue", Arial, "DejaVu Sans", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('2', w / 2, h / 2); }
  ctx.restore();
}
/** Line-up bars after SMPTE EG 1, at 75%. */
function bars(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const row = (colors: string[], y0: number, y1: number, widths?: number[]) => { const each = widths ?? colors.map(() => 1 / colors.length); let x = 0; colors.forEach((c, i) => { ctx.fillStyle = c; const a = Math.round(x * w), b = Math.round((x += each[i]) * w); ctx.fillRect(a, Math.round(y0 * h), b - a, Math.round(y1 * h) - Math.round(y0 * h)); }); };
  row(['#bfbfbf', '#bfbf00', '#00bfbf', '#00bf00', '#bf00bf', '#bf0000', '#0000bf'], 0, 2 / 3); row(['#0000bf', '#000', '#bf00bf', '#000', '#00bfbf', '#000', '#bfbfbf'], 2 / 3, 0.75);
  // Below: -I, white, +Q and black, then three greys around black, to set a screen by.
  const k = 1 / 7; row(['#00214c', '#fff', '#32006a', '#000', '#000', '#000', '#0a0a0a', '#000'], 0.75, 1, [k * 1.25, k * 1.25, k * 1.25, k * 1.25, k / 3, k / 3, k / 3, k]);
}

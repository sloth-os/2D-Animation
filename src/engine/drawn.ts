import { clamp, lerp } from './anim.ts';
import { MOODS, type Look } from './face/look.ts';
import type { Ctx, Expression } from './types.ts';

/**
 * A character of the cast that somebody has drawn: heads with different faces, a body, an arm and a leg, as in a jointed
 * paper figure. They lie on the bones of the built-in puppet, so every action, seat, hand and spoken line works as before.
 */
export const HEADS = ['calm', 'calm_talk', 'happy', 'happy_talk', 'sad', 'sad_talk', 'surprised', 'shut'] as const;
export type HeadName = (typeof HEADS)[number];
export interface DrawnPart {
  assetId: string; size: [number, number];
  /** Pixels of the drawing that lie on the bone: the neck, the shoulder or the hip. */ at: [number, number];
  /** Units of the puppet for a pixel, across and along. */ scale: [number, number];
}
export interface Drawn { heads: Partial<Record<HeadName, DrawnPart>> & { calm: DrawnPart }; body: DrawnPart; arm: DrawnPart; leg: DrawnPart; /** The same limbs a little darker, for the far side. */ farArm: DrawnPart; farLeg: DrawnPart; /** Half the width of the collar, when a narrow neck goes into it. */ neck?: number; /** The neck widens again below, towards shoulders that are not there. */ nape?: boolean; /** Fur hangs down behind the neck. */ mane?: boolean }
export const drawnParts = (d: Drawn): DrawnPart[] => [...Object.values(d.heads), d.body, d.arm, d.leg, d.farArm, d.farLeg];
/** Drawings and the pictures they are kept in. */
export interface Art { drawn: Drawn; image: (assetId: string) => CanvasImageSource | null }

/** Which face fits what is felt and said at a moment. */
export function headFor(d: Drawn, now: { expression: Expression; open: number; shut: boolean }): DrawnPart {
  const felt = now.expression === 'neutral' ? 0 : now.expression === 'love' ? 1 : (MOODS[now.expression] as Partial<Look>).smile ?? 0, mood = felt > 0.3 ? 'happy' : felt < -0.3 ? 'sad' : 'calm', speaks = now.open > 0.2;
  const want: HeadName[] = now.shut || (['sleepy', 'asleep', 'yawning'].includes(now.expression) && !speaks) ? ['shut'] : ['surprised', 'shocked', 'amazed', 'terrified'].includes(now.expression) ? ['surprised'] : speaks ? [`${mood}_talk`, 'calm_talk'] : [mood];
  return want.map((n) => d.heads[n]).find((h) => h) ?? d.heads.calm;
}
/** A part that does not bend, with its joint at the origin. */
export function drawPart(ctx: Ctx, art: Art, p: DrawnPart): boolean {
  const image = art.image(p.assetId); if (!image) return false;
  ctx.drawImage(image, -p.at[0] * p.scale[0], -p.at[1] * p.scale[1], p.size[0] * p.scale[0], p.size[1] * p.scale[1]); return true;
}
type P = [number, number];
/**
 * An arm or a leg, bent softly in its middle joint. It is laid down in thin strips along its bones, as a sleeve bends.
 * Angles are those of the puppet: 0 hangs straight down. `foot` is how the last piece turns against the shin; `from` draws only
 * what lies beyond that length, as for a hand that comes to the front.
 */
export function drawLimb(ctx: Ctx, art: Art, p: DrawnPart, root: P, joint: P, end: P, foot?: number, from?: number): boolean {
  const image = art.image(p.assetId); if (!image) return false; const [kx, ky] = p.scale, over = p.at[1] * ky, whole = p.size[1] * ky, a = Math.hypot(joint[0] - root[0], joint[1] - root[1]), b = Math.hypot(end[0] - joint[0], end[1] - joint[1]), length = a + b;
  const first = Math.atan2(joint[0] - root[0], joint[1] - root[1]); let second = Math.atan2(end[0] - joint[0], end[1] - joint[1]); while (second - first > Math.PI) second -= 2 * Math.PI; while (first - second > Math.PI) second += 2 * Math.PI;
  const soft = Math.min(a, b) * 0.42, ease = (k: number) => { const v = clamp(k, 0, 1); return v * v * (3 - 2 * v); }, wide = p.size[0] * kx, heel = length - 6;
  const turn = (s: number) => { const t = lerp(first, second, ease((s - (a - soft)) / (2 * soft))); return foot === undefined ? t : lerp(t, foot, ease((s - heel + 5) / 10)); };
  const n = Math.max(12, Math.round(whole / 2.5)), step = whole / n, at: P[] = []; let x = root[0] - Math.sin(first) * over, y = root[1] - Math.cos(first) * over;
  for (let i = 0; i <= n; i++) { at.push([x, y]); const t = turn(-over + (i + 0.5) * step); x += Math.sin(t) * step; y += Math.cos(t) * step; }
  // The soft bend cuts the corner. The rest is shared out along the limb, so that the hand is where it holds something.
  const q = clamp((over + length) / step, 0, n), i0 = Math.min(n - 1, Math.floor(q)), off: P = [end[0] - lerp(at[i0][0], at[i0 + 1][0], q - i0), end[1] - lerp(at[i0][1], at[i0 + 1][1], q - i0)];
  // Strips that lie in one line are laid down as one, so that no seam can show.
  const drift = (i: number) => clamp((-over + i * step) / length, 0, 1);
  for (let i = 0, j = 0; i < n; i = j) {
    const s = -over + (i + 0.5) * step, t = turn(s); j = i + 1; if (from !== undefined && s < length + from) continue; while (j < n && Math.abs(turn(-over + (j + 0.5) * step) - t) < 0.004) j++;
    const bend = Math.max(Math.abs(turn(s - step) - t), Math.abs(turn(-over + (j + 0.5) * step) - t)), pad = 0.7 + (bend * wide) / 2, top = Math.max(0, (i * step - pad) / ky), low = Math.min(p.size[1], (j * step + pad) / ky);
    const a0: P = [at[i][0] + off[0] * drift(i), at[i][1] + off[1] * drift(i)], a1: P = [at[j][0] + off[0] * drift(j), at[j][1] + off[1] * drift(j)], long = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) / ((j - i) * step);
    ctx.save(); ctx.translate((a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2); ctx.rotate(-Math.atan2(a1[0] - a0[0], a1[1] - a0[1])); ctx.scale(1, long);
    ctx.drawImage(image, 0, top, p.size[0], low - top, -p.at[0] * kx, top * ky - ((i + j) / 2) * step, wide, (low - top) * ky); ctx.restore();
  }
  return true;
}

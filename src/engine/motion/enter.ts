import { clamp, ease } from '../anim.ts';
import type { Layer, Loop, Motion, Move, Project, Scene } from '../types.ts';

/** How a layer stands apart from its keys: what its entrance, exit and idle movement add at a frame. */
export interface Pose { alpha: number; dx: number; dy: number; scale: number; turn: number; blur: number; wipe: number; draw: number }
const STILL: Pose = { alpha: 1, dx: 0, dy: 0, scale: 1, turn: 0, blur: 0, wipe: 1, draw: 1 };
export const MOVE_NAMES: Record<Move, string> = { none: 'At once', fade: 'Fade', up: 'Slide up', down: 'Slide down', left: 'Slide left', right: 'Slide right', pop: 'Pop', grow: 'Grow', spin: 'Spin', blur: 'Out of a blur', wipe: 'Wipe', draw: 'Drawn by a pen' };
export const LOOP_NAMES: Record<Loop, string> = { none: 'Stay still', float: 'Float', pulse: 'Pulse', sway: 'Sway', spin: 'Spin' };
export const newMotion = (fps: number, extra: Partial<Motion> = {}): Motion => ({ enter: 'none', enterFrames: Math.round(fps * 0.6), exit: 'none', exitFrames: Math.round(fps * 0.4), loop: 'none', ...extra });

/** `k` is 0 while away and 1 when there. Leaving goes on in the direction of arriving. */
function apply(p: Pose, move: Move, t: number, project: Pick<Project, 'width' | 'height'>, leaving: boolean) {
  const k = leaving ? 1 - ease('in', 1 - t) : ease('expo', t), away = (1 - k) * (leaving ? -1 : 1), far = Math.min(project.width, project.height) * 0.12;
  switch (move) {
    case 'none': return;
    case 'up': p.dy += far * away; break; case 'down': p.dy -= far * away; break; case 'left': p.dx += far * 1.4 * away; break; case 'right': p.dx -= far * 1.4 * away; break;
    case 'pop': p.scale *= 0.55 + 0.45 * (leaving ? k : ease('back', t)); break;
    case 'grow': p.scale *= Math.max(0.001, k); return;
    case 'spin': p.scale *= Math.max(0.001, k); p.turn -= 120 * away; break;
    case 'blur': p.blur = Math.max(p.blur, 1 - k); p.scale *= 1 + 0.06 * away; break;
    case 'wipe': p.wipe = Math.min(p.wipe, leaving ? k : ease('inOut', t)); return;
    case 'draw': p.draw = Math.min(p.draw, leaving ? k : ease('inOut', t)); return;
  }
  p.alpha *= clamp(t * (leaving ? 1.3 : 2), 0, 1);
}
export function pose(project: Pick<Project, 'width' | 'height' | 'fps'>, scene: Pick<Scene, 'duration'>, layer: Layer, frame: number): Pose {
  const m = layer.motion; if (!m) return STILL;
  const p = { ...STILL }, own = frame - layer.start, left = (layer.end ?? scene.duration) - frame;
  if (m.enter !== 'none' && own < m.enterFrames) apply(p, m.enter, clamp(own / Math.max(1, m.enterFrames), 0, 1), project, false);
  if (m.exit !== 'none' && left <= m.exitFrames) apply(p, m.exit, clamp((left - 1) / Math.max(1, m.exitFrames), 0, 1), project, true);
  if (m.loop !== 'none') {
    // Neighbours do not move in step.
    let seed = 0; for (const c of layer.id) seed = (seed * 31 + c.charCodeAt(0)) % 628; const t = own / project.fps, a = t * 1.7 + seed / 100, k = clamp(t / 0.8, 0, 1);
    if (m.loop === 'float') p.dy += Math.sin(a) * Math.min(project.width, project.height) * 0.012 * k; else if (m.loop === 'pulse') p.scale *= 1 + Math.sin(t * 3.4) * 0.03 * k; else if (m.loop === 'sway') p.turn += Math.sin(a) * 2.6 * k; else p.turn += t * 36;
  }
  return p;
}

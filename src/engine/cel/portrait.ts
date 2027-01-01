import { PLAIN, type Look } from '../face/look.ts';
import { place, type Fighter } from '../space/act.ts';
import { solve } from '../space/body.ts';
import { GUARD, KNEEL, RUN, STAND } from '../space/moves.ts';
import { draw, type Light, type Mark } from '../space/paint.ts';
import { add, eye, mul, on, unit, type V3 } from '../space/vec.ts';
import { celFigure, celStrands, type CelLook } from './body.ts';

const LIGHT: Light = { to: [-0.52, 0.66, 0.54], shade: '#2a2350', deep: 0.42, edge: 0 };
export const PORTRAIT_POSES = { stand: STAND, guard: GUARD, kneel: KNEEL, run: RUN[0] };
/** One person standing for a picture, with clothes and hair at rest: for galleries, model sheets and pickers. The middle of the picture is 0, 0. */
export function portrait(cel: CelLook, build: Fighter['build'], [w, h]: [number, number], o: { yaw?: number; pose?: keyof typeof PORTRAIT_POSES; look?: Look; near?: boolean; id?: string } = {}): Mark[] {
  const H = build.height, head = H / build.heads, ears = ({ fox: 0.4, deer: 0.6, round: 0.25 } as Record<string, number>)[cel.head.ears] ?? 0, mid = (o.near ? H - head * 0.5 : H * 0.5 + head * 0.12) + head * ears * 0.5, tall = (o.near ? head * 1.9 : H + head * 0.9) + head * ears, far = tall * 2.9, e = eye([0, mid + far * 0.03, far], [0, mid, 0], (h * far) / tall / h * 24, 0, h), q = o.pose ?? 'stand', body = solve(build, place(build, PORTRAIT_POSES[q], [0, 0], o.yaw ?? -25, [0, 0]));
  const hung = new Map<string, V3[]>(celStrands(body, cel).map((s) => { const l = [s.root]; for (let i = 0; i < s.links; i++) l.push(on(l[i], unit(add(mul(s.way, 0.35 + s.stiff * 2), [0, -0.8, 0])), s.long)); return [s.id, l]; }));
  const open = q === 'guard' ? 'fist' : 'open'; return draw(celFigure(body, cel, o.id ?? 'one', hung, { look: o.look ?? PLAIN, grips: [open, open], armed: [false, false], sec: 0.6 }, e, { size: Math.max(0.7, h * (o.near ? 0.009 : 0.0048)) }, LIGHT), e, LIGHT, { color: '#1d1822', size: 1 }, [w, h]);
}

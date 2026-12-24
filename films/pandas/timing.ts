/**
 * How many film frames (24 a second) each drawing of a blow stays up. A blow is told by this as much as by its drawings:
 * two frames each where it is fastest, longer where it lands, longest where it comes to rest. The drawings are numbered
 * from 1, a number that comes back is a drawing used again, a number that is missing a drawing that did not fit, and each list is exactly as long as its shot in the film.
 */
const row = (...frames: number[]) => frames.map((n, i): [number, number] => [i + 1, n]), from = (first: number, ...frames: number[]) => frames.map((n, i): [number, number] => [first + i, n]);
export const TIMING: Record<string, [number, number][]> = {
  meet: row(3, 2, 2, 2, 4, 2, 3, 3, 3, 2, 3, 4, 3, 3, 3, 4),
  hook: row(8, 4, 2, 3, 2, 6, 4, 7),
  palm: from(9, 3, 2, 2, 7, 3, 4, 5, 15),
  flurry: [[1, 2], [2, 2], [3, 2], [2, 2], [1, 2], [2, 2], [3, 2], [4, 2], [5, 3], [6, 3], [7, 2], [8, 2], [7, 2], [8, 2], [7, 2], [8, 4], [10, 2], [11, 2], [12, 6], [13, 3], [14, 4], [15, 5], [16, 9]],
  spin: row(5, 3, 2, 2, 2, 2, 2, 3, 2, 6, 3, 3, 3, 3, 3, 4),
  sweep: row(3, 2, 2, 3, 2, 3, 6, 2, 2, 2, 5, 3, 4, 4, 4, 6),
  cheek: [...row(2, 2, 2, 2, 6), [7, 4], [8, 6], ...from(9, 4, 4, 5, 10, 7, 6, 4, 8)],
  grab: row(5, 2, 2, 2, 2, 2, 2, 4, 3, 3, 3, 3, 2, 5, 6, 9),
  struck: row(2, 2, 4, 3, 2, 7, 3, 3, 3, 3, 4, 5),
  midair: [...row(4, 3, 3), ...from(5, 6, 3, 4, 7, 5, 3, 6, 5, 4, 4, 5, 10)],
  spear: row(5, 4, 3, 3, 6, 4, 3, 3, 3, 3, 6, 10),
  counter: [...row(4, 2, 2, 2, 5, 8), [8, 8], ...from(9, 4, 3, 3, 3, 4, 3, 2, 5)],
};
/** The second of its shot at which a drawing first comes up. */
export function when(shot: string, drawing: number) { let f = 0; for (const [k, n] of TIMING[shot]) { if (k === drawing) return f / 24; f += n; } throw new Error(`${shot} has no drawing ${drawing}.`); }
export const frames = (shot: string) => TIMING[shot].reduce((n, [, f]) => n + f, 0);

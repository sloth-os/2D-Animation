/** Pictures a second as film and television count them: 24000/1001 is what everybody calls 23.976. */
export interface Rate { num: number; den: number }
export const RATES = ['film', 'ntsc', 'pal'] as const;
/** `ntsc` slows the film by a thousandth: 24 becomes 23.976, 30 becomes 29.97. No picture is added or lost, and the sound slows with it.
 *  `pal` plays a film of 24 at 25, as European television always has: 4 per cent shorter, and a little higher in tone. */
export const rateOf = (fps: number, kind: (typeof RATES)[number]): Rate => (kind === 'ntsc' && fps % 6 === 0 ? { num: fps * 1000, den: 1001 } : { num: kind === 'pal' && fps === 24 ? 25 : fps, den: 1 });
export const perSecond = (r: Rate) => r.num / r.den;
/** The whole number that timecode counts to in a second. */
export const base = (r: Rate) => Math.round(r.num / r.den);
export const rateName = (r: Rate) => (r.den === 1 ? String(r.num) : (r.num / r.den).toFixed(r.num / r.den < 24 ? 3 : 2));
/** Drop-frame leaves out numbers, never pictures, so that 29.97 and 59.94 keep to the clock on the wall. */
export const drops = (r: Rate) => r.den === 1001 && base(r) % 30 === 0;

export function toTimecode(frame: number, r: Rate, drop = drops(r)): string {
  const b = base(r), n = (v: number) => String(v).padStart(2, '0');
  let f = Math.max(0, Math.round(frame));
  if (drop) {
    const out = b / 15, minute = b * 60 - out, ten = b * 600 - out * 9, tens = Math.floor(f / ten), rest = f % ten;
    f += out * 9 * tens + (rest >= b * 60 ? out * (1 + Math.floor((rest - b * 60) / minute)) : 0);
  }
  return `${n(Math.floor(f / b / 3600) % 24)}:${n(Math.floor(f / b / 60) % 60)}:${n(Math.floor(f / b) % 60)}${drop ? ';' : ':'}${n(f % b)}`;
}
/** The number of the picture that stands at one o'clock, where films start. */
export const oneHour = (r: Rate) => fromTimecode(drops(r) ? '01:00:00;00' : '01:00:00:00', r)!;
export function fromTimecode(text: string, r: Rate): number | null {
  const m = /^(\d\d):(\d\d):(\d\d)([:;.])(\d\d)$/.exec(text.trim()); if (!m) return null;
  const b = base(r), [h, min, s, f] = [m[1], m[2], m[3], m[5]].map(Number); if (min > 59 || s > 59 || f >= b) return null;
  const total = ((h * 60 + min) * 60 + s) * b + f, minutes = h * 60 + min;
  return m[4] === ';' ? total - (b / 15) * (minutes - Math.floor(minutes / 10)) : total;
}

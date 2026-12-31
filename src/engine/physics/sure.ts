/** Sine and its family from nothing but plus, times and square roots. Browsers differ in the last digit of their own, and in physics the last digit decides who wins the race. These give the same on every computer. */
const TAU = 6.283185307179586, INV = 0.6366197723675814, P1 = 1.5707963267341256, P2 = 6.077100506506192e-11;
const ks = (x: number): number => { const z = x * x; return x + x * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10))))); };
const kc = (x: number): number => { const z = x * x; return 1 - z / 2 + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11))))); };
export const sin = (x: number): number => { const q = Math.round(x * INV), y = x - q * P1 - q * P2; switch (((q % 4) + 4) % 4) { case 0: return ks(y); case 1: return kc(y); case 2: return -ks(y); default: return -kc(y); } };
export const cos = (x: number): number => { const q = Math.round(x * INV), y = x - q * P1 - q * P2; switch (((q % 4) + 4) % 4) { case 0: return kc(y); case 1: return -ks(y); case 2: return -kc(y); default: return ks(y); } };
/** Halves the angle twice, then sums. */
const atan01 = (x: number): number => { let y = x, k = 1; for (let i = 0; i < 3; i++) { y = y / (1 + Math.sqrt(1 + y * y)); k *= 2; } const z = y * y; let s = 0; for (let n = 21; n >= 1; n -= 2) s = 1 / n - z * s; return k * y * s; };
export const atan2 = (y: number, x: number): number => { if (x === 0 && y === 0) return 0; const ax = Math.abs(x), ay = Math.abs(y), a = ay <= ax ? atan01(ay / ax) : TAU / 4 - atan01(ax / ay), b = x < 0 ? TAU / 2 - a : a; return y < 0 ? -b : b; };
export const hyp = (x: number, y: number): number => Math.sqrt(x * x + y * y);
const LN2 = 0.6931471805599453;
export const exp = (x: number): number => { if (x < -700) return 0; if (x > 700) x = 700; const k = Math.round(x / LN2), y = (x - k * LN2) / 8; let s = 1; for (let n = 9; n >= 1; n--) s = 1 + (y * s) / n; s *= s; s *= s; s *= s; let p = 1, b = k < 0 ? 0.5 : 2, m = Math.abs(k); while (m) { if (m & 1) p *= b; b *= b; m >>= 1; } return s * p; };
export const log = (x: number): number => { if (!(x > 0)) return -745; let k = 0; while (x > 1.4142135623730951) { x *= 0.5; k++; } while (x < 0.7071067811865476) { x *= 2; k--; } const f = (x - 1) / (x + 1), z = f * f; let s = 0; for (let n = 21; n >= 1; n -= 2) s = 1 / n + z * s; return 2 * f * s + k * LN2; };
export const pow = (a: number, b: number): number => (a <= 0 ? 0 : exp(b * log(a)));
/** Chance that is the same each time. */
export const dice = (seed: number): (() => number) => { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** The same for small steps of sand and snow, a little less exact and much faster. */
export const ln = (x: number): number => { if (x > 0.72 && x < 1.4) { const f = (x - 1) / (x + 1), z = f * f; return 2 * f * (1 + z * (0.3333333333333333 + z * (0.2 + z * (0.14285714285714285 + z * (0.1111111111111111 + z * 0.09090909090909091))))); } return log(x); };
export const ex = (x: number): number => (x > -0.5 && x < 0.5 ? 1 + x * (1 + (x / 2) * (1 + (x / 3) * (1 + (x / 4) * (1 + (x / 5) * (1 + (x / 6) * (1 + (x / 7) * (1 + x / 8))))))) : exp(x));

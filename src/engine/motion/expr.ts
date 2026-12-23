/** A small, safe calculator for curves: numbers, x and other names, + - * / ^, brackets and the usual functions. Never runs code. */
export type Vars = Record<string, number>;
export type Expr = (v: Vars) => number;
const FUNCTIONS: Record<string, (a: number, b: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: Math.min, max: Math.max, mod: (a, b) => ((a % b) + b) % b, pow: Math.pow, relu: (a) => Math.max(0, a), sigmoid: (a) => 1 / (1 + Math.exp(-a)), step: (a) => (a >= 0 ? 1 : 0), sinc: (a) => (a ? Math.sin(a) / a : 1), gauss: (a) => Math.exp((-a * a) / 2),
};
const CONSTANTS: Vars = { pi: Math.PI, π: Math.PI, tau: Math.PI * 2, e: Math.E };
const known = new Map<string, Expr | Error>();

export function compile(source: string): Expr {
  let made = known.get(source);
  if (!made) { try { made = parse(source); } catch (e) { made = e as Error; } if (known.size > 500) known.clear(); known.set(source, made); }
  if (made instanceof Error) throw made;
  return made;
}
/** The names a formula uses besides its functions and constants. */
export function variables(source: string): string[] { const out = new Set<string>(); for (const m of source.toLowerCase().matchAll(/[a-zπ_][a-z0-9_]*/g)) for (const n of split(m[0])) if (!(n in FUNCTIONS) && !(n in CONSTANTS)) out.add(n); return [...out]; }
/** People write ax for a·x: a word that means nothing as a whole is read letter by letter. */
const split = (w: string): string[] => (w in FUNCTIONS || w in CONSTANTS || w.length === 1 || /[0-9_]/.test(w) ? [w] : [...w]);

function parse(source: string): Expr {
  const text = source.toLowerCase().replace(/−/g, '-').replace(/[·×]/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^').replace(/²/g, '^2').replace(/³/g, '^3').replace(/\bmath\./g, '');
  const tokens: string[] = [];
  for (let i = 0; i < text.length;) {
    const rest = text.slice(i), m = /^\s+/.exec(rest) ?? /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/.exec(rest) ?? /^[a-zπ_][a-z0-9_]*/.exec(rest) ?? /^[-+*/^(),|]/.exec(rest);
    if (!m) throw new Error(`"${text[i]}" does not belong in a formula.`);
    if (/^[a-zπ_]/.test(m[0])) tokens.push(...split(m[0])); else if (m[0].trim()) tokens.push(m[0]);
    i += m[0].length;
  }
  if (!tokens.length) throw new Error('The formula is empty.');
  if (tokens.length > 400) throw new Error('The formula is too long.');
  let i = 0, depth = 0, bars = 0;
  const need = (t: string) => { if (tokens[i] !== t) throw new Error(`"${source.trim()}" is missing a ${t === '|' ? 'closing |' : t}.`); i++; };
  const sum = (): Expr => { let a = product(); while (tokens[i] === '+' || tokens[i] === '-') { const plus = tokens[i++] === '+', x = a, y = product(); a = plus ? (v) => x(v) + y(v) : (v) => x(v) - y(v); } return a; };
  const starts = (t: string | undefined) => t !== undefined && (/^[\d.a-zπ_(]/.test(t) || (t === '|' && !bars));
  const product = (): Expr => { let a = unary(); for (;;) { const t = tokens[i]; if (t === '*' || t === '/') { i++; const x = a, y = unary(); a = t === '*' ? (v) => x(v) * y(v) : (v) => x(v) / y(v); } else if (starts(t)) { const x = a, y = power(); a = (v) => x(v) * y(v); } else return a; } };
  const unary = (): Expr => { if (tokens[i] === '-') { i++; const a = unary(); return (v) => -a(v); } if (tokens[i] === '+') { i++; return unary(); } return power(); };
  const power = (): Expr => { const a = atom(); if (tokens[i] !== '^') return a; i++; const b = unary(); return (v) => a(v) ** b(v); };
  const atom = (): Expr => {
    if (++depth > 60) throw new Error('The formula has too many brackets.');
    try {
      const t = tokens[i++];
      if (t === undefined) throw new Error(`"${source.trim()}" ends too early.`);
      if (/^[\d.]/.test(t)) { const n = Number(t); return () => n; }
      if (t === '(') { const kept = bars; bars = 0; const a = sum(); bars = kept; need(')'); return a; }
      if (t === '|') { bars++; const a = sum(); bars--; need('|'); return (v) => Math.abs(a(v)); }
      if (Object.hasOwn(FUNCTIONS, t)) {
        const f = FUNCTIONS[t]; let up: Expr | null = null; if (tokens[i] === '^') { i++; up = atom(); }
        let a: Expr, b: Expr = () => 0; if (tokens[i] === '(') { i++; const kept = bars; bars = 0; a = sum(); if (tokens[i] === ',') { i++; b = sum(); } bars = kept; need(')'); } else a = power();
        return up ? (v) => f(a(v), b(v)) ** up!(v) : (v) => f(a(v), b(v));
      }
      if (Object.hasOwn(CONSTANTS, t)) { const n = CONSTANTS[t]; return () => n; }
      if (/^[a-z_]/.test(t)) return (v) => v[t] ?? NaN;
      throw new Error(`"${t}" is in the wrong place in "${source.trim()}".`);
    } finally { depth--; }
  };
  const out = sum(); if (i < tokens.length) throw new Error(`"${tokens[i]}" is in the wrong place in "${source.trim()}".`);
  return out;
}

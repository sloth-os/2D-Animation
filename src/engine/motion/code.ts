import { clamp, ease, lerp } from '../anim.ts';
import type { Content, Language } from '../types.ts';
import { at, common, go, memo, round, setFont, version, write, type Draw } from './cues.ts';
import { mix } from './theme.ts';

export type Code = Extract<Content, { type: 'code' }>;
type Kind = 'plain' | 'word' | 'name' | 'text' | 'number' | 'note' | 'call' | 'mark' | 'type';
export interface Token { kind: Kind; text: string; line: number; col: number }

const WORDS: Record<string, string> = {
  js: 'as async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while yield true false null undefined enum implements interface type declare namespace readonly private public protected abstract satisfies keyof',
  python: 'and as assert async await break class continue def del elif else except finally for from global if import in is lambda None nonlocal not or pass raise return True False try while with yield match case self',
  go: 'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false',
  rust: 'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while',
  java: 'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static super switch synchronized this throw throws try var void volatile while true false null record',
  c: 'auto bool break case catch char class const constexpr continue default delete do double else enum extern float for goto if inline int long namespace new nullptr operator private protected public register return short signed sizeof static struct switch template this throw true false try typedef typename union unsigned using virtual void volatile while include define',
  sql: 'select from where and or not in is null as on join left right inner outer full group by order having limit offset insert into values update set delete create table index primary key foreign references unique default alter add drop view with distinct count sum avg min max case when then else end asc desc union all between like exists returning begin commit rollback explain analyze',
  bash: 'if then else elif fi for in do done while until case esac function return export local echo cd sudo exit source set unset',
};
const FAMILY: Record<Language, string> = { typescript: 'js', javascript: 'js', python: 'python', go: 'go', rust: 'rust', java: 'java', c: 'c', sql: 'sql', bash: 'bash', terminal: 'bash', json: 'json', html: 'html', css: 'css', text: '' };

/** Split code into coloured pieces. Small on purpose: good enough to read, never wrong about the text itself. */
export function readCode(code: string, language: Language): Token[] {
  return memo(`tok:${language}:${code}`, () => {
    const fam = FAMILY[language], words = new Set((WORDS[fam] ?? '').split(' ')), out: Token[] = []; let line = 0, col = 0;
    const push = (kind: Kind, text: string) => { text.split('\n').forEach((part, i) => { if (i) { line++; col = 0; } if (part) { out.push({ kind, text: part, line, col }); col += [...part].length; } }); };
    const note = fam === 'python' || fam === 'bash' ? '#[^\\n]*' : fam === 'sql' ? '--[^\\n]*' : fam === 'html' ? '<!--[\\s\\S]*?-->' : fam === 'css' ? '\\/\\*[\\s\\S]*?\\*\\/' : fam && fam !== 'json' ? '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/' : '(?!)';
    const strings = fam === 'python' ? '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|[fbr]?"(?:\\\\.|[^"\\\\\\n])*"|[fbr]?\'(?:\\\\.|[^\'\\\\\\n])*\'' : fam === 'rust' ? '"(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])\'' : fam ? '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`' : '(?!)';
    const re = new RegExp(`(${note})|(${strings})|((?<![\\w$])\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?[a-z%]*)|([\\p{L}_$@][\\p{L}\\p{N}_$-]*)|(\\s+)|(.)`, 'giu');
    let tag = false;
    for (const m of code.replaceAll('\t', '  ').replaceAll('\r', '').matchAll(re)) {
      if (m[1] !== undefined) push('note', m[1]);
      else if (m[2] !== undefined) push(fam === 'json' && /^\s*:/.test(code.slice(m.index + m[2].length)) ? 'name' : 'text', m[2]);
      else if (m[3] !== undefined) push(fam ? 'number' : 'plain', m[3]);
      else if (m[4] !== undefined) {
        let w = m[4]; const dash = fam !== 'css' && fam !== 'html' && fam !== 'bash' && w.includes('-') ? w.indexOf('-') : -1; const rest = dash > 0 ? w.slice(dash) : ''; if (dash > 0) w = w.slice(0, dash);
        const next = code.slice(m.index + w.length), before = code.slice(0, m.index);
        push(!fam ? 'plain' : fam === 'html' ? (tag && /[</]\s*$/.test(before) ? 'word' : tag ? 'name' : 'plain') : fam === 'css' ? (/^\s*:/.test(next) && /[{;]\s*$/.test(before) ? 'name' : /^\s*\(/.test(next) ? 'call' : w[0] === '@' ? 'word' : 'plain') : words.has(fam === 'sql' ? w.toLowerCase() : w) ? 'word' : /^\s*!?\(/.test(next) ? 'call' : /^[A-Z][a-z]/.test(w) ? 'type' : /\.$/.test(before) || (w[0] === '$' && fam === 'bash') ? 'name' : 'plain', w);
        if (rest) for (const part of rest.match(/-|[^-]+/g) ?? []) push(part === '-' ? 'mark' : 'plain', part);
      } else if (m[5] !== undefined) { m[5].split('\n').forEach((s, i) => { if (i) { line++; col = 0; } col += s.length; }); }
      else { if (fam === 'html') { if (m[6] === '<') tag = true; if (m[6] === '>') tag = false; } push('mark', m[6]); }
    }
    return out;
  });
}
const COLORS: Record<'dark' | 'light', Record<Kind, string>> = {
  dark: { plain: '#e3e8f4', word: '#c4a3ff', name: '#8fc7ff', text: '#9fdc8c', number: '#ffb37a', note: '#8792ad', call: '#76c4ff', mark: '#a9b4cc', type: '#ffd479' },
  light: { plain: '#24292f', word: '#8a3ffc', name: '#0a5fb4', text: '#116a37', number: '#a8420a', note: '#66707e', call: '#0b5cad', mark: '#4b5563', type: '#8a5a00' },
};
export function lineNumbers(target: string): Set<number> {
  const out = new Set<number>();
  for (const m of target.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)) for (let i = Number(m[1]), end = Math.min(Number(m[2] ?? m[1]), i + 500); i <= end; i++) out.add(i - 1);
  return out;
}
/** When each line of typed code or terminal output starts and how long it takes. */
function schedule(code: string, terminal: boolean): { at: number; seconds: number; typed: boolean }[] {
  return memo(`sch:${terminal}:${code}`, () => { let t = 0.4; return code.split('\n').map((l) => { const typed = !terminal || /^\s*[$>#%]\s/.test(l), n = l.trim().length, seconds = typed ? n / (terminal ? 24 : 42) : 0, s = { at: t, seconds, typed }; t += seconds + (typed ? (terminal ? 0.45 : 0.07) : 0.09); return s; }); });
}
export const typingEnd = (c: Code) => (c.typing ? (() => { const s = schedule(c.code, c.language === 'terminal').at(-1); return s ? s.at + s.seconds : 0; })() : 0);

export function drawCode(c: Code, d: Draw) {
  const { ctx, look } = d, w = c.width, h = c.height, dark = c.dark, terminal = c.language === 'terminal', tone = COLORS[dark ? 'dark' : 'light'], panel = dark ? '#131826' : '#ffffff', bar = dark ? '#1d2436' : '#eef1f6', size = c.size, lh = size * 1.55, head = c.title || terminal ? size * 2.1 : 0, pad = size * 0.95;
  const v = version(c.code, 'code', c.cues, d, 0.95);
  ctx.save(); ctx.translate(-w / 2, -h / 2);
  round(ctx, 0, 0, w, h, size * 0.55); ctx.fillStyle = panel; ctx.fill(); ctx.strokeStyle = dark ? '#2c3550' : '#d5dbe5'; ctx.lineWidth = Math.max(1, size * 0.05); ctx.stroke(); ctx.clip();
  if (head) { ctx.fillStyle = bar; ctx.fillRect(0, 0, w, head); ['#ff6159', '#ffbd2e', '#28c941'].forEach((color, i) => { ctx.beginPath(); ctx.arc(pad + i * size * 0.85, head / 2, size * 0.25, 0, 7); ctx.fillStyle = color; ctx.fill(); }); write(ctx, c.title || 'Terminal', w / 2, head / 2, { size: size * 0.78, weight: 500, color: dark ? '#aab4cb' : '#5b6475', align: 'center', max: w - size * 8 }); }
  setFont(ctx, size, 500, 'mono');
  const cw = ctx.measureText('M'.repeat(20)).width / 20, count = (s: string) => s.split('\n').length, lines = lerp(count(v.from), count(v.to), ease('inOut', v.k)), gutter = c.lines && !terminal ? cw * (String(Math.max(count(v.from), count(v.to))).length + 1.6) : 0, x0 = pad + gutter, view = h - head - pad * 1.4;
  // Which lines are picked, and how far the change to them has come.
  const marks = c.cues.filter((q) => q.do === 'highlight' && at(q, d.fps) <= d.t), now = marks.at(-1), before = marks.at(-2), mk = now ? go(d.t, at(now, d.fps), 0.45) : 1, A = lineNumbers(before?.target ?? ''), B = lineNumbers(now?.target ?? '');
  // New code clears lines picked before it.
  const stale = now && v.since > at(now, d.fps) ? go(d.t, v.since, 0.4) : 0, lit = (s: Set<number>, i: number) => (!s.size ? 1 : s.has(i) ? 1 : 0.3), bright = (i: number) => lerp(lerp(lit(A, i), lit(B, i), mk), 1, stale);
  const plan = c.typing && !v.index ? schedule(c.code, terminal) : null;
  const full = lines * lh, top = head + pad * 0.7 + (full < view && !plan ? Math.min((view - full) / 2, size * 0) : 0), want = (s: Set<number>) => (s.size ? clamp((([...s].reduce((a, b) => a + b, 0) / s.size) + 0.5) * lh - view / 2, 0, Math.max(0, full - view)) : 0);
  const typedTo = plan ? plan.findLastIndex((s) => s.at <= d.t) : -1, follow = plan ? Math.max(0, (typedTo + go(d.t, plan[Math.max(0, typedTo)]?.at ?? 0, 0.25)) * lh - view + lh * 0.4) : 0, scroll = full <= view ? 0 : plan ? Math.min(follow, full - view) : lerp(lerp(want(A), want(B), ease('inOut', mk)), 0, stale);
  ctx.beginPath(); ctx.rect(0, head, w, h - head); ctx.clip(); ctx.translate(0, top - scroll);
  const band = (s: Set<number>, a: number) => { if (a <= 0.01) return; for (const i of s) { ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = mix(panel, look.accent, dark ? 0.2 : 0.13); ctx.fillRect(0, i * lh, w, lh); ctx.fillStyle = look.accent; ctx.fillRect(0, i * lh, size * 0.2, lh); ctx.restore(); } };
  band(A, (1 - mk) * (1 - stale)); band(B, mk * (1 - stale));
  setFont(ctx, size, 500, 'mono'); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  if (gutter) for (let i = 0; i < Math.ceil(lines); i++) { if (plan && i > typedTo) break; ctx.save(); ctx.globalAlpha *= clamp(lines - i, 0, 1) * 0.75 * bright(i); ctx.textAlign = 'right'; ctx.fillStyle = tone.note; ctx.fillText(String(i + 1), x0 - cw * 1.5, (i + 0.5) * lh); ctx.restore(); }
  const put = (t: Token, line: number, col: number, a: number, text = t.text) => { if (a <= 0.01) return; const y = (line + 0.5) * lh; if (y - scroll < -lh || y - scroll > view + lh * 2) return; ctx.globalAlpha = base * a; ctx.fillStyle = terminal && t.kind !== 'text' ? tone.plain : tone[t.kind]; ctx.fillText(text, x0 + col * cw, y); }, base = ctx.globalAlpha;
  if (v.k < 1) {
    const from = readCode(v.from, c.language), to = readCode(v.to, c.language), pairs = memo(`dif:${c.language}:${v.from}\u0000${v.to}`, () => common(from.map((t) => t.kind + t.text), to.map((t) => t.kind + t.text))), stay = new Set(pairs.map((p) => p[0])), come = new Set(pairs.map((p) => p[1])), move = ease('inOut', clamp((v.k - 0.12) / 0.6, 0, 1));
    from.forEach((t, i) => { if (!stay.has(i)) put(t, t.line, t.col, 1 - clamp(v.k / 0.28, 0, 1)); }); to.forEach((t, i) => { if (!come.has(i)) put(t, t.line, t.col, clamp((v.k - 0.55) / 0.45, 0, 1)); });
    for (const [i, j] of pairs) put(to[j], lerp(from[i].line, to[j].line, move), lerp(from[i].col, to[j].col, move), 1);
  } else {
    const tokens = readCode(v.to, c.language);
    if (!plan) for (const t of tokens) put(t, t.line, t.col, bright(t.line));
    else {
      let cx = 0, cy = 0;
      for (const t of tokens) { const s = plan[t.line]; if (!s || d.t < s.at) continue; const indent = (c.code.split('\n')[t.line].match(/^\s*/)?.[0].length ?? 0), n = s.typed ? Math.floor(((d.t - s.at) / Math.max(0.01, s.seconds)) * Math.max(1, s.seconds * (terminal ? 24 : 42))) + indent : Infinity, part = [...t.text].slice(0, Math.max(0, n - t.col)).join(''); if (part) { put(t, t.line, t.col, bright(t.line), part); cy = t.line; cx = t.col + [...part].length; } }
      const s = plan[Math.max(0, typedTo)], busy = s && d.t < s.at + s.seconds + 0.1;
      if (busy || Math.floor(d.t * 1.8) % 2 === 0) { ctx.globalAlpha = base * 0.9; ctx.fillStyle = look.accent; ctx.fillRect(x0 + (cx + 0.1) * cw, (cy + 0.5) * lh - size * 0.62, cw * 0.62, size * 1.2); }
    }
  }
  ctx.restore();
}

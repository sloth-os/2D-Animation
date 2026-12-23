import { clamp, lerp } from '../anim.ts';
import type { Content, Ctx, Cue } from '../types.ts';
import { at, figure, go, memo, round, setFont, write, type Draw } from './cues.ts';
import { drawIcon, iconName } from './icon.ts';
import { alpha, inkOn, mix } from './theme.ts';

export type ScreenBlock = Extract<Content, { type: 'screen' }>;
export interface Item { label: string; value: string; icon: string; note: string }
export interface Part { kind: string; items: Item[]; raw: string }
export interface Page { name: string; parts: Part[]; brand: string; nav: Item[]; side: Item[] }

/** The parts a page can be made of, one a line, as "part: words". Several things on one line are set apart with |. */
export const PARTS: Record<string, string> = {
  page: 'page: Home   starts a page; the first is shown first', brand: 'brand: Acme   the app’s name at the top', nav: 'nav: Home | Pricing | Docs   links at the top, or tabs at the bottom of a phone', side: 'side: Inbox (inbox) | Reports (chart)   a menu at the left, with icons',
  title: 'title: Good morning, Ada', heading: 'heading: This week', text: 'text: A few words', button: 'button: Save | Cancel   the first is the main one', input: 'input: Email = you@example.com', search: 'search: Search orders', toggle: 'toggle: Email alerts = on', check: 'check: Remember me = off', slider: 'slider: Volume = 60%',
  progress: 'progress: Uploading = 40%', stats: 'stats: Revenue = $48,200 (+12%) | Orders = 1,204', chart: 'chart: Sales = 3,5,4,8,9   bars', line: 'line: Visitors = 3,5,4,8,9   a line', list: 'list: Ada Lovelace (user) = Admin | Alan Turing (user) = Editor', table: 'table: Name | Role | Status', row: 'row: Ada | Admin | Active',
  cards: 'cards: Fast (zap) = Loads in a blink | Safe (shield) = Private by design', image: 'image: Mountain lake   a placeholder picture', picture: 'picture: <asset id>   a real screenshot or picture', them: 'them: a message to you', me: 'me: a message from you', tabs: 'tabs: Day | Week | Month', badge: 'badge: New', divider: 'divider:', space: 'space:',
};
const ALSO: Record<string, string> = { h1: 'title', h2: 'heading', heading: 'heading', subtitle: 'text', p: 'text', buttons: 'button', field: 'input', switch: 'toggle', checkbox: 'check', stat: 'stats', card: 'cards', menu: 'side', sidebar: 'side', bars: 'chart', photo: 'image', screenshot: 'picture', app: 'brand', items: 'list', rows: 'row', bot: 'them', user: 'me' };

const item = (raw: string): Item => {
  const eq = raw.indexOf('='), left = (eq < 0 ? raw : raw.slice(0, eq)).trim(), m = /^(.*?)\s*\(([^()]+)\)$/.exec(left), icon = m ? iconName(m[2]) : null;
  let value = eq < 0 ? '' : raw.slice(eq + 1).trim(), note = ''; const n = /^(.+?)\s*\(([^()]+)\)$/.exec(value); if (n) { value = n[1]; note = n[2]; }
  return { label: icon ? m![1] : left, value, icon: icon ?? '', note };
};
export function readScreen(source: string): { pages: Page[]; unknown: string[] } {
  return memo(`scr:${source}`, () => {
    const pages: Page[] = [], unknown: string[] = []; const page = (name: string) => { const p: Page = { name, parts: [], brand: pages[0]?.brand ?? '', nav: pages[0]?.nav ?? [], side: pages[0]?.side ?? [] }; pages.push(p); return p; };
    for (const raw of source.split('\n').slice(0, 400)) {
      const line = raw.trim(); if (!line || line[0] === '#') continue;
      const m = /^([a-z]\w*)\s*:\s*(.*)$/i.exec(line), word = m?.[1].toLowerCase() ?? '', kind = Object.hasOwn(PARTS, word) ? word : ALSO[word], rest = m?.[2] ?? line;
      if (kind === 'page') { page(rest || `Page ${pages.length + 1}`); continue; }
      const now = pages.at(-1) ?? page('Home'), items = rest ? rest.split('|').map(item) : [];
      if (!kind) { if (m) unknown.push(m[1]); now.parts.push({ kind: 'text', raw: line, items: [item(line)] }); continue; }
      if (kind === 'brand') now.brand = rest; else if (kind === 'nav') now.nav = items; else if (kind === 'side') now.side = items; else now.parts.push({ kind, raw: rest, items });
    }
    return { pages: pages.length ? pages : [{ name: 'Home', parts: [], brand: '', nav: [], side: [] }], unknown };
  });
}

interface Rect { x: number; y: number; w: number; h: number }
interface Spot extends Rect { label: string; kind: string; i: number; fixed?: boolean }
interface View { u: number; bar: number; tabs: number; side: number; left: number; width: number; phone: boolean }
const HEIGHT: Record<string, number> = { title: 2.5, heading: 1.9, button: 2.7, input: 4.1, search: 2.8, toggle: 2.4, check: 2, slider: 3.1, progress: 2.9, chart: 11.5, line: 11.5, table: 2, row: 2.7, tabs: 2.6, badge: 1.7, divider: 0.7, space: 1.4 };

/** Place every part of a page. All sizes come from `u`, the letter size, so a page looks the same at any size. */
function place(ctx: Ctx, page: Page, v: View, W: number, H: number, font: string): { spots: Spot[]; height: number } {
  return memo(`plc:${W}:${H}:${v.u}:${font}:${page.name}:${JSON.stringify(page.parts)}${page.nav.length}${page.side.length}`, () => {
    const { u } = v, spots: Spot[] = [], x = v.left, w = v.width; let y = v.bar + u * (v.phone ? 1.2 : 1.8);
    const whole = page.parts.length === 1 && page.parts[0].kind === 'picture';
    if (whole) return { spots: [{ label: page.parts[0].raw.toLowerCase(), kind: 'picture', i: 0, x: 0, y: 0, w: W, h: H }], height: H };
    page.parts.forEach((p, i) => {
      const add = (label: string, r: Rect) => spots.push({ label: label.toLowerCase(), kind: p.kind, i, ...r }), n = Math.max(1, p.items.length); let h = (HEIGHT[p.kind] ?? 2) * u;
      if (p.kind === 'text') { setFont(ctx, u, 400, font); h = wrap(ctx, p.raw, w).length * u * 1.5; add(p.raw, { x, y, w, h }); }
      else if (p.kind === 'button') { let bx = x; for (const b of p.items) { setFont(ctx, u * 0.95, 650, font); const bw = v.phone && n === 1 ? w : ctx.measureText(b.label).width + u * (b.icon ? 3.6 : 2.4); add(b.label, { x: bx, y, w: bw, h: h - u * 0.1 }); bx += bw + u * 0.7; } }
      else if (p.kind === 'tabs') { let bx = x; for (const b of p.items) { setFont(ctx, u * 0.95, 600, font); const bw = ctx.measureText(b.label).width + u * 1.6; add(b.label, { x: bx, y, w: bw, h }); bx += bw; } }
      else if (p.kind === 'stats' || p.kind === 'cards') { const per = v.phone ? Math.min(2, p.kind === 'cards' ? 1 : n) : Math.min(n, 4), gap = u * 0.9, cw = (w - gap * (per - 1)) / per, ch = p.kind === 'stats' ? u * 5.4 : u * (v.phone ? 5.2 : 7.4); p.items.forEach((b, k) => add(b.label, { x: x + (k % per) * (cw + gap), y: y + Math.floor(k / per) * (ch + gap), w: cw, h: ch })); h = Math.ceil(n / per) * (ch + gap) - gap; }
      else if (p.kind === 'list') { p.items.forEach((b, k) => add(b.label, { x, y: y + k * u * 2.9, w, h: u * 2.9 })); h = n * u * 2.9; }
      else if (p.kind === 'image' || p.kind === 'picture') { h = Math.min(w * 0.5, H * 0.45); add(p.raw, { x, y, w, h }); }
      else if (p.kind === 'them' || p.kind === 'me') { setFont(ctx, u, 400, font); const rows = wrap(ctx, p.raw, w * 0.72 - u * 2), bw = Math.min(w * 0.72, Math.max(...rows.map((r) => ctx.measureText(r).width)) + u * 1.9); h = rows.length * u * 1.45 + u * 1.1; add(p.raw, { x: p.kind === 'me' ? x + w - bw : x, y, w: bw, h }); }
      else add(p.items[0]?.label ?? p.raw, { x, y, w: p.kind === 'input' || p.kind === 'search' ? Math.min(w, u * (v.phone ? 60 : 30)) : p.kind === 'toggle' || p.kind === 'slider' || p.kind === 'progress' ? Math.min(w, u * (v.phone ? 60 : 34)) : w, h });
      const next = page.parts[i + 1]?.kind; y += h + u * (p.kind === 'title' ? 0.7 : p.kind === 'heading' ? 0.4 : (p.kind === 'table' || p.kind === 'row') && next === 'row' ? 0 : p.kind === 'toggle' || p.kind === 'check' ? 0.45 : 1.05);
    });
    if (page.side.length && v.side) page.side.forEach((s, k) => spots.push({ label: s.label.toLowerCase(), kind: 'side', i: k, fixed: true, x: u * 0.7, y: v.bar + u * 1.1 + k * u * 2.6, w: v.side - u * 1.4, h: u * 2.3 }));
    if (page.nav.length) { if (v.phone) page.nav.forEach((s, k) => spots.push({ label: s.label.toLowerCase(), kind: 'nav', i: k, fixed: true, x: (k * W) / page.nav.length, y: H - v.tabs, w: W / page.nav.length, h: v.tabs })); else { setFont(ctx, u * 0.95, 550, font); let nx = W - u * 1.6; [...page.nav].reverse().forEach((s, k) => { const nw = ctx.measureText(s.label).width + u * 1.5; nx -= nw; spots.push({ label: s.label.toLowerCase(), kind: 'nav', i: page.nav.length - 1 - k, fixed: true, x: nx, y: u * 0.4, w: nw, h: v.bar - u * 0.8 }); }); } }
    return { spots, height: y + u + v.tabs };
  });
}
function wrap(ctx: Ctx, text: string, width: number): string[] { const out: string[] = []; let row = ''; for (const w of text.split(/\s+/)) { const next = row ? `${row} ${w}` : w; if (row && ctx.measureText(next).width > width) { out.push(row); row = w; } else row = next; } out.push(row); return out; }

interface Step { t: number; page: number }
const truth = (v: string) => /^(on|yes|true|1|checked)$/i.test(v.trim());
/** What has happened by each moment: the page shown, the values, where the pointer goes. Worked out once for each set of cues. */
function story(c: ScreenBlock, fps: number, find: (page: number, target: string) => Spot | Rect | null) {
  const { pages } = readScreen(c.source), steps: Step[] = [{ t: -1, page: 0 }], values = new Map<string, { t: number; value: string; typed: boolean }[]>(), stops: { t: number; page: number; target: string; press: boolean; kind: string }[] = [];
  const put = (label: string, t: number, value: string, typed = false) => { const k = label.trim().toLowerCase(); (values.get(k) ?? values.set(k, []).get(k)!).push({ t, value, typed }); };
  const page = (name: string) => pages.findIndex((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  for (const q of c.cues) {
    const t = at(q, fps), now = steps.at(-1)!.page, to = (name: string, when: number) => { const i = page(name); if (i >= 0 && i !== steps.at(-1)!.page) steps.push({ t: when, page: i }); };
    if (q.do === 'page') to(q.target || q.text, t);
    else if (q.do === 'set') put(q.target, t, q.text);
    else if (q.do === 'tap' || q.do === 'type' || q.do === 'hover') {
      stops.push({ t, page: now, target: q.target, press: q.do !== 'hover', kind: q.do });
      if (q.do === 'type') put(q.target, t + 0.2, q.text, true);
      if (q.do === 'tap') { const s = find(now, q.target) as Spot | null, part = s && 'i' in s ? pages[now].parts[s.i] : null; if (part && (s!.kind === 'toggle' || s!.kind === 'check')) { const k = q.target.trim().toLowerCase(), was = values.get(k)?.at(-1)?.value ?? part.items[0]?.value ?? ''; put(k, t + 0.05, truth(was) ? 'off' : 'on'); } if (s && 'kind' in s && s.kind === 'tabs') put(`tabs:${now}:${s.i}`, t + 0.05, q.target); if (q.text) to(q.text, t + 0.2); else if (page(q.target) >= 0) to(q.target, t + 0.2); }
    }
  }
  return { pages, steps, values, stops };
}
/** A target as a place on the page: a label, or "50%, 40%" of the picture. */
function finder(ctx: Ctx, c: ScreenBlock, v: (p: Page) => View, W: number, H: number, font: string) {
  const { pages } = readScreen(c.source);
  return (page: number, target: string): Spot | (Rect & { fixed: true }) | null => {
    const m = /^\s*([\d.]+)%\s*,\s*([\d.]+)%\s*$/.exec(target); if (m) return { x: (Number(m[1]) / 100) * W, y: (Number(m[2]) / 100) * H, w: 0, h: 0, fixed: true };
    const k = target.trim().toLowerCase(), p = pages[page]; if (!k || !p) return null; const { spots } = place(ctx, p, v(p), W, H, font);
    return spots.find((s) => s.label === k) ?? spots.find((s) => s.label.startsWith(k)) ?? spots.find((s) => s.label.includes(k)) ?? null;
  };
}
/** Labels the page has, for messages to people and agents. */
export function screenTargets(c: ScreenBlock): string[] { const out = new Set<string>(); for (const p of readScreen(c.source).pages) { for (const s of [...p.nav, ...p.side]) out.add(s.label); for (const x of p.parts) for (const i of x.items) if (i.label && !['picture', 'row', 'table'].includes(x.kind)) out.add(x.kind === 'text' || x.kind === 'me' || x.kind === 'them' ? x.raw : i.label); } return [...out]; }

const FRAME: Record<string, { l: number; t: number; r: number; b: number; round: number }> = { browser: { l: 0, t: 3.1, r: 0, b: 0, round: 0.7 }, window: { l: 0, t: 2.4, r: 0, b: 0, round: 0.7 }, laptop: { l: 1, t: 1, r: 1, b: 2.4, round: 0.9 }, tablet: { l: 1.1, t: 1.1, r: 1.1, b: 1.1, round: 1.8 }, phone: { l: 0.55, t: 0.55, r: 0.55, b: 0.55, round: 3 }, none: { l: 0, t: 0, r: 0, b: 0, round: 0.7 } };

export function drawScreen(c: ScreenBlock, d: Draw) {
  const { ctx, look } = d, phone = c.device === 'phone' || (c.device === 'none' && c.height > c.width * 1.3), u = clamp(phone ? c.width / 23 : c.device === 'tablet' ? Math.min(c.width / 48, c.height / 30) : Math.min(c.width / 62, c.height / 33), 5, 60), fr = FRAME[c.device], font = look.font === 'mono' || look.font === 'serif' ? 'sans' : look.font;
  const W = c.width - (fr.l + fr.r) * u, H = c.height - (fr.t + fr.b) * u, dark = c.dark;
  const tone = dark ? { bg: '#12161f', panel: '#1a2030', line: '#2d3548', ink: '#eef2fb', soft: '#9aa5bd' } : { bg: '#ffffff', panel: '#f5f7fa', line: '#dfe4ec', ink: '#18202e', soft: '#667085' };
  const main = look.accent, view = (p: Page): View => { const bar = p.brand || (p.nav.length && !phone) ? u * (phone ? 5.1 : 3.4) : phone ? u * 2.6 : 0, side = p.side.length && !phone ? u * 13 : 0, room = W - side, width = Math.min(room - u * (phone ? 2.4 : 4), phone ? Infinity : u * 58); return { u, bar, tabs: phone && p.nav.length ? u * 4 : 0, side, left: side + (side || phone ? u * (phone ? 1.2 : 2) : (room - width) / 2), width, phone }; };
  const find = finder(ctx, c, view, W, H, font), { pages, steps, values, stops } = story(c, d.fps, find), fps = d.fps;
  const pageAt = (t: number) => steps.findLast((s) => s.t <= t)!.page;
  const place_ = (i: number) => place(ctx, pages[i], view(pages[i]), W, H, font);
  /** How far a page is scrolled at a time: on its own when something out of view is used. */
  const wants = c.cues.filter((q) => ['scroll', 'tap', 'type', 'hover', 'set'].includes(q.do)), scrollAt = (page: number, t: number) => {
    const { height } = place_(page), most = Math.max(0, height - H); if (!most) return 0; let y = 0; const v = view(pages[page]);
    for (const q of wants) { const lead = q.do === 'scroll' ? 0 : 1.05, start = at(q, fps) - lead; if (start > t) break; if (pageAt(at(q, fps) - 0.01) !== page) continue; const s = find(page, q.target); if (!s || s.fixed) continue; const top = s.y - y, seen = top >= v.bar + u && top + s.h <= H - v.tabs - u; if (q.do !== 'scroll' && seen) continue; y = lerp(y, clamp(s.y + s.h / 2 - (H + v.bar - v.tabs) / 2, 0, most), go(t, start, q.do === 'scroll' ? 0.9 : 0.6, 'inOut')); }
    return y;
  };
  const spotAt = (page: number, target: string, t: number): Rect | null => { const s = find(page, target); return s && { x: s.x, y: s.y - (s.fixed ? 0 : scrollAt(page, t)), w: s.w, h: s.h }; };
  const aim = (s: { page: number; target: string; t: number; kind: string }): [number, number] => { const r = spotAt(s.page, s.target, s.t); if (!r) return [W / 2, H / 2]; const k = find(s.page, s.target) as Spot; return [k.kind === 'toggle' ? r.x + r.w - u * 1.5 : k.kind === 'check' ? r.x + u * 0.7 : k.kind === 'input' || k.kind === 'search' ? r.x + Math.min(r.w * 0.4, u * 8) : r.x + r.w / 2, k.kind === 'input' ? r.y + r.h * 0.68 : r.y + r.h / 2]; };

  // Go closer to where things happen, and back out when nothing does.
  const shots: { t: number; x: number; y: number; z: number }[] = [{ t: -1, x: W / 2, y: H / 2, z: 1 }], close = phone ? 1.18 : 1.42;
  const goTo = (t: number, r: Rect | null, z: number) => shots.push(r ? { t, x: r.x + r.w / 2, y: r.y + r.h / 2, z: Math.min(z, (W * 0.8) / Math.max(1, r.w), (H * 0.8) / Math.max(1, r.h)) < 1 ? 1 : Math.min(z, (W * 0.8) / Math.max(1, r.w), (H * 0.8) / Math.max(1, r.h)) } : { t, x: W / 2, y: H / 2, z: 1 });
  let forced = false; const acts = c.cues.filter((q) => q.do === 'zoom' || (c.follow && ['tap', 'type'].includes(q.do)));
  acts.forEach((q, i) => {
    const t = at(q, fps); if (q.do === 'zoom') { forced = !!q.target; goTo(t, q.target ? spotAt(pageAt(t), q.target, t + 1) : null, phone ? 1.5 : 2); return; }
    if (forced) return; const [x, y] = aim({ page: pageAt(t - 0.01), target: q.target, t, kind: q.do }); const r = spotAt(pageAt(t - 0.01), q.target, t), whole = r && r.w * close < W * 0.96 && r.h * close < H * 0.9; goTo(t - 0.75, { x: whole ? r.x + r.w / 2 : x, y: whole ? r.y + r.h / 2 : y, w: 1, h: 1 }, close);
    const until = t + (q.do === 'type' ? q.text.length / 15 + 0.9 : 1.5), next = acts[i + 1]; if (!next || at(next, fps) - 0.75 > until + 1.1) goTo(until, null, 1);
  });
  let cam = shots[0]; for (const s of shots.slice(1)) { if (s.t > d.t) break; const k = go(d.t, s.t, 0.85, 'inOut'); cam = { t: 0, x: lerp(cam.x, s.x, k), y: lerp(cam.y, s.y, k), z: lerp(cam.z, s.z, k) }; }

  ctx.save(); ctx.translate(-c.width / 2, -c.height / 2);
// Going closer happens behind the device's own edges, so nothing grows over the words beside it.
  const near = () => { if (cam.z <= 1.001) return; const hw = W / cam.z / 2, hh = H / cam.z / 2; ctx.scale(cam.z, cam.z); ctx.translate(hw - clamp(cam.x, hw, W - hw), hh - clamp(cam.y, hh, H - hh)); };
  shell(c, d, u, fr, tone);
  ctx.translate(fr.l * u, fr.t * u); ctx.save();
  const inner = c.device === 'phone' ? u * 2.5 : c.device === 'tablet' ? u * 0.9 : c.device === 'laptop' ? u * 0.3 : u * 0.68; round(ctx, 0, 0, W, H, c.device === 'browser' || c.device === 'window' ? [0, 0, inner, inner] : inner); ctx.fillStyle = tone.bg; ctx.fill(); ctx.clip();
  ctx.save(); near();
  const step = steps.findLastIndex((s) => s.t <= d.t), turn = step > 0 ? go(d.t, steps[step].t, 0.5, 'expo') : 1, menu = (i: number) => { const p = pages[i], all = [...p.nav, ...p.side].map((x) => x.label.toLowerCase()); return steps.slice(0, step + 1).map((x) => pages[x.page].name.toLowerCase()).findLast((x) => all.includes(x)) ?? all[0]; }, state = { value: (label: string) => valueAt(values, label, d.t), t: d.t, stops, tabs: (page: number, i: number) => values.get(`tabs:${page}:${i}`)?.findLast((x) => x.t <= d.t)?.value };
  const show = (i: number, dx: number, dy: number, a: number) => { ctx.save(); ctx.translate(dx, dy); ctx.globalAlpha *= a; ctx.fillStyle = tone.bg; ctx.fillRect(0, 0, W, H); paintPage(d, c, pages[i], i, place_(i).spots, view(pages[i]), W, H, tone, main, font, state, scrollAt(i, d.t), menu(i)); ctx.restore(); };
  if (turn < 1) { const back = steps[step].page < steps[step - 1].page ? -1 : 1; if (phone) { show(steps[step - 1].page, -W * 0.3 * turn * back, 0, 1); show(steps[step].page, W * (1 - turn) * back, 0, 1); } else { show(steps[step - 1].page, 0, 0, 1); show(steps[step].page, 0, (1 - turn) * u * 1.6, turn); } } else show(steps[step].page, 0, 0, 1);
  ctx.restore();
  const toast = c.cues.findLast((q) => q.do === 'toast' && at(q, fps) <= d.t);
  if (toast && toast.text) { const t = d.t - at(toast, fps), k = go(t, 0, 0.45, 'back') * (1 - go(t, 2.6, 0.35, 'in')); if (k > 0) { setFont(ctx, u * 0.98, 600, font); const tw = Math.min(W * 0.86, ctx.measureText(toast.text).width + u * 4), ty = phone ? u * 3.1 : H - u * 4.6, y = phone ? lerp(-u * 3, ty, k) : lerp(H + u, ty, k); round(ctx, (W - tw) / 2, y, tw, u * 2.9, u * 0.75); ctx.fillStyle = dark ? '#eef2fb' : '#18202e'; ctx.fill(); drawIcon(ctx, 'circle-check', (W - tw) / 2 + u * 1.5, y + u * 1.45, u * 1.35, u * 1.35, dark ? '#0a7a3c' : '#5fe39a', 2.4); write(ctx, toast.text, (W - tw) / 2 + u * 2.7, y + u * 1.48, { size: u * 0.98, weight: 600, font, color: dark ? '#18202e' : '#ffffff', max: tw - u * 3.5 }); } }
  if (c.device === 'phone') { round(ctx, W / 2 - u * 3.2, u * 0.55, u * 6.4, u * 1.55, u * 0.8); ctx.fillStyle = '#000'; ctx.fill(); }
  ctx.restore();
  near();
  if (stops.length) pointer(d, stops.map((s) => ({ ...s, at: aim(s) })), W, H, u, phone || c.device === 'tablet', main);
  ctx.restore();
}
function valueAt(values: ReturnType<typeof story>['values'], label: string, t: number) { const list = values.get(label.toLowerCase())?.filter((x) => x.t <= t) ?? [], now = list.at(-1); return now ? { ...now, before: list.at(-2)?.value } : null; }

type Tone = { bg: string; panel: string; line: string; ink: string; soft: string };
function shell(c: ScreenBlock, { ctx, look }: Draw, u: number, fr: typeof FRAME[string], tone: Tone) {
  const w = c.width, h = c.height, metal = '#0b0d12';
  if (c.device === 'laptop') { round(ctx, 0, 0, w, h - u * 1.2, u * 0.9); ctx.fillStyle = metal; ctx.fill(); round(ctx, -w * 0.07, h - u * 1.4, w * 1.14, u * 1.4, [u * 0.2, u * 0.2, u * 0.9, u * 0.9]); ctx.fillStyle = '#c3c8d2'; ctx.fill(); round(ctx, w * 0.43, h - u * 1.4, w * 0.14, u * 0.45, [0, 0, u * 0.4, u * 0.4]); ctx.fillStyle = '#9aa1ae'; ctx.fill(); return; }
  if (c.device === 'phone' || c.device === 'tablet') { round(ctx, 0, 0, w, h, fr.round * u); ctx.fillStyle = metal; ctx.fill(); ctx.strokeStyle = '#3a4050'; ctx.lineWidth = u * 0.12; ctx.stroke(); return; }
  round(ctx, 0, 0, w, h, fr.round * u); ctx.fillStyle = tone.panel; ctx.fill(); ctx.strokeStyle = mix(tone.line, look.dark ? '#ffffff' : '#000000', 0.08); ctx.lineWidth = Math.max(1, u * 0.08); ctx.stroke();
  if (fr.t) { ['#ff6159', '#ffbd2e', '#28c941'].forEach((color, i) => { ctx.beginPath(); ctx.arc(u * (1.5 + i * 1.25), (fr.t * u) / 2, u * 0.36, 0, 7); ctx.fillStyle = color; ctx.fill(); }); if (c.device === 'browser') { round(ctx, w * 0.5 - Math.min(w * 0.3, u * 18), u * 0.6, Math.min(w * 0.6, u * 36), u * 1.9, u * 0.6); ctx.fillStyle = tone.bg; ctx.fill(); drawIcon(ctx, 'lock', w * 0.5 - Math.min(w * 0.3, u * 18) + u * 1.1, u * 1.55, u * 0.9, u * 0.9, tone.soft, 2.4); write(ctx, c.url || 'example.com', w * 0.5, u * 1.58, { size: u * 0.88, weight: 450, color: tone.soft, align: 'center', max: Math.min(w * 0.5, u * 30) }); } else if (c.url) write(ctx, c.url, w / 2, (fr.t * u) / 2, { size: u * 0.92, weight: 600, color: tone.soft, align: 'center' }); }
}
interface State { value: (label: string) => ReturnType<typeof valueAt>; t: number; stops: ReturnType<typeof story>['stops']; tabs: (page: number, i: number) => string | undefined }
function paintPage(d: Draw, c: ScreenBlock, page: Page, index: number, spots: Spot[], v: View, W: number, H: number, tone: Tone, main: string, font: string, state: State, scroll: number, active: string) {
  const { ctx, look } = d, { u } = v, ink = { font, color: tone.ink }, soft = { font, color: tone.soft }, line = Math.max(1, u * 0.08), onMain = inkOn(main), press = (label: string) => { const s = state.stops.findLast((x) => x.press && x.page === index && x.target.trim().toLowerCase() === label.toLowerCase() && x.t <= d.t); return s ? Math.max(0, 1 - Math.abs(d.t - s.t - 0.09) / 0.16) : 0; };
  const focused = (label: string) => { const s = state.stops.findLast((x) => x.press && x.t <= d.t); return !!s && s.page === index && s.target.trim().toLowerCase() === label.toLowerCase(); };
  const level = (raw: string, label: string) => { const x = state.value(label), num = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) ? clamp(/%/.test(s) || n > 1 ? n / 100 : n, 0, 1) : truth(s) ? 1 : 0; }; return x ? lerp(num(x.before ?? raw), num(x.value), go(d.t, x.t, 0.7, 'inOut')) : num(raw); };
  /** Numbers count up or down to their new value; other words change at once. */
  const words = (raw: string, label: string) => { const x = state.value(label); if (!x) return raw; if (x.typed) return x.value.slice(0, Math.floor((d.t - x.t) * 15)); const a = x.before ?? raw, m = /^([^\d-]*)(-?[\d,.]+)(.*)$/.exec(x.value), n = /^([^\d-]*)(-?[\d,.]+)(.*)$/.exec(a), k = go(d.t, x.t, 0.8, 'out'); if (!m || !n || k >= 1) return x.value; const digits = (m[2].split('.')[1] ?? '').length; return m[1] + figure(lerp(Number(n[2].replaceAll(',', '')), Number(m[2].replaceAll(',', '')), k), digits) + m[3]; };
  ctx.save(); ctx.beginPath(); ctx.rect(v.side, v.bar, W - v.side, H - v.bar - v.tabs); ctx.clip(); ctx.translate(0, -scroll);
  for (const s of spots) {
    if (s.fixed || s.y - scroll > H || s.y + s.h - scroll < v.bar) continue;
    const p = page.parts[s.i], k = p.kind === 'button' || p.kind === 'stats' || p.kind === 'cards' || p.kind === 'list' || p.kind === 'tabs' ? spots.filter((x) => x.i === s.i && !x.fixed).indexOf(s) : 0, it = p.items[k] ?? { label: p.raw, value: '', icon: '', note: '' }, { x, y, w, h } = s, my = y + h / 2;
    const push = press(it.label);
    ctx.save();
    if (push) { ctx.translate(x + w / 2, my); ctx.scale(1 - push * 0.035, 1 - push * 0.035); ctx.translate(-x - w / 2, -my); }
    switch (p.kind) {
      case 'title': write(ctx, words(p.raw, p.raw), x, my, { ...ink, size: u * 1.85, weight: 750, max: w }); break;
      case 'heading': write(ctx, p.raw, x, my, { ...ink, size: u * 1.25, weight: 700, max: w }); break;
      case 'text': { const text = words(p.raw, p.raw); setFont(ctx, u, 400, font); wrap(ctx, text, w).forEach((r, i) => write(ctx, r, x, y + u * (0.75 + i * 1.5), { ...soft, size: u, weight: 400 })); break; }
      case 'button': { const first = k === 0; round(ctx, x, y, w, h, u * 0.6); ctx.fillStyle = first ? mix(main, '#000000', push * 0.18) : tone.panel; ctx.fill(); if (!first) { ctx.strokeStyle = tone.line; ctx.lineWidth = line; ctx.stroke(); } setFont(ctx, u * 0.95, 650, font); const tw = ctx.measureText(it.label).width, color = first ? onMain : tone.ink; if (it.icon) drawIcon(ctx, it.icon, x + (w - tw) / 2 - u * 0.25, my, u * 1.15, u * 1.15, color, 2.3); write(ctx, it.label, x + w / 2 + (it.icon ? u * 0.75 : 0), my + u * 0.04, { font, color, size: u * 0.95, weight: 650, align: 'center' }); break; }
      case 'input': { write(ctx, it.label, x, y + u * 0.6, { ...ink, size: u * 0.88, weight: 600 }); const on = focused(it.label), text = state.value(it.label) ? words(it.value, it.label) : ''; round(ctx, x, y + u * 1.4, w, u * 2.6, u * 0.55); ctx.fillStyle = tone.bg; ctx.fill(); ctx.strokeStyle = on ? main : tone.line; ctx.lineWidth = on ? line * 2 : line; ctx.stroke(); const secret = /password|passcode|pin$/i.test(it.label) ? '•'.repeat([...text].length) : text, tw = text ? write(ctx, secret, x + u * 0.85, y + u * 2.72, { ...ink, size: u, weight: 450, max: w - u * 1.7 }) : (write(ctx, it.value, x + u * 0.85, y + u * 2.72, { font, color: alpha(tone.soft, 0.8), size: u, weight: 400, max: w - u * 1.7 }), 0); if (on && Math.floor(d.t * 2) % 2 === 0) { ctx.fillStyle = main; ctx.fillRect(x + u * 0.9 + tw, y + u * 1.95, line * 1.6, u * 1.5); } break; }
      case 'search': { const on = focused(it.label), text = state.value(it.label) ? words('', it.label) : ''; round(ctx, x, y, w, h, u * 1.3); ctx.fillStyle = tone.panel; ctx.fill(); ctx.strokeStyle = on ? main : tone.line; ctx.lineWidth = on ? line * 2 : line; ctx.stroke(); drawIcon(ctx, 'search', x + u * 1.4, my, u * 1.15, u * 1.15, tone.soft, 2.2); write(ctx, text || it.label, x + u * 2.5, my + u * 0.04, { font, color: text ? tone.ink : tone.soft, size: u, weight: 450, max: w - u * 3.5 }); break; }
      case 'toggle': { const on = level(it.value, it.label); write(ctx, it.label, x, my, { ...ink, size: u * 1.02, weight: 550 }); round(ctx, x + w - u * 3, my - u * 0.8, u * 3, u * 1.6, u * 0.8); ctx.fillStyle = mix(mix(tone.bg, tone.ink, 0.28), main, on); ctx.fill(); ctx.beginPath(); ctx.arc(x + w - u * 2.2 + u * 1.4 * on, my, u * 0.6, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); break; }
      case 'check': { const on = level(it.value, it.label); round(ctx, x, my - u * 0.65, u * 1.3, u * 1.3, u * 0.32); ctx.fillStyle = mix(tone.bg, main, on); ctx.fill(); ctx.strokeStyle = on > 0.5 ? main : mix(tone.line, tone.soft, 0.6); ctx.lineWidth = line * 1.4; ctx.stroke(); if (on > 0) drawIcon(ctx, 'check', x + u * 0.65, my, u * 1.05, u * 1.05, onMain, 3.2, on); write(ctx, it.label, x + u * 1.95, my + u * 0.03, { ...ink, size: u, weight: 500 }); break; }
      case 'slider': case 'progress': { const on = level(it.value, it.label), y1 = y + h * 0.72; write(ctx, it.label, x, y + u * 0.7, { ...ink, size: u * 0.95, weight: 550 }); write(ctx, `${Math.round(on * 100)}%`, x + w, y + u * 0.7, { ...soft, size: u * 0.95, weight: 600, align: 'right' }); round(ctx, x, y1 - u * 0.25, w, u * 0.5, u * 0.25); ctx.fillStyle = mix(tone.bg, main, 0.2); ctx.fill(); if (on > 0.005) { round(ctx, x, y1 - u * 0.25, w * on, u * 0.5, u * 0.25); ctx.fillStyle = main; ctx.fill(); } if (p.kind === 'slider') { ctx.beginPath(); ctx.arc(x + w * on, y1, u * 0.65, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = main; ctx.lineWidth = line * 2.4; ctx.stroke(); } break; }
      case 'stats': panel(ctx, x, y, w, h, u, tone, line); write(ctx, it.label, x + u * 1.1, y + u * 1.35, { ...soft, size: u * 0.88, weight: 550, max: w - u * 2 }); write(ctx, words(it.value, it.label), x + u * 1.1, y + u * 3.35, { ...ink, size: u * 1.75, weight: 750, max: w - u * (it.note ? 5.4 : 2) }); if (it.note) { const bad = /^[-−]/.test(it.note); write(ctx, it.note, x + w - u, y + u * 3.45, { font, color: c.dark ? (bad ? '#ff9a93' : '#6fe0a0') : bad ? '#b42318' : '#0a7a3c', size: u * 0.9, weight: 650, align: 'right' }); } break;
      case 'cards': panel(ctx, x, y, w, h, u, tone, line); if (it.icon) { round(ctx, x + u * 1.1, y + u * 1.05, u * 2.2, u * 2.2, u * 0.6); ctx.fillStyle = mix(tone.panel, main, 0.16); ctx.fill(); drawIcon(ctx, it.icon, x + u * 2.2, y + u * 2.15, u * 1.3, u * 1.3, c.dark ? mix(main, '#ffffff', 0.25) : main, 2.2); } { const tx = v.phone && it.icon ? x + u * 4.1 : x + u * 1.1, ty = v.phone || !it.icon ? y + u * 1.6 : y + u * 4.3; write(ctx, it.label, tx, ty, { ...ink, size: u * 1.05, weight: 700, max: x + w - tx - u }); setFont(ctx, u * 0.88, 400, font); wrap(ctx, it.value, x + w - tx - u).slice(0, 2).forEach((r, i) => write(ctx, r, tx, ty + u * (1.4 + i * 1.25), { ...soft, size: u * 0.88, weight: 400, max: x + w - tx - u * 0.6 })); } break;
      case 'chart': case 'line': { panel(ctx, x, y, w, h, u, tone, line); if (it.label) write(ctx, it.label, x + u * 1.1, y + u * 1.4, { ...ink, size: u, weight: 650 }); const read = (s: string) => s.split(',').map(Number).filter(Number.isFinite), set = state.value(it.label), to = read(set?.value ?? it.value), from = set ? read(set.before ?? it.value) : to, m = set ? go(d.t, set.t, 0.8, 'inOut') : 1, vals = to.map((q, i) => lerp(from[i] ?? 0, q, m)), top = Math.max(...vals, 1e-9), bx = x + u * 1.1, bw = w - u * 2.2, by = y + h - u * 1.1, bh = h - u * (it.label ? 4 : 2.2), n = Math.max(1, vals.length); ctx.strokeStyle = tone.line; ctx.lineWidth = line; ctx.beginPath(); for (let g = 0; g <= 2; g++) { ctx.moveTo(bx, by - (bh * g) / 2); ctx.lineTo(bx + bw, by - (bh * g) / 2); } ctx.stroke(); if (p.kind === 'chart') vals.forEach((q, i) => { const cw = bw / n, ww = Math.min(cw * 0.6, u * 3), hh = Math.max(0, (q / top) * bh); round(ctx, bx + cw * (i + 0.5) - ww / 2, by - hh, ww, hh, [Math.min(u * 0.3, hh), Math.min(u * 0.3, hh), 0, 0]); ctx.fillStyle = main; ctx.fill(); }); else { const pt = (i: number): [number, number] => [bx + (n < 2 ? 0 : (i / (n - 1)) * bw), by - (vals[i] / top) * bh]; ctx.beginPath(); vals.forEach((_, i) => (i ? ctx.lineTo(...pt(i)) : ctx.moveTo(...pt(i)))); ctx.strokeStyle = main; ctx.lineWidth = u * 0.22; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); if (n) { ctx.lineTo(bx + bw, by); ctx.lineTo(bx, by); ctx.closePath(); ctx.fillStyle = alpha(main, 0.13); ctx.fill(); } } break; }
      case 'list': { if (k) { ctx.strokeStyle = tone.line; ctx.lineWidth = line; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke(); } if (it.icon) { ctx.beginPath(); ctx.arc(x + u, my, u * 0.98, 0, 7); ctx.fillStyle = mix(tone.bg, main, 0.16); ctx.fill(); drawIcon(ctx, it.icon, x + u, my, u * 1.12, u * 1.12, c.dark ? mix(main, '#ffffff', 0.25) : main, 2.2); } write(ctx, it.label, x + (it.icon ? u * 2.7 : 0), my, { ...ink, size: u, weight: 550, max: w * 0.65 }); const val = words(it.value, it.label); if (val) write(ctx, val, x + w, my, { ...soft, size: u * 0.92, weight: 500, align: 'right', max: w * 0.3 }); break; }
      case 'table': case 'row': { const n = Math.max(1, p.items.length), head = p.kind === 'table'; p.items.forEach((q, i) => write(ctx, q.label, x + (i * w) / n, my, { font, color: head || i ? tone.soft : tone.ink, size: u * (head ? 0.85 : 0.98), weight: head ? 650 : i ? 450 : 600, max: w / n - u * 0.6 })); ctx.strokeStyle = tone.line; ctx.lineWidth = line; ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + w, y + h); ctx.stroke(); break; }
      case 'tabs': { const now = state.tabs(index, s.i) ?? p.items[0].label, on = now.trim().toLowerCase() === it.label.toLowerCase(); write(ctx, it.label, x + w / 2, my, { font, color: on ? tone.ink : tone.soft, size: u * 0.95, weight: 600, align: 'center' }); ctx.fillStyle = on ? main : tone.line; ctx.fillRect(x, y + h - (on ? line * 3 : line), w, on ? line * 3 : line); break; }
      case 'image': case 'picture': { const image = p.kind === 'picture' ? d.image?.(p.raw.trim()) : null; round(ctx, x, y, w, h, w >= W ? 0 : u * 0.7); ctx.save(); ctx.clip(); if (image) { const iw = (image as HTMLImageElement).width || w, ih = (image as HTMLImageElement).height || h, k2 = Math.max(w / iw, h / ih); ctx.drawImage(image, x + (w - iw * k2) / 2, y + (h - ih * k2) / 2, iw * k2, ih * k2); } else { const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, mix(main, tone.bg, 0.55)); g.addColorStop(1, mix(look.accent2, tone.bg, 0.55)); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); drawIcon(ctx, 'image', x + w / 2, my, u * 2.6, u * 2.6, alpha(tone.ink, 0.5), 1.8); } ctx.restore(); break; }
      case 'them': case 'me': { const me = p.kind === 'me'; round(ctx, x, y, w, h, u * 1.1); ctx.fillStyle = me ? main : tone.panel; ctx.fill(); setFont(ctx, u, 400, font); wrap(ctx, p.raw, w - u * 1.8).forEach((r, i) => write(ctx, r, x + u * 0.95, y + u * (1.28 + i * 1.45), { font, color: me ? onMain : tone.ink, size: u, weight: 450 })); break; }
      case 'badge': { setFont(ctx, u * 0.85, 650, font); const bw = ctx.measureText(it.label).width + u * 1.4; round(ctx, x, y, bw, h, h / 2); ctx.fillStyle = mix(tone.bg, main, 0.18); ctx.fill(); write(ctx, it.label, x + bw / 2, my, { font, color: c.dark ? mix(main, '#ffffff', 0.35) : mix(main, '#000000', 0.25), size: u * 0.85, weight: 650, align: 'center' }); break; }
      case 'divider': ctx.fillStyle = tone.line; ctx.fillRect(x, my, w, line);
    }
    ctx.restore();
  }
  ctx.restore();
  if (v.bar) { ctx.fillStyle = tone.bg; ctx.fillRect(0, 0, W, v.bar); if (!v.phone || page.brand) { ctx.fillStyle = tone.line; ctx.fillRect(0, v.bar - line, W, line); } if (page.brand) { const by = v.phone ? v.bar - u * 1.4 : v.bar / 2; if (!v.phone) { round(ctx, u * 1.6, by - u * 0.85, u * 1.7, u * 1.7, u * 0.5); ctx.fillStyle = main; ctx.fill(); write(ctx, page.brand[0] ?? '', u * 2.45, by + u * 0.03, { font, color: onMain, size: u * 1.05, weight: 800, align: 'center' }); } write(ctx, page.brand, v.phone ? W / 2 : u * 4, by, { ...ink, size: u * 1.12, weight: 750, align: v.phone ? 'center' : 'left' }); } }
  if (v.side) { ctx.fillStyle = tone.panel; ctx.fillRect(0, v.bar, v.side, H - v.bar); ctx.fillStyle = tone.line; ctx.fillRect(v.side - line, v.bar, line, H - v.bar); }
  if (v.tabs) { ctx.fillStyle = tone.bg; ctx.fillRect(0, H - v.tabs, W, v.tabs); ctx.fillStyle = tone.line; ctx.fillRect(0, H - v.tabs, W, line); }
  for (const s of spots) if (s.fixed) {
    const list = s.kind === 'side' ? page.side : page.nav, it = list[s.i], here = it.label.toLowerCase() === active, my = s.y + s.h / 2, bright = c.dark ? mix(main, '#ffffff', 0.3) : mix(main, '#000000', 0.12);
    if (s.kind === 'side') { if (here) { round(ctx, s.x, s.y, s.w, s.h, u * 0.55); ctx.fillStyle = mix(tone.panel, main, 0.16); ctx.fill(); } if (it.icon) drawIcon(ctx, it.icon, s.x + u * 1.25, my, u * 1.2, u * 1.2, here ? bright : tone.soft, 2.1); write(ctx, it.label, s.x + u * (it.icon ? 2.5 : 0.9), my + u * 0.03, { font, color: here ? tone.ink : tone.soft, size: u * 0.96, weight: here ? 650 : 500, max: s.w - u * 3 }); }
    else if (v.phone) { drawIcon(ctx, it.icon || 'house', s.x + s.w / 2, s.y + u * 1.35, u * 1.55, u * 1.55, here ? bright : tone.soft, 2); write(ctx, it.label, s.x + s.w / 2, s.y + u * 2.8, { font, color: here ? tone.ink : tone.soft, size: u * 0.78, weight: 600, align: 'center', max: s.w }); }
    else write(ctx, it.label, s.x + s.w / 2, my, { font, color: here ? tone.ink : tone.soft, size: u * 0.95, weight: here ? 650 : 500, align: 'center' });
  }
}
function panel(ctx: Ctx, x: number, y: number, w: number, h: number, u: number, tone: Tone, line: number) { round(ctx, x, y, w, h, u * 0.75); ctx.fillStyle = tone.panel; ctx.fill(); ctx.strokeStyle = tone.line; ctx.lineWidth = line; ctx.stroke(); }

/** The pointer: it leaves in time to arrive on the cue, along a slight bow, and presses with a ring. */
function pointer(d: Draw, stops: { t: number; press: boolean; at: [number, number] }[], W: number, H: number, u: number, touch: boolean, main: string) {
  const { ctx } = d; let [x, y] = [W * 0.78, H * 1.04], from = -1; const first = stops[0].t - 1.1;
  if (d.t < first) return;
  for (const s of stops) { const far = Math.hypot(s.at[0] - x, s.at[1] - y), take = Math.min(clamp(0.35 + far / (W * 1.3), 0.35, 1), Math.max(0.12, s.t - from - 0.12)), k = go(d.t, s.t - take, take, 'inOut'); if (k <= 0) break; const bow = Math.sin(k * Math.PI) * far * 0.07; [x, y] = [lerp(x, s.at[0], k) + ((s.at[1] - y) / (far || 1)) * bow, lerp(y, s.at[1], k) - ((s.at[0] - x) / (far || 1)) * bow]; from = s.t; if (k < 1) break; }
  const hit = stops.findLast((s) => s.press && s.t <= d.t), since = hit ? d.t - hit.t : 9, down = Math.max(0, 1 - Math.abs(since - 0.08) / 0.14);
  ctx.save(); ctx.globalAlpha *= go(d.t, first, 0.3, 'out');
  if (since < 0.55) { ctx.save(); ctx.globalAlpha *= 0.5 * (1 - since / 0.55); ctx.beginPath(); ctx.arc(hit!.at[0], hit!.at[1], u * (0.6 + go(since, 0, 0.55, 'out') * 2.4), 0, 7); ctx.fillStyle = main; ctx.fill(); ctx.restore(); }
  if (touch) { ctx.beginPath(); ctx.arc(x, y, u * (1.05 - down * 0.2), 0, 7); ctx.fillStyle = `rgba(40,48,66,${0.34 + down * 0.25})`; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = u * 0.14; ctx.stroke(); }
  else { const s = u * 0.115 * (1 - down * 0.12); ctx.translate(x, y); ctx.scale(s, s); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 17.2); ctx.lineTo(4.1, 13.5); ctx.lineTo(6.9, 20); ctx.lineTo(9.9, 18.7); ctx.lineTo(7.1, 12.3); ctx.lineTo(12.6, 12.1); ctx.closePath(); ctx.lineJoin = 'round'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2; ctx.stroke(); ctx.fillStyle = '#10131a'; ctx.fill(); }
  ctx.restore();
}
export function screenProblem(c: ScreenBlock): string | null { const { pages, unknown } = readScreen(c.source); return unknown.length ? `the screen has no part called "${unknown[0]}". It has: ${Object.keys(PARTS).join(', ')}` : pages.some((p) => p.parts.length) ? null : 'the screen is empty: write one part a line, such as "title: Welcome" or "button: Save"'; }
/** A cue that would do nothing, in words. */
export function screenCueProblem(c: ScreenBlock, q: Cue): string | null {
  if (q.do === 'toast') return q.text ? null : 'toast needs the message in text'; if (/^\s*[\d.]+%\s*,\s*[\d.]+%\s*$/.test(q.target)) return null;
  const { pages } = readScreen(c.source), have = pages.map((p) => p.name.toLowerCase()); if (q.do === 'page') return have.includes((q.target || q.text).trim().toLowerCase()) ? null : `there is no page "${q.target || q.text}". It has: ${pages.map((p) => p.name).join(', ')}`;
  if (q.do === 'tap' && q.text && !have.includes(q.text.trim().toLowerCase())) return `tap opens a page named in text, and there is no page "${q.text}"`;
  if (q.do === 'zoom' && !q.target) return null; const k = q.target.trim().toLowerCase(), all = screenTargets(c); return k && all.some((x) => x.toLowerCase().includes(k)) ? null : `nothing on the screen is called "${q.target}". It has: ${all.slice(0, 40).join(', ')}`;
}


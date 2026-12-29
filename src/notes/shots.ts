import { spans, timecode } from '../engine/film.ts';
import type { Project } from '../engine/types.ts';
import { csv, esc, sheet, table } from '../deliver/papers.ts';
import { readTable } from './notes.ts';

export const STATES = ['todo', 'doing', 'review', 'again', 'done', 'none'] as const;
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export type State = (typeof STATES)[number];
export const STATE_NAMES: Record<State, string> = { todo: 'To do', doing: 'In work', review: 'To look at', again: 'Again', done: 'Done', none: 'Not needed' };
/** One kind of work on one shot. `mark` says which picture it was when it was called done. */
export interface Task { state: State; who?: string; /** 2027-01-15 */ due?: string; days?: number; mark?: string }
/** The number of a shot stays with it when the film is cut anew, as it does on paper in a studio. */
export interface Shot { code: string; tasks: Record<string, Task>; words?: string }
export interface Plan { steps: string[]; shots: Record<string, Shot> }
export const STEPS = ['Layout', 'Animation', 'Picture', 'Sound'];

/** A mark that changes whenever anything seen or heard in the shot does. */
export function markOf(p: Project, sceneId: string): string {
  const s = p.scenes.find((x) => x.id === sceneId); if (!s) return ''; const { name: _n, note: _t, ...seen } = s, text = JSON.stringify([seen, p.audio.filter((c) => c.sceneId === sceneId)]);
  let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** A number between two others, so that a shot put in later does not move the rest. */
function between(before: string | undefined, after: string | undefined, taken: Set<string>): string {
  const a = Number(/\d+/.exec(before ?? '')?.[0] ?? 0), b = after ? Number(/\d+/.exec(after)?.[0] ?? NaN) : NaN, code = (n: number) => String(n).padStart(3, '0');
  if (!Number.isFinite(b) || b <= a) { for (let n = (Math.floor(a / 10) + 1) * 10; ; n += 10) if (!taken.has(code(n))) return code(n); }
  for (const n of [Math.round((a + b) / 2), ...Array.from({ length: Math.max(0, Math.min(200, b - a - 1)) }, (_, i) => a + 1 + i)]) if (n > a && n < b && !taken.has(code(n))) return code(n);
  for (let i = 0; ; i++) { const c = `${before?.replace(/[A-Z]\d*$/, '') || code(a)}${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}`; if (!taken.has(c)) return c; }
}
/** The list with a number for every scene. Numbers that were given before stay, and none is given twice. */
export function planOf(p: Project): Plan {
  const old = p.plan ?? { steps: STEPS, shots: {} }, shots = { ...old.shots }, taken = new Set(Object.values(shots).map((s) => s.code)); let last: string | undefined;
  p.scenes.forEach((s, i) => { if (!shots[s.id]) { const next = p.scenes.slice(i + 1).find((x) => shots[x.id]), code = between(last, next && shots[next.id].code, taken); taken.add(code); shots[s.id] = { code, tasks: {} }; } last = shots[s.id].code; });
  return { steps: old.steps, shots };
}
export interface Row { sceneId: string; scene: number; name: string; what: string; seconds: number; at: string; code: string; words: string; notes: number; tasks: { step: string; task: Task; late: boolean; /** Done, but the picture or the sound is another one since. */ changed: boolean }[] }
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function rows(p: Project, day = today()): Row[] {
  const plan = planOf(p), all = spans(p);
  return p.scenes.map((s, i) => { const shot = plan.shots[s.id]; let mark: string | null = null; return { sceneId: s.id, scene: i + 1, name: s.name, what: s.note, seconds: Math.round((s.duration / p.fps) * 100) / 100, at: timecode(all[i].start, p.fps), code: shot.code, words: shot.words ?? '', notes: (p.notes ?? []).filter((n) => n.sceneId === s.id && n.state === 'open').length,
    tasks: plan.steps.map((step) => { const task = shot.tasks[step] ?? { state: 'todo' as State }, open = task.state !== 'done' && task.state !== 'none'; return { step, task, late: open && !!task.due && task.due < day, changed: task.state === 'done' && !!task.mark && task.mark !== (mark ??= markOf(p, s.id)) }; }) }; });
}
export interface Standing { tasks: number; done: number; late: number; changed: number; people: { who: string; open: number; days: number; next?: string; late: number }[] }
/** How the whole film stands, and who has how much before them. */
export function standing(list: Row[]): Standing {
  const all = list.flatMap((r) => r.tasks).filter((t) => t.task.state !== 'none'), people = new Map<string, Standing['people'][number]>();
  for (const t of all) if (t.task.state !== 'done') { const who = t.task.who ?? '', x = people.get(who) ?? { who, open: 0, days: 0, late: 0 }; x.open++; x.days += t.task.days ?? 0; if (t.late) x.late++; if (t.task.due && (!x.next || t.task.due < x.next)) x.next = t.task.due; people.set(who, x); }
  return { tasks: all.length, done: all.filter((t) => t.task.state === 'done').length, late: all.filter((t) => t.late).length, changed: all.filter((t) => t.changed).length, people: [...people.values()].sort((a, b) => Number(!a.who) - Number(!b.who) || a.who.localeCompare(b.who)) };
}
export type Set_ = Partial<{ state: State; who: string; due: string; days: number }>;
/** Change work on shots. An empty text or a zero takes something away. */
export function setTask(d: Project, sceneIds: string[], step: string, o: Set_) {
  const plan = (d.plan = copy(planOf(d))); if (!plan.steps.includes(step)) throw new Error(`There is no step “${step}”. There are: ${plan.steps.join(', ')}.`); if (o.due && !/^\d{4}-\d{2}-\d{2}$/.test(o.due)) throw new Error('Give a day such as 2027-01-15.');
  for (const id of sceneIds) { const t = (plan.shots[id].tasks[step] ??= { state: 'todo' }); if (o.state) { t.state = o.state; if (o.state === 'done') t.mark = markOf(d, id); else delete t.mark; } for (const k of ['who', 'due'] as const) if (o[k] !== undefined) { if (o[k]!.trim()) t[k] = o[k]!.trim().slice(0, 80); else delete t[k]; } if (o.days !== undefined) { if (o.days > 0) t.days = Math.min(1000, Math.round(o.days * 100) / 100); else delete t.days; } }
}
/** Give the film other steps. Work that has the same name stays. */
export function setSteps(d: Project, steps: string[]) { const list = [...new Set(steps.map((s) => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 20); if (!list.length) throw new Error('Name at least one step.'); d.plan = { ...copy(planOf(d)), steps: list }; }

const HEAD = ['Shot', 'Scene', 'Starts', 'Seconds', 'Name', 'What happens', 'Open notes', 'Words'];
/** The list as a spreadsheet: one row for a shot, four columns for a step. */
export function shotsTable(p: Project): string {
  const plan = planOf(p);
  return csv([[...HEAD, ...plan.steps.flatMap((s) => [s, `${s}, who`, `${s}, due`, `${s}, days`])], ...rows(p).map((r) => [r.code, r.scene, r.at, r.seconds, r.name, r.what, r.notes, r.words, ...r.tasks.flatMap(({ task: t }) => [STATE_NAMES[t.state], t.who ?? '', t.due ?? '', t.days ?? ''])])]);
}
const day = (v: string) => { const s = v.trim(); if (!s) return ''; const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s), eu = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s), t = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : eu ? [eu[3], eu[2], eu[1]] : null; return t && Number(t[1]) >= 1 && Number(t[1]) <= 12 && Number(t[2]) >= 1 && Number(t[2]) <= 31 ? `${t[0]}-${t[1].padStart(2, '0')}-${t[2].padStart(2, '0')}` : null; };
/** Read the list back after somebody worked on it in a spreadsheet. Shots are found by their number; empty columns that are missing stay as they were. */
export function readShots(d: Project, text: string): { shots: number; steps: string[]; odd: string[] } {
  const t = readTable(text), head = (t[0] ?? []).map((h) => h.trim()), low = head.map((h) => h.toLowerCase()), col = (n: string) => low.indexOf(n.toLowerCase()), key = Math.max(col('Shot'), -1); if (key < 0) throw new Error('The table needs a column called “Shot” with the numbers of the shots.');
  const plan = planOf(d), byCode = new Map(d.scenes.map((s) => [plan.shots[s.id].code.toLowerCase(), s.id])), known = new Set(HEAD.map((h) => h.toLowerCase())), steps = head.filter((h, i) => h && !known.has(low[i]) && !/, (who|due|days)$/i.test(h) && low.some((x) => x.startsWith(`${low[i]}, `)) || plan.steps.some((s) => s.toLowerCase() === low[i])), odd: string[] = []; if (steps.length) setSteps(d, steps.map((s) => plan.steps.find((x) => x.toLowerCase() === s.toLowerCase()) ?? s)); let n = 0; const names = Object.fromEntries(STATES.map((s) => [STATE_NAMES[s].toLowerCase(), s]));
  for (const r of t.slice(1)) {
    const code = (r[key] ?? '').trim(), id = byCode.get(code.toLowerCase()) ?? byCode.get(code.padStart(3, '0').toLowerCase()); if (!id) { if (code) odd.push(`There is no shot ${code}`); continue; } n++;
    for (const step of d.plan?.steps ?? []) {
      const get = (x: string) => { const i = col(step + x); return i < 0 ? undefined : (r[i] ?? '').replace(/^'(?=[=+@-])/, '').trim(); }, state = get(''), who = get(', who'), due = get(', due'), days = get(', days'), o: Set_ = {}, was = d.plan!.shots[id].tasks[step];
      if (state) { const s = names[state.toLowerCase()]; if (s) { if (s !== (was?.state ?? 'todo')) o.state = s; } else odd.push(`Shot ${code}, ${step}: “${state}” is not one of ${STATES.map((x) => STATE_NAMES[x]).join(', ')}`); } if (who !== undefined) o.who = who; if (due !== undefined) { const x = day(due); if (x === null) odd.push(`Shot ${code}, ${step}: “${due}” is not a day`); else o.due = x; } if (days !== undefined && days !== '') { const x = Number(days.replace(',', '.')); if (Number.isFinite(x)) o.days = x; else odd.push(`Shot ${code}, ${step}: “${days}” is not a number of days`); }
      if (was || o.state || o.who || o.due || o.days) setTask(d, [id], step, o);
    }
    const w = col('Words'); if (w >= 0 && d.plan) { const s = (r[w] ?? '').trim(); if (s) d.plan.shots[id].words = s.slice(0, 2000); else delete d.plan.shots[id].words; }
  }
  return { shots: n, steps, odd };
}
/** A page to print or send: a picture of every shot, what happens in it, and how it stands. */
export function boardPage(p: Project, pictures: Record<string, string>): string {
  const list = rows(p), s = standing(list);
  return sheet(`${p.name}, shot list`, `<style>body{max-width:1100px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:22px 18px}.g figure{margin:0;break-inside:avoid}.g img{width:100%;display:block;border-radius:4px;background:#eee}.g figcaption{margin-top:6px;overflow-wrap:anywhere}.g small{display:block;color:#6a6573}</style><p class="dim">${esc(today())}. ${list.length} shots, ${esc(list.length ? timecode(spans(p).at(-1)!.end, p.fps) : '')}. ${s.done} of ${s.tasks} pieces of work done${s.late ? `, <span class="no">${s.late} late</span>` : ''}.</p>
<div class="g">${list.map((r) => `<figure>${pictures[r.sceneId] ? `<img alt="" src="${pictures[r.sceneId]}">` : ''}<figcaption><b>${esc(r.code)} ${esc(r.name)}</b><small>${r.at}, ${r.seconds} s${r.notes ? `, ${r.notes} open note${r.notes > 1 ? 's' : ''}` : ''}</small>${esc(r.what)}${r.words ? `<small>${esc(r.words)}</small>` : ''}</figcaption></figure>`).join('')}</div>
<h2>Work</h2>${table(['Shot', ...planOf(p).steps], list.map((r) => [`${esc(r.code)} ${esc(r.name)}`, ...r.tasks.map(({ task: t, late, changed }) => `<span class="${late || changed ? 'no' : t.state === 'done' ? 'yes' : t.state === 'none' ? 'dim' : ''}">${STATE_NAMES[t.state]}${late ? ', late' : changed ? ', changed since' : ''}</span>${t.who ? `<br>${esc(t.who)}` : ''}${t.due && t.state !== 'done' ? `<br><span class="dim">${t.due}</span>` : ''}`)]))}`);
}

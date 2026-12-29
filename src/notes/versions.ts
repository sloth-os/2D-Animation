import { filmLength, spans } from '../engine/film.ts';
import type { Layer, Project, Scene } from '../engine/types.ts';

/** The film as it was at one moment, kept under a name. Its material is shared with the film. */
export interface Version { id: string; filmId: string; name: string; note: string; at: string; by: string; project: Project; print: string }

/** The film without what was said about it: notes, approvals and papers do not make another film. */
const bare = (p: Project) => { const { notes: _n, approvals: _a, job: _j, hands: _h, machines: _m, plan: _p, ...rest } = p; return { ...rest, assets: rest.assets.map(({ rights: _r, ...a }) => a) }; };
/** A mark that two films share only when nothing in them differs. */
export async function print(p: Project): Promise<string> { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(bare(p)))); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); }

/** The next name after those that are taken: v1, v2, v3. */
export const nextName = (have: Pick<Version, 'name'>[]) => `v${Math.max(0, ...have.map((v) => Number(/^v(\d+)$/i.exec(v.name)?.[1] ?? 0))) + 1}`;
/** Keep the film as it stands, unless the last version is the same film already. */
export async function keepVersion(p: Project, have: Version[], o: { name?: string; note?: string; by?: string } = {}): Promise<{ version: Version; fresh: boolean }> {
  const mark = await print(p), last = have.find((v) => v.print === mark); if (last && !o.name && !o.note) return { version: last, fresh: false };
  let name = o.name?.trim() || nextName(have); if (have.some((v) => v.name === name)) throw new Error(`There is a version called ${name} already.`);
  const { notes: _n, approvals: _a, plan: _p, ...project } = p; return { version: { id: `ver_${mark.slice(0, 10)}${Date.now().toString(36)}`, filmId: p.id, name, note: o.note?.trim() ?? '', at: new Date().toISOString(), by: o.by ?? '', project, print: mark }, fresh: true };
}
/** Go back to a version. What was said about the film stays. */
export const goBack = (d: Project, v: Version) => { const { notes, approvals, plan } = d, clean = structuredClone(v.project) as Project; for (const k of Object.keys(d) as (keyof Project)[]) if (!(k in clean)) delete d[k]; Object.assign(d, clean, { id: d.id, ...(notes && { notes }), ...(approvals && { approvals }), ...(plan && { plan }) }); };

export interface Change { /** The scene as it is numbered in the newer film, or in the older one when it is gone. */ scene: number | null; sceneId: string | null; kind: 'added' | 'gone' | 'moved' | 'changed'; text: string }
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const sec = (f: number, fps: number) => `${Math.round((f / fps) * 10) / 10} s`;
const names = (l: string[]) => (l.length > 3 ? `${l.slice(0, 3).join(', ')} and ${l.length - 3} more` : l.join(l.length === 2 ? ' and ' : ', '));

function layers(a: Scene, b: Scene): string[] {
  const out: string[] = [], was = new Map(a.layers.map((l) => [l.id, l])), is = new Map(b.layers.map((l) => [l.id, l])), added = b.layers.filter((l) => !was.has(l.id)), gone = a.layers.filter((l) => !is.has(l.id)), how = (x: Layer, y: Layer) => { const o: string[] = []; if (!same(x.content, y.content)) o.push(x.content.type === 'text' && y.content.type === 'text' && x.content.text !== y.content.text ? `now says “${y.content.text.slice(0, 60)}”` : 'looks or acts differently'); if (!same(x.transform, y.transform) || !same(x.motion, y.motion) || !same(x.held, y.held)) o.push('moves differently'); if (!same(x.parent, y.parent)) o.push(y.parent ? 'goes along with another layer' : 'stands by itself'); if (!same(x.mask, y.mask)) o.push(y.mask ? 'is cut by another layer' : 'is no longer cut'); if (!same([x.effects, x.shadow, x.shutter, x.blend, x.boil], [y.effects, y.shadow, y.shutter, y.blend, y.boil])) o.push('has other effects'); if (x.depth !== y.depth || x.pinned !== y.pinned) o.push('lies at another distance'); if (x.visible !== y.visible) o.push(y.visible ? 'is shown again' : 'is hidden'); if (x.start !== y.start || x.end !== y.end) o.push('comes or goes at another time'); return o; };
  if (added.length) out.push(`${names(added.map((l) => l.name))} added`); if (gone.length) out.push(`${names(gone.map((l) => l.name))} taken out`);
  for (const l of b.layers) { const x = was.get(l.id); if (x && x !== l) { const h = how(x, l); if (h.length) out.push(`${l.name} ${h.join(' and ')}`); } }
  const order = (s: Scene) => s.layers.filter((l) => was.has(l.id) && is.has(l.id)).map((l) => l.id); if (!same(order(a), order(b))) out.push('layers lie in another order'); return out;
}
/** What differs between two versions of a film, in words. */
export function compare(a: Project, b: Project): Change[] {
  const out: Change[] = [], film = (text: string) => out.push({ scene: null, sceneId: null, kind: 'changed', text }), la = filmLength(a), lb = filmLength(b);
  if (a.width !== b.width || a.height !== b.height) film(`The picture is ${b.width} × ${b.height}; it was ${a.width} × ${a.height}`); if (a.fps !== b.fps) film(`${b.fps} pictures a second; it was ${a.fps}`);
  if (la !== lb || a.fps !== b.fps) film(`It lasts ${sec(lb, b.fps)}; it was ${sec(la, a.fps)}`); if (!same(a.theme, b.theme)) film('The theme’s colours or letters differ'); if (!same(a.pots, b.pots)) film('Colours of the palette differ'); if (a.captions !== b.captions) film(b.captions ? 'Captions are in the picture' : 'Captions are no longer in the picture');
  for (const c of b.characters) { const w = a.characters.find((x) => x.id === c.id); if (!w) film(`${c.name} joins the cast`); else if (!same(w.look, c.look) || !same(w.drawn, c.drawn)) film(`${c.name} looks different`); else if (w.voice !== c.voice) film(`${c.name} has another voice`); } for (const c of a.characters) if (!b.characters.some((x) => x.id === c.id)) film(`${c.name} leaves the cast`);
  const at = (p: Project, id: string) => p.scenes.findIndex((s) => s.id === id), kept = b.scenes.filter((s) => at(a, s.id) >= 0), order = [...kept].sort((x, y) => at(a, x.id) - at(a, y.id)).map((s) => s.id), stays = longest(kept.map((s) => order.indexOf(s.id)));
  b.scenes.forEach((s, i) => {
    const was = a.scenes[at(a, s.id)]; if (!was) { out.push({ scene: i + 1, sceneId: s.id, kind: 'added', text: `New: ${s.name}, ${sec(s.duration, b.fps)}` }); return; }
    const k = kept.indexOf(s); if (!stays.has(k)) out.push({ scene: i + 1, sceneId: s.id, kind: 'moved', text: `Was scene ${at(a, s.id) + 1}` }); if (was === s) return;
    const said: string[] = []; if (was.name !== s.name) said.push(`is called “${s.name}”`); if (was.duration !== s.duration) said.push(`lasts ${sec(s.duration, b.fps)} and not ${sec(was.duration, a.fps)}`); if (!same(was.camera, s.camera)) said.push('the camera moves differently'); if (!same(was.transition, s.transition)) said.push(`comes in with a ${s.transition.type}`); if (was.background !== s.background) said.push('has another background'); if (!same(was.light, s.light)) said.push('stands in another light'); said.push(...layers(was, s));
    for (const t of said) out.push({ scene: i + 1, sceneId: s.id, kind: 'changed', text: t[0].toUpperCase() + t.slice(1) });
  });
  a.scenes.forEach((s, i) => { if (at(b, s.id) < 0) out.push({ scene: i + 1, sceneId: null, kind: 'gone', text: `${s.name} is gone` }); });
  const clips = new Map(a.audio.map((c) => [c.id, c])), place = (p: Project, id: string | null) => { const i = id ? at(p, id) : -1; return { scene: i < 0 ? null : i + 1, sceneId: i < 0 ? null : id }; };
  for (const c of b.audio) { const w = clips.get(c.id), what = c.track === 'dialogue' ? `“${c.text.slice(0, 50)}”` : c.name; if (!w) out.push({ ...place(b, c.sceneId), kind: 'added', text: `${what} is heard` }); else if (w !== c && !same(w, c)) out.push({ ...place(b, c.sceneId), kind: 'changed', text: w.text !== c.text ? `${what} replaces “${w.text.slice(0, 50)}”` : !same(w.source, c.source) ? `${what} has another recording` : w.start !== c.start || w.duration !== c.duration ? `${what} comes at another time` : `${what} is mixed differently` }); }
  for (const c of a.audio) if (!b.audio.some((x) => x.id === c.id)) out.push({ ...place(a, c.sceneId), sceneId: null, kind: 'gone', text: `${c.track === 'dialogue' ? `“${c.text.slice(0, 50)}”` : c.name} is no longer heard` });
  return out;
}
/** The longest run that is still in order: what is not in it has moved. */
function longest(list: number[]): Set<number> { const best = list.map(() => 1), from = list.map(() => -1); let end = -1; list.forEach((v, i) => { for (let j = 0; j < i; j++) if (list[j] < v && best[j] + 1 > best[i]) { best[i] = best[j] + 1; from[i] = j; } if (end < 0 || best[i] > best[end]) end = i; }); const out = new Set<number>(); for (let i = end; i >= 0; i = from[i]) out.add(i); return out; }
/** The same moment in another version: the same scene, as far into it. */
export function sameMoment(a: Project, frame: number, b: Project): number | null { const sa = spans(a), at = [...sa].reverse().find((s) => frame >= s.start)!, id = a.scenes[at.index].id, i = b.scenes.findIndex((s) => s.id === id); return i < 0 ? null : spans(b)[i].start + Math.min(b.scenes[i].duration - 1, frame - at.start); }

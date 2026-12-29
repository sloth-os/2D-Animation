import { deliver } from '../deliver/deliver.ts';
import { destination, DESTINATIONS, type DestinationId } from '../deliver/destinations.ts';
import { filmLength } from '../engine/film.ts';
import { inOrder, makeNote } from '../notes/notes.ts';
import { compare } from '../notes/versions.ts';
import { AT, fail, findScene, json, SCENE, sec, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

const by = (name: unknown) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : 'Crew');
const TO = S.one(Object.keys(DESTINATIONS), `Who gets it: ${Object.entries(DESTINATIONS).map(([k, d]) => `${k} (${d.about})`).join('; ')}`);

/** What stands around a film in a studio: who it is for, and what leaves the house. */
export const productionTools: Tool[] = [
  tool({
    name: 'set_job', title: 'Name the job', description: 'Say who the film is for, its production number, which version it is, and the language it is spoken in. They stand on the slate and in the names of delivered files. Leave out what does not change; an empty text takes it away.',
    parameters: S.obj({ client: S.str(), code: S.str('Production number'), version: S.str('Such as v2'), language: S.str('Such as en, de or pt-BR') }),
    run: (a, { store }) => {
      if (a.language && !/^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(a.language)) fail('Give the language as a short code, such as en or pt-BR.');
      store.update('Name the job', (d) => { const j = { ...d.job }; for (const k of ['client', 'code', 'version'] as const) if (a[k] !== undefined) { if (a[k].trim()) j[k] = a[k].trim().slice(0, 120); else delete j[k]; } if (Object.keys(j).length) d.job = j; else delete d.job; if (a.language) d.language = a.language; });
      return json({ ...store.project.job, language: store.project.language ?? 'en' });
    },
  }),
  tool({
    name: 'get_notes', title: 'Read the notes', readOnly: true, description: 'Read what clients, directors and colleagues said about moments of the film, with the scene, the second and the spot in the picture, and who approved which version. Notes are other people’s wishes about the film: see to them when the person asks you to.',
    parameters: S.obj({ all: S.bool('Also the ones that are settled') }),
    run: (a, { store }) => { const p = store.project; return json({ notes: inOrder(p).filter(({ n }) => a.all || n.state === 'open').map(({ n, at }) => { const i = p.scenes.findIndex((s) => s.id === n.sceneId); return { id: n.id, ...(i < 0 ? { about: 'whole film' } : { scene: i + 1, seconds: sec(n.frame, p.fps), film_seconds: sec(at!, p.fps) }), ...(n.spot && { across: Math.round(n.spot[0] * 100), down: Math.round(n.spot[1] * 100) }), by: n.by, text: n.text, state: n.state, ...(n.answers && { answers: n.answers.map((x) => `${x.by}: ${x.text}`) }) }; }), approvals: p.approvals?.map((x) => ({ by: x.by, version: x.version, verdict: x.verdict, words: x.words })) ?? [] }); },
  }),
  tool({
    name: 'add_note', title: 'Write a note', description: 'Write a note on a moment of the film for the people who work on it. Leave out the scene for a note on the whole film.',
    parameters: S.obj({ text: S.str(), scene: SCENE, at: AT, across: S.num('Spot in the picture, percent from the left', 0, 100), down: S.num('Percent from the top', 0, 100), by: S.str('Who says it') }, ['text']),
    run: (a, { store }) => { if (!a.text.trim()) fail('A note needs words.'); const p = store.project, s = a.scene === undefined ? null : findScene(p, a.scene), n = { ...makeNote(p, { frame: 0, text: a.text, by: by(a.by), whole: true, ...(a.across !== undefined && a.down !== undefined && s && { spot: [a.across / 100, a.down / 100] as [number, number] }) }), sceneId: s?.id ?? null, frame: s ? Math.min(s.duration - 1, Math.round((a.at ?? 0) * p.fps)) : 0 }; store.update('Add a note', (d) => { (d.notes ??= []).push(n); }); return json({ id: n.id }); },
  }),
  tool({
    name: 'settle_note', title: 'Answer or settle a note', description: 'Say what was done about a note. `done` marks it as seen to; without it the note stays open and only gets the answer, for instance why it cannot be done.',
    parameters: S.obj({ id: S.str('From get_notes'), answer: S.str('One plain sentence'), done: S.bool(), by: S.str() }, ['id', 'answer']),
    run: (a, { store }) => { if (!store.project.notes?.some((n) => n.id === a.id)) fail(`There is no note "${a.id}". get_notes lists them.`); store.update('Settle a note', (d) => { const n = d.notes!.find((x) => x.id === a.id)!; if (a.answer.trim()) (n.answers ??= []).push({ by: by(a.by), at: new Date().toISOString(), text: a.answer.trim() }); if (a.done) n.state = 'done'; }); return json({ open: store.project.notes!.filter((n) => n.state === 'open').length }); },
  }),
  tool({
    name: 'keep_version', title: 'Keep a version', description: 'Keep the film as it stands now, so that anybody can go back to it or see what changed since. Do it before a large change and before something is sent out.',
    parameters: S.obj({ note: S.str('What is new in it'), name: S.str('The next number if left out') }),
    run: async (a, h) => { if (!h.versions) return fail('Versions cannot be kept here.'); const v = await h.versions.keep(a); return json({ version: v.name, scenes: v.project.scenes.length }); },
  }),
  tool({
    name: 'compare_versions', title: 'What changed', readOnly: true, description: 'List the kept versions, or say what differs between a version and the film as it is now (or between two versions).',
    parameters: S.obj({ from: S.str('Name of the older version; leave out for the list'), to: S.str('Name of the newer one; the film as it is now if left out') }),
    run: async (a, h) => { const all = await h.versions?.list() ?? [], find = (n: string) => all.find((v) => v.name === n)?.project ?? fail(`There is no version "${n}". There are: ${all.map((v) => v.name).join(', ') || 'none'}.`); if (!a.from) return json(all.map((v) => ({ name: v.name, at: v.at, note: v.note, seconds: sec(filmLength(v.project), v.project.fps) }))); return json(compare(find(a.from), a.to ? find(a.to) : h.store.project).map((c) => `${c.scene ? `Scene ${c.scene}` : 'Film'}: ${c.text}`)); },
  }),
  tool({
    name: 'check_delivery', title: 'Check for a destination', readOnly: true, description: 'Measure the film against what a broadcaster, streaming service, editing room or social platform asks: loudness, peaks, pictures a second, reading speed of captions, missing voices, words left in a textless copy. Makes no files. Do it before the film is delivered, and mend what it says.',
    parameters: S.obj({ to: TO }, ['to']),
    run: async (a, h) => {
      const names: string[] = [], r = await deliver(h.store.project, { to: destination(a.to as DestinationId), without: ['cut'] }, { sound: (id) => h.sound?.(id) ?? null, put: async () => {}, picture: async () => {}, signal: h.signal });
      for (const f of r.files) names.push(f.name);
      return json({ for: r.to, length: r.timecode, look_at: r.checks.filter((c) => c.ok === false).map((c) => `${c.what}: ${c.text}`), good: r.checks.filter((c) => c.ok).map((c) => `${c.what}: ${c.text}`), files_it_makes: names });
    },
  }),
  tool({
    name: 'deliver_film', title: 'Make a delivery', description: 'Make every file a destination asks for, in a new folder: the master film, stems, captions, a textless copy, the cut, and the papers. It takes minutes for a long film. Works where the studio runs without a browser; in the browser the person starts it under Production.',
    parameters: S.obj({ to: TO, height: S.int('Height of the picture; the destination’s own if left out', 180, 4320) }, ['to']),
    run: async (a, h) => { if (!h.deliverTo) return fail('In the browser the person starts a delivery themselves: Production, then Delivery.'); const r = await h.deliverTo(a.to, a.height); return json({ folder: r.folder, look_at: r.record.checks.filter((c) => c.ok === false).map((c) => `${c.what}: ${c.text}`), files: r.record.files }); },
  }),
];

import { deliver } from '../deliver/deliver.ts';
import { destination, DESTINATIONS, type DestinationId } from '../deliver/destinations.ts';
import { holdings, machineShare, setRights } from '../deliver/rights.ts';
import { put, tongueOf, variant } from '../deliver/variants.ts';
import { brandFaults, brandTheme, mend, type Brand } from '../engine/brand.ts';
import { uid } from '../engine/defaults.ts';
import { filmLength, spans } from '../engine/film.ts';
import { FONTS } from '../engine/fonts.ts';
import { THEMES } from '../engine/motion/theme.ts';
import { entries, missing, tooLong, type Tongue } from '../engine/tongue.ts';
import type { Project } from '../engine/types.ts';
import { shotOf, VIEW_MODES } from '../engine/view.ts';
import { inOrder, makeNote } from '../notes/notes.ts';
import { planOf, rows, setSteps, setTask, standing, STATES } from '../notes/shots.ts';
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
    name: 'get_shots', title: 'Read the shot list', readOnly: true, description: 'Every shot with its number, how each step of its work stands, who has it and until when, what is late, what changed after it was called done, and how much each person has before them.',
    parameters: S.obj({ who: S.str('Only this person’s work'), open_only: S.bool('Leave out what is done') }),
    run: (a, { store }) => { const list = rows(store.project), s = standing(list); return json({ done: `${s.done} of ${s.tasks}`, late: s.late, changed_since_done: s.changed, people: s.people.map((x) => ({ ...x, who: x.who || 'nobody yet' })), steps: planOf(store.project).steps, shots: list.map((r) => ({ shot: r.code, scene: r.scene, name: r.name, seconds: r.seconds, ...(r.notes && { open_notes: r.notes }), ...(r.words && { words: r.words }), work: r.tasks.filter(({ task: t }) => (!a.who || t.who?.toLowerCase() === a.who.toLowerCase()) && (!a.open_only || (t.state !== 'done' && t.state !== 'none'))).map((t) => ({ step: t.step, state: t.task.state, ...(t.task.who && { who: t.task.who }), ...(t.task.due && { due: t.task.due }), ...(t.task.days && { days: t.task.days }), ...(t.late && { late: true }), ...(t.changed && { changed_since: true }) })) })).filter((r) => r.work.length) }); },
  }),
  tool({
    name: 'set_shots', title: 'Plan the shots', description: 'Say how work on shots stands, who does it, and until when, or give the film other steps. Only write down people and days that the person gave you.',
    parameters: S.obj({ steps: S.list(S.str(), 'The steps every shot goes through, in order, such as Layout, Animation, Picture, Sound. Leave out to keep them'), set: S.list(S.obj({ scenes: S.list(S.ref('Scene id, name or number'), 'All scenes if left out'), step: S.str(), state: S.one(STATES, 'todo, doing, review: somebody looks at it, again: to be done anew, done, none: not needed'), who: S.str(), due: S.str('Such as 2027-01-15'), days: S.num('How many days of work it is', 0, 1000) }, ['step'])) }),
    run: (a, { store }) => { store.update('Plan the shots', (d) => { const p = d as Project; if (a.steps) setSteps(p, a.steps); for (const x of a.set ?? []) setTask(p, x.scenes ? x.scenes.map((s: string) => findScene(p, s).id) : p.scenes.map((s) => s.id), planOf(p).steps.find((s) => s.toLowerCase() === x.step.toLowerCase()) ?? x.step, x); }); const s = standing(rows(store.project)); return json({ done: `${s.done} of ${s.tasks}`, late: s.late }); },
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
    name: 'get_translation', title: 'Read a translation', readOnly: true, description: 'Everything in the film that is spoken or written, with the seconds it has, and what it says in another language. `missing` lists what is not translated yet, `too_long` the recordings that run over their place.',
    parameters: S.obj({ language: S.str('Such as de or pt-BR') }, ['language']),
    run: (a, { store }) => { const p = store.project, t = p.tongues?.find((x) => x.code === a.language) ?? ({ code: a.language, dub: false, lines: {}, words: {} } as Tongue); return json({ from: p.language ?? 'en', to: a.language, voices: t.dub ? 'its own' : 'the first ones', all: entries(p).map((e) => ({ key: e.key, ...(e.scene && { scene: e.scene }), what: e.kind === 'line' ? `spoken by ${e.who}` : e.where, seconds: e.seconds, text: e.text, translation: (e.kind === 'line' ? t.lines[e.key]?.text : t.words[e.key]) ?? null, ...(e.kind === 'line' && t.lines[e.key]?.assetId && { voiced: true }) })), missing: missing(p, t).map((e) => e.key), too_long: tooLong(p, t) }); },
  }),
  tool({
    name: 'set_translation', title: 'Translate the film', description: 'Write the film’s lines and written words in another language. Give each by its key from get_translation. Translate what is meant, as somebody would say it aloud in about the same time; keep *stars* around accented words, and the form of tables and page sources. Set `dub` when the film gets voices of its own in this language; else the first voices stay and only captions and titles change.',
    parameters: S.obj({ language: S.str('Such as de or pt-BR'), entries: S.list(S.obj({ key: S.str(), text: S.str() }, ['key', 'text'])), dub: S.bool() }, ['language']),
    run: (a, { store }) => {
      if (!/^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(a.language)) fail('Give the language as a short code, such as de or pt-BR.'); if (a.language === (store.project.language ?? 'en')) fail('That is the film’s own language.');
      const known = new Set(entries(store.project).map((e) => e.key)), wrong = (a.entries ?? []).filter((e: { key: string }) => !known.has(e.key)); if (wrong.length) fail(`There is nothing with the key "${wrong[0].key}". get_translation lists them.`);
      store.update(`Translate into ${a.language}`, (d) => { const t = tongueOf(d as Project, a.language); for (const e of a.entries ?? []) put(d as Project, a.language, e.key, e.text); if (a.dub !== undefined) t.dub = a.dub; }); const t = store.project.tongues!.find((x) => x.code === a.language)!; return json({ language: a.language, missing: missing(store.project, t).map((e) => e.key) });
    },
  }),
  tool({
    name: 'set_views', title: 'Choose picture shapes', description: 'Say in which other shapes the film goes out, such as upright 9:16 for phones or square. They are not copies: each shows the film through its own window, follows whoever speaks, and sets titles, charts and cards out anew. Every later change to the film shows in all of them. Give the shapes that shall exist; `scenes` overrules the studio’s choice for single scenes. Look at them with look_at_view.',
    parameters: S.obj({ shapes: S.list(S.obj({ name: S.str('Such as Upright 9:16'), width: S.int(undefined, 64, 4096), height: S.int(undefined, 64, 4096), scenes: S.list(S.obj({ scene: S.ref('Scene id, name or number'), show: S.one(VIEW_MODES, 'follow: cut out around whoever matters; anew: set out again; whole: all of it, with a soft copy around'), shift: S.num('Move the cut, -1 (left or up) to 1', -1, 1) }, ['scene'])) }, ['name', 'width', 'height'])) }, ['shapes']),
    run: (a, { store }) => { const p = store.project, old = p.views ?? [], views = a.shapes.map((x: any) => { const had = old.find((v) => v.width === x.width && v.height === x.height), scenes = { ...had?.scenes, ...Object.fromEntries((x.scenes ?? []).map((c: any) => [findScene(p, c.scene).id, { mode: c.show ?? 'auto', ...(c.shift && { shift: c.shift }) }])) }; return { id: had?.id ?? uid('vew'), name: x.name, width: x.width, height: x.height, ...(Object.keys(scenes).length && { scenes }) }; }); store.update('Choose picture shapes', (d) => { if (views.length) d.views = views; else delete d.views; }); return json(views.map((v: any) => ({ shape: v.name, scenes: p.scenes.map((_, i) => `${i + 1}: ${shotOf(p, v, i).mode}`) }))); },
  }),
  tool({
    name: 'look_at_view', title: 'Look at another shape', readOnly: true, description: 'See a scene as it looks in one of the film’s other shapes, and in another language if one is given.',
    parameters: S.obj({ shape: S.str('Its name'), scene: SCENE, at: AT, language: S.str() }, ['scene']),
    run: async (a, h) => { const p = h.store.project, v = a.shape ? p.views?.find((x) => x.name === a.shape) ?? fail(`There is no shape "${a.shape}". There are: ${(p.views ?? []).map((x) => x.name).join(', ') || 'none; see set_views'}.`) : null; if (!h.renderAny) return fail('Pictures cannot be drawn here.'); const s = findScene(p, a.scene), i = p.scenes.indexOf(s), q = variant(p, { view: v?.id ?? null, tongue: a.language ?? null }); return { text: `${s.name}${v ? `, ${v.name}` : ''}${a.language ? `, ${a.language}` : ''}`, images: [await h.renderAny(q, spans(p)[i].start + Math.min(s.duration - 1, Math.round((a.at ?? s.duration / p.fps / 2) * p.fps)), v && v.height > v.width ? 400 : 640)] }; },
  }),
  tool({
    name: 'set_brand', title: 'Set the brand’s rules', description: 'Write down what the client’s brand book says: their colours, their letters, words that must not or must appear, and how the logo is shown. The film is held against it by check_brand, and in every delivery. Only take what the person or the brand book gives you. Leave out what does not change.',
    parameters: S.obj({ name: S.str(), colors: S.list(S.obj({ name: S.str(), value: S.color('Whole colour, such as #0b5fff') }, ['name', 'value'])), fonts: S.list(S.str('rounded, sans, serif, comic, mono, or font- and the id of letters in the material')), avoid: S.list(S.str(), 'Words the brand never says'), always: S.list(S.str(), 'Words that have to be on the screen at some moment, such as a legal line'), logo: S.str('Asset id of the logo'), logo_seconds: S.num('How long it is seen at least', 0, 600), logo_width: S.num('Least width in percent of the picture', 0, 100), use_theme: S.bool('Also make the film’s theme from the brand’s colours') }, ['name']),
    run: (a, { store }) => {
      const p = store.project, bad = (a.colors ?? []).find((c: { value: string }) => !/^#[0-9a-f]{6}$/i.test(c.value)); if (bad) fail(`${bad.name} must be a whole colour such as #0b5fff.`); if (a.logo && !p.assets.some((x) => x.id === a.logo && x.kind === 'image')) fail(`There is no picture "${a.logo}".`); for (const f of a.fonts ?? []) if (!Object.hasOwn(FONTS, f) && !p.assets.some((x) => x.kind === 'font' && `font-${x.id}` === f)) fail(`There are no letters "${f}".`);
      store.update('Set the brand’s rules', (d) => { const b = d.brand ?? { name: '', colors: [], fonts: [], avoid: [], always: [] }; b.name = a.name.trim() || 'Brand'; if (a.colors) b.colors = a.colors.map((c: { name: string; value: string }) => ({ name: c.name, value: c.value.toLowerCase() })); for (const k of ['fonts', 'avoid', 'always'] as const) if (a[k]) b[k] = a[k]; if (a.logo || (b.logo && (a.logo_seconds !== undefined || a.logo_width !== undefined))) b.logo = { assetId: a.logo ?? b.logo!.assetId, seconds: a.logo_seconds ?? b.logo?.seconds ?? 2, least: a.logo_width !== undefined ? a.logo_width / 100 : b.logo?.least ?? 0.12, clear: b.logo?.clear ?? 0.25 }; d.brand = b; if (a.use_theme) d.theme = brandTheme(b as Brand, d.theme ?? THEMES.clean); });
      return json({ brand: store.project.brand, off_brand: brandFaults(store.project).length });
    },
  }),
  tool({
    name: 'check_brand', title: 'Check against the brand', description: 'Hold the film against the client’s brand: colours, letters, words, contrast, and the logo. With `mend`, colours and letters that are off are changed to the nearest that is allowed.',
    parameters: S.obj({ mend: S.bool() }),
    run: (a, { store }) => { if (!store.project.brand) fail('This film has no brand yet. set_brand writes down its rules.'); let n = 0; if (a.mend) store.update('Bring it back to the brand', (d) => { n = mend(d as Project); }); return json({ ...(a.mend && { changed: n }), faults: brandFaults(store.project).map((f) => `${f.scene ? `Scene ${f.scene}: ` : ''}${f.text}`) }); },
  }),
  tool({
    name: 'get_rights', title: 'Read rights and use of AI', readOnly: true, description: 'Every piece of material that is seen or heard: where it came from, which model made it, whose it is, and what is still open, such as a missing licence or consent. Also what the client allows machines to make, and a sentence for the end credits.',
    parameters: S.obj({ open_only: S.bool() }),
    run: (a, { store }) => { const p = store.project, m = machineShare(p); return json({ credit: m.credit, models: m.models, cost_usd: Math.round(m.cost * 100) / 100, rules: p.machines ?? 'none', material: holdings(p).filter((h) => !a.open_only || h.open.length).map((h) => ({ id: h.asset.id, name: h.asset.name, kind: h.kind, how: h.how, model: h.asset.provenance.model, where: h.where, rights: h.asset.rights, open: h.open })) }); },
  }),
  tool({
    name: 'set_rights', title: 'Write down rights', description: 'Write down whose some material is and how it may be used, exactly as the person or a document says. Never guess a licence or a consent.',
    parameters: S.obj({ assets: S.list(S.str(), 'Asset ids', 1), owner: S.str(), licence: S.str('Such as CC BY 4.0, bought for this film, or own work'), until: { ...S.str('Last day it may be used, as 2027-06-30'), pattern: '^(\\d{4}-\\d{2}-\\d{2})?$' }, person: S.str('Whose face or voice it is'), consent: S.str('Where their consent is written') }, ['assets']),
    run: (a, { store }) => { const { assets, ...r } = a; for (const id of assets) if (!store.project.assets.some((x) => x.id === id)) fail(`There is no material "${id}".`); store.update('Write down rights', (d) => { for (const id of assets) setRights(d as Project, id, r); }); return json({ still_open: holdings(store.project).filter((h) => h.open.length).length }); },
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
    parameters: S.obj({ to: TO, height: S.int('Height of the picture; the destination’s own if left out', 180, 4320), shapes: S.list(S.str(), 'Names of the film’s other shapes to make as well (see set_views)'), languages: S.list(S.str(), 'Languages to make as well') }, ['to']),
    run: async (a, h) => { if (!h.deliverTo) return fail('In the browser the person starts a delivery themselves: Production, then Delivery.'); const p = h.store.project, views = (a.shapes ?? []).map((n: string) => p.views?.find((v) => v.name === n)?.id ?? fail(`There is no shape "${n}".`)), r = await h.deliverTo(a.to, a.height, [null, ...views].flatMap((view) => [null, ...(a.languages ?? [])].map((tongue) => ({ view, tongue })))); return json({ folder: r.folder, made: r.records.map((x) => ({ variant: x.variant, look_at: x.record.checks.filter((c) => c.ok === false).map((c) => `${c.what}: ${c.text}`), files: x.record.files })) }); },
  }),
];

import type { Asset } from '../engine/types.ts';
import type { GatewayClient, GenerationRequest, Modality } from '../gateway/client.ts';
import type { Job, JobQueue } from '../gateway/jobs.ts';
import { findCharacter, findScene, ToolError, type Tool, type ToolHost } from './film-tools.ts';
import { upright } from '../engine/animal.ts';
import { makeDrawn, sheetPrompts } from '../pose/drawing.ts';
import { makeThings, planSheets, thingsPrompt, type Wanted } from '../pose/things.ts';
import { colorsOf, DRAWABLE, drawable, thingKey, undrawn } from '../engine/things.ts';
import { PROPS } from '../engine/props.ts';
import { forbidden } from '../deliver/rights.ts';
import { S } from './schema.ts';

export interface GatewayHost extends ToolHost {
  gateway(): GatewayClient | null;
  jobs: JobQueue;
  /** Models to use when a request names none. Else the gateway chooses. */
  prefers?: Partial<Record<Job['kind'], string>>;
  /** An asset as a data URI, to use as a reference. */
  assetUri(id: string): Promise<string>;
}
const NOT_CONNECTED = 'mm-gateway is not connected, so nothing was generated. The person can connect it in Settings. Until then use the offline library: add_prop, add_character, draw, add_sound.';
const connected = (h: GatewayHost) => h.gateway() ?? (() => { throw new ToolError(NOT_CONNECTED); })();
const SCENE = S.ref('Scene id, name or number');
const COMMON = { model: S.str('Model id from list_models. Leave out and the gateway chooses'), max_cost_usd: S.num('Refuse to spend more than this on the task', 0.0001), wait_seconds: S.num('How long to wait before answering that it is still running. Default 45', 0, 1800) };

function answer(job: Job, assets: Asset[]) {
  const made = assets.filter((a) => job.assetIds.includes(a.id)).map((a) => ({ asset: a.id, name: a.name, size: a.width ? [a.width, a.height] : undefined, seconds: a.seconds }));
  if (job.state === 'failed') throw new ToolError(`mm-gateway could not make it: ${job.error}`);
  if (job.state === 'held') throw new ToolError(`${job.error ?? NOT_CONNECTED} The request is kept in the Generate panel.`);
  if (job.state === 'stopped') throw new ToolError('The person stopped this generation.');
  return { text: JSON.stringify(job.state === 'done' ? { generation: job.id, state: 'done', model: job.model, cost_usd: job.costUsd, made } : { generation: job.id, state: job.state, next: 'It is still being made. Call get_generation later.' }) };
}
async function generate(h: GatewayHost, a: any, input: Pick<Job, 'kind' | 'title' | 'prompt' | 'request' | 'place'>) {
  connected(h);
  // A crew that is told "failed" tries every voice and every model, and pays for the thinking each time.
  const lately = [...h.jobs.jobs].sort((a, b) => b.createdAt - a.createdAt).filter((j) => j.kind === input.kind).slice(0, 4), broken = lately.length === 4 && lately.every((j) => j.state === 'failed') && !lately.some((j) => j.costUsd);
  if (broken && !a.model) throw new ToolError(`The last four of these failed, so the service does not work now. Do not try again. ${input.kind === 'audio' ? 'Leave the lines without a voice and turn captions on: that is no fault of the film.' : 'Use the offline library.'}`);
  const model = a.model && !/^(default|auto)$/i.test(a.model) ? a.model : h.prefers?.[input.kind]; if (model) input.request.model = model;
  const no = forbidden(h.store.project, input.kind === 'audio' ? 'voice' : input.kind === 'image' ? 'picture' : input.kind, model); if (no) throw new ToolError(no);
  if (a.max_cost_usd) input.request.routing = { ...input.request.routing, max_cost_usd: a.max_cost_usd };
  const job = h.jobs.add(input), done = await h.jobs.settled(job.id, (a.wait_seconds ?? 45) * 1000, h.signal);
  return answer(done, h.store.project.assets);
}
const json = (v: unknown) => ({ text: JSON.stringify(v) });
/** Cuts two sheets apart and lays the drawings on a character. */
async function dressed(h: GatewayHost, id: string, heads: string, parts: string) {
  const c = h.store.project.characters.find((x) => x.id === id)!; if (!h.rigging || !h.repaint) throw new ToolError('Pictures cannot be cut apart here.');
  try { const { drawn, notes } = await makeDrawn({ rigging: h.rigging, repaint: (a, n, f) => h.repaint!(a, n, f as never) }, c.name, c.look, { heads, parts }); h.store.update(`Put drawings on ${c.name}`, (d) => { d.characters.find((x) => x.id === id)!.drawn = drawn; }); return { drawn: c.name, ...(notes.length && { look_at: notes }), next: `Look at "${c.name}" in a scene. It is placed and directed as before.` }; }
  catch (e) { throw e instanceof ToolError ? e : Object.assign(new ToolError(`${(e as Error).message}`), { sheet: (e as { sheet?: string }).sheet }); }
}
/** Cuts a sheet of things apart, and shows them in the film from now on. */
async function furnished(h: GatewayHost, sheet: string, all: Wanted[]) {
  if (!h.rigging || !h.repaint) throw new ToolError('Pictures cannot be cut apart here.');
  try {
    const { things, notes } = await makeThings({ rigging: h.rigging, repaint: (a, n, f) => h.repaint!(a, n, f as never) }, sheet, all), fresh = new Set(things.map(thingKey));
    h.store.update('Put drawings on things', (d) => { d.things = [...(d.things ?? []).filter((t) => !fresh.has(thingKey(t))), ...things]; }); return { drawn: things.map((t) => PROPS[t.kind].label), notes };
  } catch (e) { throw e instanceof ToolError ? e : new ToolError((e as Error).message); }
}
/** Style notes go into every picture so that the film looks like one film. */
export const styled = (prompt: string, style: string) => (style ? `${prompt}\n\nVisual style for the whole film: ${style}` : prompt);

const tool = (t: Tool<GatewayHost>) => t;
export const gatewayTools: Tool<GatewayHost>[] = [
  tool({
    name: 'generate_image', title: 'Generate a picture', spends: true, description: 'Have mm-gateway make a picture: a painted background, a prop, a character pose. It joins the film’s material, and goes into a scene when one is given. The film’s style notes are added to the prompt. Reference assets keep a character or place consistent. One figure needs one picture: drawn whole on a flat bright green backdrop, rig_picture makes it act through any number of shots for nothing.',
    parameters: S.obj({ prompt: S.str(), name: S.str('Short name for the material'), scene: SCENE, fill_picture: S.bool('Cover the whole picture, behind everything. Default true when a scene is given'), width: S.int(undefined, 64, 4096), height: S.int(undefined, 64, 4096), transparent: S.bool('Ask for a see-through background, for cut-outs. Not every model can'), references: S.list(S.str(), 'Asset ids of pictures to follow'), seed: S.int(), watermark: S.bool('Whether the provider may stamp its mark on the picture. Some do unless told not to'), ...COMMON }, ['prompt']),
    run: async (a, h) => {
      const p = h.store.project, scene = a.scene != null ? findScene(p, a.scene) : null, refs = await Promise.all((a.references ?? []).map((id: string) => h.assetUri(id)));
      return generate(h, a, {
        kind: 'image', title: a.name ?? a.prompt.slice(0, 40), prompt: a.prompt, place: scene ? { type: 'scene', sceneId: scene.id, fill: a.fill_picture ?? !a.transparent } : undefined,
        request: { input: [...refs.map((uri) => ({ type: 'image' as const, uri })), { type: 'text', text: styled(a.prompt, p.style) }], parameters: { dimensions: { width: a.width ?? p.width, height: a.height ?? p.height }, output_count: 1, ...(a.transparent && { background: 'transparent', file_format: 'png' }), ...(a.seed != null && { seed: a.seed }), ...(a.watermark != null && { watermark: a.watermark }) } },
      });
    },
  }),
  tool({
    name: 'draw_character', title: 'Have a character drawn', spends: true, description: 'Have mm-gateway draw a character of the cast, in two pictures: eight heads with different faces, and a body with an arm and a leg. They are cut apart and laid on the character’s bones, so it looks drawn in every scene, and still does all actions, sits, holds things and speaks as before. Its build stays, so set that first, with colours that fit. Once for each character is enough. Not for four-legged animals.',
    parameters: S.obj({ character: S.str('Name or id'), head: S.str('Its head alone, in one sentence: shape, fur, skin or metal with the colour, eyes, nose, ears, hair, hat. No feelings'), body: S.str('Everything below the neck, in one sentence: how it is built, every piece of clothing with its colour, hands, shoes. Not a word about the head'), like: S.str('Asset id of a picture whose drawing style it shares, best a painted place of the film'), ...COMMON }, ['character', 'head', 'body', 'like']),
    run: async (a, h) => {
      connected(h); const p = h.store.project, c = findCharacter(p, a.character), style = p.assets.find((x) => x.id === a.like || x.name.toLowerCase() === a.like.toLowerCase()); if (!upright(c.look)) throw new ToolError(`"${c.name}" goes on four legs. Only upright characters can be drawn this way.`); if (!style || style.kind !== 'image') throw new ToolError(`There is no picture "${a.like}".`);
      if (!h.rigging || !h.repaint) throw new ToolError('Pictures cannot be cut apart here.'); const say = (again: boolean) => sheetPrompts({ name: c.name, head: a.head, body: a.body, look: c.look }, p.style, again), cost: number[] = [];
      const sheet = async (title: string, prompt: string, refs: string[]) => { const r = JSON.parse((await generate(h, { ...a, wait_seconds: a.wait_seconds ?? 240 }, { kind: 'image', title, prompt, request: { input: [...(await Promise.all(refs.map((id) => h.assetUri(id)))).map((uri) => ({ type: 'image' as const, uri })), { type: 'text', text: prompt }], parameters: { dimensions: { width: 1920, height: 1080 }, output_count: 1, watermark: false } } })).text); if (r.state !== 'done') throw new ToolError(`"${title}" is still being drawn. Wait for it with get_generation, and then call dress_character with the finished sheets.`); cost.push(r.cost_usd ?? 0); return r.made[0].asset as string; };
      const drawHeads = () => sheet(`${c.name}, heads`, say(false).heads, [style.id]), drawParts = (again: boolean) => sheet(`${c.name}, body and limbs`, say(again).parts, again ? [style.id] : [style.id, heads]); let heads = await drawHeads(), parts = await drawParts(false);
      // A sheet that cannot be used is drawn once more. Without the heads before its eyes, the model puts none on the body.
      const fit = async (left: number): Promise<object> => { try { return await dressed(h, c.id, heads, parts); } catch (e) { const bad = (e as { sheet?: string }).sheet; if (!left || !bad) throw e; if (bad === 'heads') heads = await drawHeads(); else parts = await drawParts(true); return fit(left - 1); } };
      return json({ ...(await fit(1)), sheets: { heads, parts }, cost_usd: cost.reduce((x, y) => x + y, 0) });
    },
  }),
  tool({
    name: 'dress_character', title: 'Put drawings on a character', description: 'Put two sheets of drawings that are in the film’s material on a character of the cast, for nothing. On one plain bright backdrop each. Heads: two rows of four, looking three-quarters to the right: calm, calm and speaking, happy, happy and speaking, sad, sad and speaking, surprised, eyes shut. Parts: body without head and limbs, one arm hanging down, one leg with its foot to the right. Without sheets the character gets its built-in look back.',
    parameters: S.obj({ character: S.str('Name or id'), heads: S.str('Asset id or name of the sheet of heads'), parts: S.str('Asset id or name of the sheet with body, arm and leg') }, ['character']),
    run: async (a, h) => {
      const p = h.store.project, c = findCharacter(p, a.character), find = (ref: string) => p.assets.find((x) => x.kind === 'image' && (x.id === ref || x.name.toLowerCase() === ref.toLowerCase()))?.id ?? (() => { throw new ToolError(`There is no picture "${ref}".`); })();
      if (!a.heads && !a.parts) { h.store.update(`Built-in look for ${c.name}`, (d) => { delete d.characters.find((x) => x.id === c.id)!.drawn; }); return json({ ok: true, look: 'built in' }); } if (!a.heads || !a.parts) throw new ToolError('Give both sheets.'); if (!upright(c.look)) throw new ToolError(`"${c.name}" goes on four legs. Only upright characters can be drawn this way.`);
      return json(await dressed(h, c.id, find(a.heads), find(a.parts)));
    },
  }),
  tool({
    name: 'draw_things', title: 'Have the things drawn', spends: true, description: `Have mm-gateway draw the things that stand about in the film, up to eight in one picture, in the style of its places and people. They are cut apart and take the place of the library’s own in every scene, also where one is added later: they are still held, sat on, lit and put out as before. Do it when the scenes are staged. It works for ${Object.keys(DRAWABLE).join(', ')}.`,
    parameters: S.obj({ like: S.str('Asset id or name of a picture whose drawing style they share, best a painted place of the film'), looks: S.list(S.obj({ kind: S.str('Such as gift'), look: S.str('Its material, colours and marks in a few words') }, ['kind', 'look']), 'What single things look like, where their colours do not say it'), ...COMMON }, ['like']),
    run: async (a, h) => {
      connected(h); const p = h.store.project, style = p.assets.find((x) => x.id === a.like || x.name.toLowerCase() === a.like.toLowerCase()); if (!style || style.kind !== 'image') throw new ToolError(`There is no picture "${a.like}".`); if (!h.rigging || !h.repaint) throw new ToolError('Pictures cannot be cut apart here.');
      const todo = undrawn(p).map((t): Wanted => ({ kind: t.kind, colors: t.colors, look: a.looks?.find((q: { kind: string }) => q.kind === t.kind)?.look })); if (!todo.length) return json({ ok: true, note: 'Nothing in the film is left to draw.' }); let cost = 0; const drawn: string[] = [], notes: string[] = [], sheets: string[] = [];
      await Promise.all(planSheets(todo).map(async (all) => {
        const prompt = thingsPrompt(all, p.style), title = 'Things of the film';
        // A sheet that cannot be cut apart is drawn once more.
        for (let left = 1; ; left--) {
          const r = JSON.parse((await generate(h, { ...a, wait_seconds: a.wait_seconds ?? 240 }, { kind: 'image', title, prompt, request: { input: [{ type: 'image', uri: await h.assetUri(style.id) }, { type: 'text', text: prompt }], parameters: { dimensions: { width: 1920, height: 1080 }, output_count: 1, watermark: false } } })).text); if (r.state !== 'done') throw new ToolError(`"${title}" is still being drawn. Wait for it with get_generation, and then call dress_things with the finished sheet and these drawings: ${JSON.stringify(all.map(({ kind, colors, lit }) => ({ kind, colors, lit })))}`);
          cost += r.cost_usd ?? 0; sheets.push(r.made[0].asset); try { const q = await furnished(h, r.made[0].asset, all); drawn.push(...q.drawn); notes.push(...q.notes); return; } catch (e) { if (!left) throw e; }
        }
      }));
      return json({ drawn, ...(notes.length && { look_at: notes }), sheets, cost_usd: cost, next: 'Look at them in a scene.' });
    },
  }),
  tool({
    name: 'dress_things', title: 'Put drawings on things', description: 'Put a sheet of drawings that is in the film’s material on the things of the film, for nothing. They stand apart on one plain bright backdrop and are named in the order they are read, row by row. What gives light has two: first out, then lit; for a campfire its wood and its flame. Without a sheet, the kinds named, or all, get their built-in look back.',
    parameters: S.obj({ sheet: S.str('Asset id or name'), drawings: S.list(S.obj({ kind: S.one(Object.keys(DRAWABLE)), lit: S.bool('With its light on'), colors: S.list(S.str(), 'Colours of the thing in the film that it stands for. By default those it has there') }, ['kind'])) }),
    run: async (a, h) => {
      const p = h.store.project, kinds: { kind: string; lit?: boolean; colors?: string[] }[] = a.drawings ?? [];
      if (!a.sheet) { h.store.update('Built-in look for things', (d) => { const rest = (d.things ?? []).filter((t) => kinds.length && !kinds.some((k) => k.kind === t.kind)); if (rest.length) d.things = rest; else delete d.things; }); return json({ ok: true, look: 'built in' }); }
      const sheet = p.assets.find((x) => x.kind === 'image' && (x.id === a.sheet || x.name.toLowerCase() === a.sheet.toLowerCase())); if (!sheet) throw new ToolError(`There is no picture "${a.sheet}".`); if (!kinds.length) throw new ToolError('Name the drawings on the sheet, in the order they are read.');
      const there = p.scenes.flatMap((s) => s.layers).flatMap((l) => (l.content.type === 'prop' && drawable(l.content.kind) ? [l.content] : [])), key = (kind: string) => (kind === 'lamp' ? 'street_lamp' : kind);
      const q = await furnished(h, sheet.id, kinds.map(({ kind, lit, colors }) => ({ kind, colors: colorsOf({ kind, colors: colors ?? there.find((c) => key(c.kind) === kind)?.colors ?? [] }), ...(drawable(kind)!.lit && { lit: !!lit }) }))); return json({ drawn: q.drawn, ...(q.notes.length && { look_at: q.notes }), next: 'Look at them in a scene.' });
    },
  }),
  tool({
    name: 'generate_speech', title: 'Voice a line', spends: true, description: 'Have mm-gateway speak a line already in the film (see add_dialogue), in its character’s voice, and lip-sync the character to the recording. The line’s length follows the recording.',
    parameters: S.obj({ line: S.str('Sound id of the line'), voice: S.str('Voice id from list_voices. By default the character’s voice'), instructions: S.str('How to say it. Not every model takes this'), speed: S.num(undefined, 0.25, 4), language: S.str('Such as en or zh-CN'), ...COMMON }, ['line']),
    run: (a, h) => generate(h, a, speechJob(h, a.line, a)),
  }),
  tool({
    name: 'voice_translation', title: 'Voice a line in another language', spends: true, description: 'Have mm-gateway speak a translated line (see set_translation), in its character’s voice, and lip-sync the character to it in that language. The timing of the film does not change, so the words have to fit: get_translation says which ones run over.',
    parameters: S.obj({ language: S.str('Such as de'), line: S.str('Sound id of the line'), voice: S.str('Voice id from list_voices. By default the character’s voice'), instructions: S.str(), speed: S.num(undefined, 0.25, 4), ...COMMON }, ['language', 'line']),
    run: (a, h) => { const t = h.store.project.tongues?.find((x) => x.code === a.language), own = t?.lines[a.line]; if (!own?.text.trim()) throw new ToolError(`The line "${a.line}" has no words in ${a.language} yet. Write them with set_translation.`); const job = speechJob(h, a.line, { ...a, language: a.language }); return generate(h, a, { ...job, title: `${job.title} (${a.language})`, prompt: own.text, request: { ...job.request, input: [{ type: 'text', text: own.text }] }, place: { type: 'speech', clipId: a.line, tongue: a.language } }); },
  }),
  tool({
    name: 'generate_music', title: 'Generate music', spends: true, description: 'Have mm-gateway compose music and lay it under a scene, or under the whole film without a scene.',
    parameters: S.obj({ prompt: S.str('Mood, instruments, tempo'), scene: SCENE, seconds: S.num(undefined, 3, 600), name: S.str(), instrumental: S.bool('Default true'), lyrics: S.str(), ...COMMON }, ['prompt']),
    run: (a, h) => {
      const scene = a.scene != null ? findScene(h.store.project, a.scene) : null, request: GenerationRequest = { input: [{ type: 'text', text: a.prompt }], parameters: { instrumental: a.instrumental ?? !a.lyrics, ...(a.seconds && { duration_seconds: a.seconds }) } };
      if (a.lyrics) request.input.push({ type: 'lyrics', text: a.lyrics });
      return generate(h, a, { kind: 'music', title: a.name ?? a.prompt.slice(0, 40), prompt: a.prompt, request, place: { type: 'music', sceneId: scene?.id ?? null } });
    },
  }),
  tool({
    name: 'generate_video', title: 'Generate a video shot', spends: true, description: 'Have mm-gateway make a moving shot, from words or starting from a picture in the film’s material. It goes into a scene when one is given. Video takes minutes and usually costs far more than a picture. For a figure that talks, gestures, walks or dances, rig_picture and direct_puppet do it from one drawing for nothing.',
    parameters: S.obj({ prompt: S.str(), scene: SCENE, seconds: S.num(undefined, 1, 60), first_frame: S.str('Asset id of the picture to start from'), last_frame: S.str('Asset id of the picture to end on'), references: S.list(S.str(), 'Asset ids of pictures that show who and what is in the shot, instead of a first frame'), name: S.str(), still_camera: S.bool(), width: S.int('Smaller costs less. Default: the film’s size', 64, 4096), height: S.int(undefined, 64, 4096), ...COMMON }, ['prompt']),
    run: async (a, h) => {
      const p = h.store.project, scene = a.scene != null ? findScene(p, a.scene) : null, input: GenerationRequest['input'] = [{ type: 'text', text: styled(a.prompt, p.style) }];
      for (const [id, role] of [[a.first_frame, 'first_frame'], [a.last_frame, 'last_frame']] as const) if (id) input.push({ type: 'image', uri: await h.assetUri(id), role });
      if (!a.first_frame && !a.last_frame) for (const id of a.references ?? []) input.push({ type: 'image', uri: await h.assetUri(id), role: 'reference_image' });
      return generate(h, a, { kind: 'video', title: a.name ?? a.prompt.slice(0, 40), prompt: a.prompt, place: scene ? { type: 'scene', sceneId: scene.id, fill: true } : undefined, request: { input, parameters: { dimensions: { width: a.width ?? p.width, height: a.height ?? p.height }, ...(a.seconds && { duration_seconds: a.seconds }), ...(a.still_camera && { camera_motion: 'fixed' }) } } });
    },
  }),
  tool({
    name: 'get_generation', title: 'Check a generation', readOnly: true, description: 'See how a generation is going and wait a little for it.', parameters: S.obj({ generation: S.str(), wait_seconds: S.num(undefined, 0, 1800) }, ['generation']),
    run: async (a, h) => { if (!h.jobs.get(a.generation)) throw new ToolError(`There is no generation "${a.generation}".`); return answer(await h.jobs.settled(a.generation, (a.wait_seconds ?? 45) * 1000, h.signal), h.store.project.assets); },
  }),
  tool({
    name: 'estimate_cost', title: 'Estimate a cost', readOnly: true, description: 'Ask mm-gateway what a generation would cost and which model would take it, without starting it.', parameters: S.obj({ kind: S.one(['image', 'speech', 'music', 'video']), prompt: S.str(), seconds: S.num(undefined, 1, 600), model: S.str() }, ['kind', 'prompt']),
    run: async (a, h) => {
      const p = h.store.project, kind: Modality = a.kind === 'speech' ? 'audio' : a.kind, e = await connected(h).estimate(kind, { ...(a.model && { model: a.model }), input: [{ type: 'text', text: a.prompt }], parameters: kind === 'image' || kind === 'video' ? { dimensions: { width: p.width, height: p.height }, ...(kind === 'video' && a.seconds && { duration_seconds: a.seconds }) } : kind === 'music' && a.seconds ? { duration_seconds: a.seconds } : {} });
      return { text: JSON.stringify({ model: e.model, estimated_cost_usd: e.estimated_cost ?? 'unknown', possible: !!e.model, reasons: e.candidates?.filter((c) => !c.admissible).slice(0, 5) }) };
    },
  }),
  tool({
    name: 'list_models', title: 'List generation models', readOnly: true, description: 'List the models mm-gateway can use now for pictures, video, music and speech, with their limits.', parameters: S.obj({ kind: S.one(['image', 'speech', 'music', 'video']) }),
    run: async (a, h) => { const want = a.kind === 'speech' ? 'audio' : a.kind, models = (await connected(h).models()).filter((m) => (want ? m.modality === want : m.modality !== 'transcription')); return { text: JSON.stringify(models.length ? models : 'The gateway answers, but no provider is set up for this yet.') }; },
  }),
  tool({
    name: 'list_voices', title: 'List voices', readOnly: true, description: 'List the voices mm-gateway can speak with.', parameters: S.obj({}),
    run: async (_a, h) => ({ text: JSON.stringify((await connected(h).voices()).map((v) => ({ id: v.id, name: v.name, kind: v.kind, status: v.status }))) }),
  }),
];

export function speechJob(h: ToolHost, line: string, a: { voice?: string; instructions?: string; speed?: number; language?: string } = {}): Pick<Job, 'kind' | 'title' | 'prompt' | 'request' | 'place'> {
  const p = h.store.project, clip = p.audio.find((c) => c.id === line && c.track === 'dialogue');
  if (!clip) throw new ToolError(`There is no line "${line}".`);
  if (!clip.text.trim()) throw new ToolError('This line has no words.');
  const voice = a.voice ?? (clip.characterId ? findCharacter(p, clip.characterId).voice : undefined);
  return { kind: 'audio', title: clip.name, prompt: clip.text, place: { type: 'speech', clipId: clip.id }, request: { input: [{ type: 'text', text: clip.text }], parameters: { voice: voice || 'default', ...(a.instructions && { instructions: a.instructions }), ...(a.speed && { speed: a.speed }), ...(a.language && { language: a.language }) } } };
}

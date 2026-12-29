/**
 * Lets the AI crew make a film from a few sentences, with a real model, and writes down every step.
 *   node films/crew.ts --idea "..." --seconds 12 --budget 0.2 --out crew.2dfilm
 *   node films/crew.ts --from crew.2dfilm --ask "Let the boat come closer" --budget 0.1 --out crew.2dfilm
 *   node films/crew.ts --from crew.2dfilm --go-on --idea "..." --budget 1 --out crew.2dfilm    where a crew had to stop, with what is left to do
 * After --minutes it stops and keeps what is made.
 * With --voices it speaks its lines through mm-gateway at MM_GATEWAY_URL, with MM_GATEWAY_KEY. With --paint a picture model there paints the places,
 * and with --draw it draws the characters and things too. --sheets only has characters drawn, and --things only things; neither asks a language model.
 * Needs LLM_BASE_URL, LLM_MODEL and LLM_API_KEY. It costs money, and stops before the budget is reached: what is made by then is kept.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { connect } from '../src/agents/models.ts';
import { Team } from '../src/agents/team.ts';
import { packFilm } from '../src/storage/package.ts';
import { allTools } from '../src/tools/registry.ts';
import { Headless } from '../server/headless.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), env = process.env;
const budget = Number(value('budget') ?? 0.1), out = value('out') ?? 'crew.2dfilm';
/** Dollars for a million tokens: new words, words that the service has just read, and words it writes. */
const into = Number(env.LLM_PRICE_IN || 2), again = Number(env.LLM_PRICE_AGAIN || into / 5), writes = Number(env.LLM_PRICE_OUT || 6);

const brain = await connect({ brain: 'local', baseUrl: env.LLM_BASE_URL ?? '', key: env.LLM_API_KEY ?? '', model: env.LLM_MODEL ?? '', images: true });
brain.model.cost = { input: into, output: writes, cacheRead: again, cacheWrite: into }; brain.model.maxTokens = 6000;
let spent = 0, held = 0, asked = 0, lines = 0, told = { input: 0, again: 0, output: 0 };
const plain = brain.stream;
brain.stream = async (model, context, options) => {
  // The longest answer and everything that is sent, at the full price: this much has to be left.
  const most = ((JSON.stringify(context, (k, v) => (k === 'data' ? '' : v)).length / 3) * into + 6000 * writes) / 1e6;
  if (spent + held + most > budget) throw new Error('The budget is used up.');
  held += most; const t = Date.now(); let stream;
  try { stream = await plain(model, context, { ...options, maxTokens: 6000 }); } catch (e) { held -= most; throw e; }
  void stream.result().then((m) => {
    const u = m.usage, cost = u?.cost?.total || most / 2; spent += cost; asked++; if (u) { told.input += u.input; told.again += u.cacheRead; told.output += u.output; }
    const words = m.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text).join(' ').replace(/\s+/g, ' ').trim();
    console.log(`[${((Date.now() - t) / 1000).toFixed(0)} s, ${u?.input ?? '?'} new + ${u?.cacheRead ?? '?'} again -> ${u?.output ?? '?'}, $${spent.toFixed(3)}]${words ? ` ${words.slice(0, 700)}` : ''}`);
    for (const c of m.content) if (c.type === 'toolCall') console.log(`    ${c.name} ${JSON.stringify(c.arguments).slice(0, 900)}`);
    if (m.stopReason === 'error') console.log(`    ! ${m.errorMessage}`);
  }, () => { spent += most / 2; }).finally(() => { held -= most; });
  return stream;
};

const voices = args.includes('--voices'), draw = args.includes('--draw'), sheets = value('sheets'), things = value('things'), paint = draw || !!sheets || !!things || args.includes('--paint');
let painted = 0;
const h = await Headless.open(out, voices || paint ? { url: env.MM_GATEWAY_URL ?? 'http://localhost:8000', key: env.MM_GATEWAY_KEY ?? '' } : undefined), shown = new Set<number>();
h.prefers = { ...(env.VOICE_MODEL && { audio: env.VOICE_MODEL }), ...(env.PICTURE_MODEL && { image: env.PICTURE_MODEL }) };
if (value('from')) { const { unpackFilm } = await import('../src/storage/package.ts'), { project, material } = unpackFilm(new Uint8Array(await readFile(value('from')!))); h.material = material; h.store.load(project); }
const team: Team = new Team({ brain, host: h, tools: allTools, approve: async (a) => {
  // A painting costs five cents at most, and a film of this length needs no more than eight.
  if (paint && /character drawn/i.test(a.title)) { if (painted >= 40 || spent + held + 0.15 > budget) return false; spent += 0.12; painted += 2; console.log(`    figure: ${JSON.stringify(a.args).slice(0, 900)}`); return true; }
  if (paint && /things drawn/i.test(a.title)) { if (painted >= 40 || spent + held + 0.1 > budget) return false; spent += 0.1; painted += 2; console.log(`    things: ${JSON.stringify(a.args).slice(0, 900)}`); return true; }
  if (paint && /picture/i.test(a.title)) { if (painted >= 8 || spent + held + 0.05 > budget) return false; spent += 0.05; painted++; console.log(`    painting ${painted}: ${JSON.stringify(a.args).slice(0, 1500)}`); return true; }
  // Only voices are paid for besides. A line costs less than a cent; a whole one is counted.
  if (!voices || !/voice/i.test(a.title) || spent + held + 0.01 > budget) return false; spent += 0.01; lines++; return true;
}, onChange: () => {
  for (const e of team?.entries ?? []) if (!shown.has(e.id) && (e.kind === 'stage' || e.kind === 'error' || (e.kind === 'tool' && e.state === 'failed'))) { shown.add(e.id); console.log(e.kind === 'stage' ? `== ${e.text}` : `  FAILED ${e.who}, ${e.text}: ${e.detail ?? ''}`); }
} });
const began = Date.now(), minutes = Number(value('minutes') ?? 0); if (minutes) setTimeout(() => { console.log('The time is up.'); team.stop(); }, minutes * 60_000).unref();
// Only lines to be spoken, as [{ "voice": "storyteller", "text": "..." }]: no model is asked.
if (value('lines')) for (const l of JSON.parse(value('lines')!) as { voice: string; text: string }[]) {
  const use = async (name: string, a: Record<string, unknown>) => JSON.parse((await allTools.find((t) => t.name === name)!.run(a as never, h as never)).text);
  const { sound: id } = await use('add_dialogue', { scene: '1', text: l.text, at: 0 }); console.log(l.voice, l.text, JSON.stringify(await use('generate_speech', { line: id, voice: l.voice }))); lines++;
} else if (sheets) {
  // A place for the style, or a picture of one as `like`, then every character: [{ "name": "Pim", "species": "robot", "build": "child", "top": "#ff6b6b", "description": "..." }].
  const use = async (name: string, a: Record<string, unknown>) => JSON.parse((await allTools.find((t) => t.name === name)!.run(a as never, h as never)).text), { place, like: seen, style, cast } = JSON.parse(sheets) as { place?: string; like?: string; style?: string; cast: Record<string, string>[] };
  if (style) await use('update_film', { style }); let like: string; if (seen) like = (await h.add(new Uint8Array(Buffer.from(seen.split(',')[1], 'base64')), { name: 'Place', kind: 'image', mime: 'image/jpeg', provenance: { origin: 'imported' } } as never)).id; else { const made = await use('generate_image', { prompt: place, name: 'Place', scene: '1', width: 1920, height: 1080, watermark: false, wait_seconds: 240 }); spent += 0.05; painted++; console.log(JSON.stringify(made)); like = made.made[0].asset; }
  await Promise.all(cast.map(async ({ head, body, ...c }, i) => { try { await use('add_character', { ...c, description: `${head}; ${body}` }); spent += 0.12; painted += 2; console.log(JSON.stringify(await use('draw_character', { character: c.name, head, body, like }))); await use('place_character', { scene: '1', character: c.name, x: 300 + i * 340, y: 640 }); } catch (e) { console.log(`  FAILED ${c.name}: ${(e as Error).message}`); } }));
} else if (things) {
  // Only things, beside a picture whose style they share: { "like": "data:image/jpeg;base64,...", "style": "...", "things": [{ "kind": "gift", "name": "present", "colors": ["#e8d8a0"], "look": "..." }] }.
  const use = async (name: string, a: Record<string, unknown>) => JSON.parse((await allTools.find((t) => t.name === name)!.run(a as never, h as never)).text), { like, style, things: list } = JSON.parse(things) as { like: string; style?: string; things: { kind: string; name?: string; colors?: string[]; look?: string }[] };
  if (style) await use('update_film', { style }); const { id } = await h.add(new Uint8Array(Buffer.from(like.split(',')[1], 'base64')), { name: 'Place', kind: 'image', mime: 'image/jpeg', provenance: { origin: 'imported' } } as never);
  for (const [i, t] of list.entries()) await use('add_prop', { scene: '1', kind: t.kind, name: t.name ?? t.kind, x: 100 + (i % 6) * 210, y: 200 + Math.floor(i / 6) * 330, ...(t.colors && { colors: t.colors }) });
  try { const r = await use('draw_things', { like: id, looks: list.filter((t) => t.look).map(({ kind, look }) => ({ kind, look })) }); spent += r.cost_usd || 0.05 * r.sheets.length; painted += r.sheets.length; console.log(JSON.stringify(r)); } catch (e) { console.log(`  FAILED ${(e as Error).message}`); }
} else if (value('ask')) await team.ask(value('ask')!);
else await team.makeFilm({ idea: value('idea') ?? '', seconds: Number(value('seconds') ?? 12), style: value('style') ?? '', voices, art: paint ? 'generated' : 'offline', figures: draw, goOn: args.includes('--go-on'), pause: false });
// Paintings come as large files without need: a good JPEG is a tenth of that. What is cut out keeps its clear parts as WebP.
if (paint) { const { createCanvas, loadImage } = await import('@napi-rs/canvas'); for (const a of h.store.project.assets.filter((x) => x.kind === 'image' && x.mime !== 'image/svg+xml')) {
  const im = await loadImage(Buffer.from(h.material.get(a.id)!)), c = createCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); const dots = g.getImageData(0, 0, im.width, im.height).data; let clear = false; for (let i = 3; i < dots.length && !clear; i += 4) clear = dots[i] < 250;
  const small = new Uint8Array(clear ? await c.encode('webp', 90) : c.toBuffer('image/jpeg', 88)); if (small.length < a.size * 0.8) await h.replace(a.id, small, clear ? 'image/webp' : 'image/jpeg');
} }
const film = h.store.project, bytes = packFilm(film, h.material); await writeFile(out, bytes);
console.log(`${film.scenes.length} scenes, ${film.characters.length} characters, ${film.audio.length} sounds. ${asked} questions ${painted ? `${painted} paintings ` : ''}and ${lines} spoken lines in ${Math.round((Date.now() - began) / 1000)} s: ${told.input} tokens new, ${told.again} again, ${told.output} written, $${spent.toFixed(3)}.`);
// Such a film is small enough for a log, where it can be taken from.
if (args.includes('--print')) for (const [i, part] of (Buffer.from(bytes).toString('base64').match(/.{1,4000}/g) ?? []).entries()) console.log(`FILM ${i} ${part}`);
// A log takes its time: whoever leaves before it is written loses the end of the film.
await new Promise<void>((done) => process.stdout.write('\n', () => done()));
process.exit(team.entries.some((e) => e.kind === 'error') ? 1 : 0);

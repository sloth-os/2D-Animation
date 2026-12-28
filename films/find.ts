/**
 * Lets a real model look for the painted details of a film, and compares what it finds with frames that were made by hand.
 *   node films/find.ts --film public/films/bremen.2dfilm --truth public/films/bremen-cuts.json --sets mill,house --budget 0.4
 * Needs LLM_BASE_URL, LLM_MODEL and LLM_API_KEY. It costs money, and stops before the budget is reached. The film stays as it is.
 */
import { readFile } from 'node:fs/promises';
import { connect } from '../src/agents/models.ts';
import type { Detail } from '../src/engine/details.ts';
import { findDetails, same, spokenBefore } from '../src/review/find.ts';
import { askModel, each, type Ask } from '../src/review/look.ts';
import { Headless } from '../server/headless.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), env = process.env;
const budget = Number(value('budget') ?? 0.1), film = value('film') ?? 'public/films/bremen.2dfilm', sets = value('sets')?.split(',').filter(Boolean);
/** Dollars for a million tokens, in and out. A service that sells for less only makes the count too high. */
const into = Number(env.LLM_PRICE_IN || 2), PRICE = { input: into, output: Number(env.LLM_PRICE_OUT || 6), cacheRead: into, cacheWrite: into };
/** What a question may cost at most: this much is kept back for each one under way. */
const KEEP = 0.01;

const brain = await connect({ brain: 'local', baseUrl: env.LLM_BASE_URL ?? '', key: env.LLM_API_KEY ?? '', model: env.LLM_MODEL ?? '', images: true });
brain.model.cost = PRICE;
const plain = askModel(brain);
let spent = 0, waiting = 0, asked = 0;
const ask: Ask = async (system, text, pictures, signal) => {
  if (spent + (waiting + 1) * KEEP > budget) throw new Error('The budget is used up.');
  waiting++; const t = Date.now();
  try {
    const r = await plain(system, text, pictures, signal), cost = r.cost || KEEP; asked++; spent += cost;
    console.log(`  ${/to be seen: ("[^"]*")/.exec(text)?.[1] ?? 'the whole picture'} -> ${r.text.replace(/\s+/g, ' ').slice(0, 1200)}  [${((Date.now() - t) / 1000).toFixed(1)} s, $${cost.toFixed(4)}]`);
    return r;
  } catch (e) { spent += KEEP; throw e; } finally { waiting--; }
};
const h = await Headless.open(film), project = h.store.project;
const truth: Record<string, Detail[]> = value('truth') ? JSON.parse(await readFile(value('truth')!, 'utf8')).details : {}, out: Record<string, unknown> = {};
const box = (d: Detail) => ({ l: d.x, t: d.y, r: d.x + d.width, b: d.y + d.height }), words = (d: Detail) => d.name.toLowerCase().split(/, ?/);
const list = spokenBefore(project).map((id) => project.assets.find((a) => a.id === id)!).map((a) => ({ a, set: a.name.replace(/^set-/, '') })).filter((q) => !sets || sets.includes(q.set));
let failed = 0;
await each(list, 2, async ({ a, set }) => {
  try {
    const r = await findDetails(project, a.id, h.sight, { ask }); out[set] = { id: a.id, details: r.details, unsure: r.unsure };
    const told = r.details.map((d) => { const by = (truth[a.id] ?? []).find((t) => words(t).some((w) => words(d).includes(w))); return `${d.name}${by ? ` (${Math.round(same(box(by), box(d)) * 100)}% the same as by hand)` : ' (not framed by hand)'}`; });
    console.log(`${set}: ${told.join('; ') || 'nothing'}${r.unsure.length ? `. Not sure where: ${r.unsure.join(', ')}` : ''}`);
  } catch (e) { failed++; console.log(`${set}: ${(e as Error).message}`); }
});
console.log(`RESULT ${JSON.stringify(out)}`);
console.log(`${asked} questions, $${spent.toFixed(3)} at most.`);
process.exit(failed ? 1 : 0);

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { connect } from '../src/agents/models.ts';
import { askModel, DEPTHS, type Depth } from '../src/review/look.ts';
import { describe } from '../src/review/measure.ts';
import { look, measure, picturesFor, reviewPage, verdict } from '../src/review/review.ts';
import type { Config } from './config.ts';
import { fileSource, nodeKit } from './review-file.ts';

/** `review FILE`: says what was found, and writes the review beside the file. Ends with 2 when something has to be fixed, so a script can stop. */
export async function reviewCommand(args: string[], config: Config): Promise<number> {
  const value = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; }, out = value('--out'), depth = value('--look') as Depth | undefined, brief = value('--brief'), file = args[0];
  if (!file || args.length > 1) throw new Error('Usage: review FILE [--out DIR] [--look quick|normal|thorough] [--brief TEXT]');
  if (!existsSync(file)) throw new Error(`There is no file ${file}.`);
  if (depth && !Object.hasOwn(DEPTHS, depth)) throw new Error('--look is quick, normal or thorough.');
  if (depth && (!config.llmUrl || !config.llmModel)) throw new Error('--look needs a language model that sees pictures: set LLM_BASE_URL, LLM_MODEL and, if it needs one, LLM_API_KEY.');
  const film = extname(file) === '.2dfilm', h = film ? await (await import('./headless.ts')).Headless.open(file) : null, source = h ? await h.source() : await fileSource(file, await nodeKit()); let last = '';
  const say = (text: string) => { if (process.stderr.isTTY && text !== last) process.stderr.write(`\r${(last = text).padEnd(60)}`); };
  const onProgress = (stage: string, done: number, total: number) => say(`${{ frames: 'Measuring', sound: 'Listening', pictures: 'Drawing', looking: 'Looking' }[stage]} ${Math.round((done / Math.max(1, total)) * 100)}%`);
  try {
    const m = await measure(source, { project: h?.store.project, onProgress }); let r = m.review;
    if (depth) {
      const n = picturesFor(m, depth); say(''); console.error(`\nSending ${n.least} to ${n.most} pictures to ${config.llmModel}.`);
      const c = await connect({ brain: 'local', baseUrl: config.llmUrl, key: config.llmKey, model: config.llmModel, images: true });
      r = await look(source, m, { brief: brief ?? h?.store.project.script, model: { ask: askModel(c), name: config.llmModel, depth }, onProgress });
    }
    const to = out ?? dirname(file), name = join(to, basename(file).replace(/\.[^.]+$/, '')); await mkdir(to, { recursive: true });
    await writeFile(`${name}.review.html`, reviewPage(r)); await writeFile(`${name}.review.json`, JSON.stringify(r)); say(''); if (last) process.stderr.write('\r');
    const v = verdict(r); console.log(`${v.title}.\n${r.findings.map((f) => `  ${describe(f)}${f.more?.length ? ` (${f.more.length} more)` : ''}`).join('\n')}${r.findings.length ? '\n' : ''}${v.text}\nThe review: ${name}.review.html`);
    return v.level === 'blocker' ? 2 : 0;
  } finally { source.close?.(); h?.close(); }
}

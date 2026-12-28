import { existsSync } from 'node:fs';
import { extname } from 'node:path';
import { connect } from '../src/agents/models.ts';
import { addDetails, findDetails, spokenBefore } from '../src/review/find.ts';
import { askModel } from '../src/review/look.ts';
import type { Config } from './config.ts';

/** `details FILE`: names what is painted in the film's pictures and spoken of, and saves the names in the film. */
export async function detailsCommand(args: string[], config: Config) {
  const file = args[0]; if (!file || args.length > 1 || extname(file) !== '.2dfilm') throw new Error('Usage: details FILE.2dfilm'); if (!existsSync(file)) throw new Error(`There is no file ${file}.`);
  if (!config.llmUrl || !config.llmModel) throw new Error('This needs a language model that sees pictures: set LLM_BASE_URL, LLM_MODEL and, if it needs one, LLM_API_KEY.');
  const { Headless } = await import('./headless.ts'), h = await Headless.open(file);
  try {
    const ids = spokenBefore(h.store.project); if (!ids.length) { console.log('No line is spoken before a picture in this film.'); return; } console.error(`Showing ${ids.length} ${ids.length === 1 ? 'picture' : 'pictures'} to ${config.llmModel}, and each thing once more from near.`);
    const ask = askModel(await connect({ brain: 'local', baseUrl: config.llmUrl, key: config.llmKey, model: config.llmModel, images: true }));
    for (const id of ids) {
      const name = h.store.project.assets.find((a) => a.id === id)!.name, r = await findDetails(h.store.project, id, h.sight, { ask }); if (r.details.length) h.store.update('Find what is painted', (d) => addDetails(d, id, r.details));
      // Kept at once, because it was paid for.
      await h.flush(); console.log(`${name}: ${r.details.map((d) => d.name).join('; ') || 'nothing new'}${r.unsure.length ? ` (not sure where: ${r.unsure.join(', ')})` : ''}`);
    }
  } finally { h.close(); }
}

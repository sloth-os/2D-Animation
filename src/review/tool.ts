import type { Project } from '../engine/types.ts';
import { drawSheet, plan, questions } from './look.ts';
import { describe } from './measure.ts';
import { measure, verdict } from './review.ts';
import type { Picture, Source } from './types.ts';

/** The review as a tool gives it to an agent: what was counted in words, and pictures for the agent itself to look at. */
export async function reviewForAgent(source: Source, o: { project?: Project; look: boolean; signal?: AbortSignal }): Promise<{ text: string; images?: Picture[] }> {
  const m = await measure(source, { project: o.project, signal: o.signal }), v = verdict(m.review), found = m.review.findings.slice(0, 40).map((f) => `- ${describe(f)}${f.more?.length ? ` Also at ${f.more.slice(0, 8).map((t) => t.toFixed(1)).join(', ')} s.` : ''}`);
  const text = [`${v.title}. Every frame was measured (${m.review.checks.join(', ')}). Times count from the start of what was reviewed.`, ...(found.length ? found : ['- Nothing found.']), ...(m.review.sound ? [`Sound: ${m.review.sound.loudness} LUFS, peak ${m.review.sound.peak} dB.`] : [])];
  if (!o.look) return { text: text.join('\n') };
  const pages = plan(m.review.shots, m.review.seconds, m.busy, 4, source.fps).slice(0, 4), images: Picture[] = []; for (const p of pages) { o.signal?.throwIfAborted(); images.push(await drawSheet(source, p)); }
  const asked = [...new Set(pages.flatMap((p) => questions(p).split('\n').filter((l) => l.startsWith('- '))))];
  return { text: [...text, `\nNow look at the ${images.length} sheets of pictures yourself and answer, picture by picture:`, ...asked, 'Say where (time) and what for every yes, look at that moment again with "look" before you change anything, and leave alone what is fine.'].join('\n'), images };
}

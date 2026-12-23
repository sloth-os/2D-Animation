import { uid } from './engine/defaults.ts';
import { sanitize } from './engine/sanitize.ts';
import type { Project } from './engine/types.ts';

/** The sample films. Each is fetched when it is opened, and works offline once the page has loaded. */
export const SAMPLES = {
  story: { name: 'The Last Lamp', about: 'A story with characters', icon: 'crew', load: () => import('../examples/the-last-lamp.json') },
  motion: { name: 'Everything moves', about: 'Motion graphics', icon: 'spark', load: () => import('../examples/motion.json') },
  data: { name: 'A fuller planet', about: 'A data story with real numbers', icon: 'chart', load: () => import('../examples/data.json') },
  explainer: { name: 'Why a cache is fast', about: 'A tech explainer: diagram, code, formula', icon: 'formula', load: () => import('../examples/explainer.json') },
  promo: { name: 'Studio promo', about: 'A tall product promo', icon: 'export', load: () => import('../examples/promo.json') },
  demo: { name: 'Your first report', about: 'An app demo with a pointer', icon: 'screen', load: () => import('../examples/demo.json') },
} as const;
export type SampleId = keyof typeof SAMPLES;
/** A fresh copy of a sample, so that taking it apart never touches another copy. */
export async function sampleFilm(id: SampleId = 'story'): Promise<Project> { return { ...sanitize((await SAMPLES[id].load()).default), id: uid('prj') }; }

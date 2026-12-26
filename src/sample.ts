import { uid } from './engine/defaults.ts';
import { sanitize } from './engine/sanitize.ts';
import type { Project } from './engine/types.ts';

/** The sample films. Each is fetched when it is opened, and works offline once the page has loaded. */
export const SAMPLES = {
  story: { name: 'The Last Lamp', about: 'A story with characters', icon: 'crew', load: () => import('../examples/the-last-lamp.json') },
  hold: { name: 'Pass it on', about: 'Ready-made characters that hold things', icon: 'crew', load: () => import('../examples/pass-it-on.json') },
  motion: { name: 'Everything moves', about: 'Motion graphics', icon: 'spark', load: () => import('../examples/motion.json') },
  data: { name: 'A fuller planet', about: 'A data story with real numbers', icon: 'chart', load: () => import('../examples/data.json') },
  explainer: { name: 'Why a cache is fast', about: 'A tech explainer: diagram, code, formula', icon: 'formula', load: () => import('../examples/explainer.json') },
  promo: { name: 'Studio promo', about: 'A tall product promo', icon: 'export', load: () => import('../examples/promo.json') },
  demo: { name: 'Your first report', about: 'An app demo with a pointer', icon: 'screen', load: () => import('../examples/demo.json') },
} as const;
export type SampleId = keyof typeof SAMPLES;
/** A fresh copy of a sample, so that taking it apart never touches another copy. */
export async function sampleFilm(id: SampleId = 'story'): Promise<Project> { return { ...sanitize((await SAMPLES[id].load()).default), id: uid('prj') }; }

/** Whole films with their pictures and recorded voices. They are large, so each is not kept for offline use until it is opened once. */
export const BIG_SAMPLES = [
  { file: 'bremen.2dfilm', name: 'The Town Musicians of Bremen', about: 'A whole tale with generated voices, music and sets. Fetched from the web', icon: 'crew' },
  { file: 'puppets.2dfilm', name: 'Three still drawings', about: 'One drawing a figure, brought to life with a skeleton. Fetched from the web', icon: 'image' },
  { file: 'sammy.2dfilm', name: 'One set of Sammy', about: 'Three scenes from views, heads and hands that were drawn once. Fetched from the web', icon: 'crew' },
  { file: 'both.2dfilm', name: 'Two sets, one evening', about: 'Sammy and Roise together, each from one set. Fetched from the web', icon: 'crew' },
  { file: 'hands.2dfilm', name: 'Hold this', about: 'A lantern, a mug and a present go from hand to hand. Fetched from the web', icon: 'crew' },
  { file: 'ground.2dfilm', name: 'Down in the snow', about: 'Sammy and Roise bend down and pick things up. Fetched from the web', icon: 'crew' },
  { file: 'fetch.2dfilm', name: 'Go and get it', about: 'Sammy and Roise walk up to things by themselves and bring them to each other. Fetched from the web', icon: 'crew' },
  { file: 'watch.2dfilm', name: 'Follow that present', about: 'The camera finds Sammy and Roise by itself, wherever they go. Fetched from the web', icon: 'crew' },
  { file: 'talk.2dfilm', name: 'The last candy cane', about: 'Sammy and Roise talk, and the camera cuts from one to the other by itself. Fetched from the web', icon: 'crew' },
  { file: 'snowflake.2dfilm', name: 'The Snowflake', about: 'Eight key poses, each bent into the next. Fetched from the web', icon: 'image' },
] as const;
export async function bigSample(name: string, tell: (note: string) => void): Promise<File> {
  tell('Fetching the film…');
  const r = await fetch(`./films/${name}`).catch(() => null);
  // A large download can also break off half way.
  const film = r?.ok ? await r.blob().catch(() => null) : null;
  if (!film) throw new Error('This film is fetched from the web, and it could not be reached just now. Try again in a moment.');
  return new File([film], name);
}

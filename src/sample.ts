import { uid } from './engine/defaults.ts';
import type { Detail } from './engine/details.ts';
import { sanitize } from './engine/sanitize.ts';
import type { Project, Scene } from './engine/types.ts';
import { packFilm, unpackFilm } from './storage/package.ts';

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
  { file: 'bremen.2dfilm', cameras: 'bremen-cuts.json', name: 'The Town Musicians of Bremen, new cut', about: 'The same tale, and the camera cuts to whoever speaks. Fetched from the web', icon: 'crew' },
  { file: 'puppets.2dfilm', name: 'Three still drawings', about: 'One drawing a figure, brought to life with a skeleton. Fetched from the web', icon: 'image' },
  { file: 'sammy.2dfilm', name: 'One set of Sammy', about: 'Three scenes from views, heads and hands that were drawn once. Fetched from the web', icon: 'crew' },
  { file: 'both.2dfilm', name: 'Two sets, one evening', about: 'Sammy and Roise together, each from one set. Fetched from the web', icon: 'crew' },
  { file: 'hands.2dfilm', name: 'Hold this', about: 'A lantern, a mug and a present go from hand to hand. Fetched from the web', icon: 'crew' },
  { file: 'ground.2dfilm', name: 'Down in the snow', about: 'Sammy and Roise bend down and pick things up. Fetched from the web', icon: 'crew' },
  { file: 'fetch.2dfilm', name: 'Go and get it', about: 'Sammy and Roise walk up to things by themselves and bring them to each other. Fetched from the web', icon: 'crew' },
  { file: 'watch.2dfilm', name: 'Follow that present', about: 'The camera finds Sammy and Roise by itself, wherever they go. Fetched from the web', icon: 'crew' },
  { file: 'talk.2dfilm', name: 'The last candy cane', about: 'Sammy and Roise talk, and the camera cuts from one to the other by itself. Fetched from the web', icon: 'crew' },
  { file: 'parcel.2dfilm', name: 'Special Delivery', about: 'A post girl, a thief on the roofs and a parcel: a chase, a fight in the bamboo, and a surprise. Fetched from the web', icon: 'spark' },
  { file: 'lessons.2dfilm', name: 'Five Lessons', about: 'A camera flies through five paintings: zooms, focus, a drone, and a kick that stands still. Fetched from the web', icon: 'camera' },
  { file: 'letter.2dfilm', name: 'The Letter', about: 'A girl, her grandfather, a cat and an envelope. Seventy seconds that are told by faces, with voices, tears and onions. Fetched from the web', icon: 'spark' },
  { file: 'push.2dfilm', name: 'One Push', about: 'Ten shots that nobody drew: bricks, a limp fall, water, glass, a melody played by a ball, and a race whose winner was chosen. Fetched from the web', icon: 'spark' },
  { file: 'snowflake.2dfilm', name: 'The Snowflake', about: 'Eight key poses, each bent into the next. Fetched from the web', icon: 'image' },
] as const;
/** Another cut of a film: other cameras for its scenes, names for what is painted in its pictures, and nothing else. So the voices and pictures need to be there only once. */
export interface Cameras { name: string; cameras: Record<string, Scene['camera']>; details?: Record<string, Detail[]> }
export const recut = (project: Project, { name, cameras, details = {} }: Cameras): Project => sanitize({ ...project, name, assets: project.assets.map((a) => (details[a.id] ? { ...a, details: details[a.id] } : a)), scenes: project.scenes.map((s) => ({ ...s, camera: cameras[s.id] ?? s.camera })) });

export async function bigSample({ file, cameras }: { file: string; cameras?: string }, tell: (note: string) => void): Promise<File> {
  tell('Fetching the film…');
  // A large download can also break off half way.
  const [film, other] = await Promise.all([file, cameras].map(async (name) => { const r = name ? await fetch(`./films/${name}`).catch(() => null) : null; return r?.ok ? r.blob().catch(() => null) : null; }));
  if (!film || (cameras && !other)) throw new Error('This film is fetched from the web, and it could not be reached just now. Try again in a moment.');
  if (!other) return new File([film], file);
  const { project, material } = unpackFilm(new Uint8Array(await film.arrayBuffer()));
  return new File([packFilm(recut(project, JSON.parse(await other.text()) as Cameras), material) as Uint8Array<ArrayBuffer>], cameras!.replace(/json$/, '2dfilm'));
}

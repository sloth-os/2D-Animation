/**
 * A second cut of The Town Musicians of Bremen: the same film with the camera that cuts by itself.
 *   node films/bremen/cut.ts                    work out the views, and write them for the site (public/films/bremen-cuts.json)
 *   node films/bremen/cut.ts --film cut.2dfilm  and save the film with them
 *   node films/bremen/cut.ts --render cut.mp4   and render it
 * The film itself, its voices and its timing stay as they are. Only the camera is another one.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cut, cutTo } from '../../src/engine/cut.ts';
import { recut, type Cameras } from '../../src/sample.ts';
import { packFilm, unpackFilm } from '../../src/storage/package.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), at = (p: string) => fileURLToPath(new URL(`../../public/films/${p}`, import.meta.url));
const { project, material } = unpackFilm(new Uint8Array(await readFile(at('bremen.2dfilm')))), { fps } = project;

/** The title and the concert were made for one slow camera, and keep it. */
const KEPT = ['Once upon a time', 'The concert'];
/** What is painted in the sets, from 0 to 1 across and down, so that the camera finds it when a line speaks of it. */
const PAINTED: Record<string, [string, number, number, number, number][]> = {
  valley: [['Town, Bremen', 0.445, 0.52, 0.085, 0.065], ['Sun', 0.42, 0.47, 0.16, 0.1]],
  mill: [['Sacks', 0.01, 0.48, 0.18, 0.25], ['Wheel', 0.24, 0.32, 0.2, 0.42], ['Gate', 0.76, 0.49, 0.07, 0.2]],
  road: [['Tree', 0, 0, 0.26, 0.66], ['Poppies', 0.06, 0.47, 0.5, 0.2], ['Sun', 0.57, 0.12, 0.08, 0.13]],
  cottage: [['Cottage, House', 0, 0.11, 0.36, 0.62], ['Door', 0.21, 0.5, 0.07, 0.23], ['Sunflowers', 0.33, 0.38, 0.19, 0.24], ['Chimney', 0.065, 0.1, 0.06, 0.12]],
  farm: [['Gate', 0.6, 0.43, 0.36, 0.28], ['Barn', 0.75, 0.17, 0.24, 0.42], ['Hay, Haystack', 0.85, 0.32, 0.14, 0.31]],
  tree: [['Tree', 0.17, 0, 0.7, 0.82], ['Moon', 0.64, 0.13, 0.06, 0.1]],
  house: [['House', 0.6, 0.16, 0.34, 0.58], ['Window, Light', 0.715, 0.53, 0.055, 0.12], ['Roof', 0.6, 0.19, 0.33, 0.27], ['Chimney', 0.78, 0.16, 0.03, 0.04]],
  parlour: [['Fire', 0.17, 0.59, 0.13, 0.21], ['Fireplace', 0.11, 0.46, 0.27, 0.37], ['Window', 0.455, 0.34, 0.18, 0.3], ['Door', 0.7, 0.4, 0.13, 0.4]],
  parlour_dark: [['Coals, Ashes, Fire', 0.17, 0.59, 0.13, 0.21], ['Fireplace', 0.11, 0.46, 0.27, 0.37], ['Window', 0.455, 0.34, 0.18, 0.3], ['Door', 0.7, 0.4, 0.13, 0.4]],
  morning: [['House', 0.6, 0.16, 0.34, 0.58], ['Window', 0.69, 0.53, 0.11, 0.12], ['Roof', 0.6, 0.19, 0.33, 0.27]],
};
/** Where the rules find no good view, somebody has to choose: the scene, from and until in seconds, then x, y and nearness. */
const CHOSEN: [string, number, number, number, number, number][] = [
  ['The cat', 18.25, 22.79, 395, 710, 2.69], // The dog, without the tail of the donkey.
  ['The rooster', 11.67, 15, 1322, 292, 2.8], // Soup is no joke.
  ['The house in the forest', 15.6, 17.3, 1400, 520, 2.4], // Robbers! Once more the window, and not the friends who wait.
  ['The plan', 14.8, 19.25, 1190, 628, 2.5], // Ready? Then the concert bursts in with all four.
  ['Supper', 6.75, 10.4, 830, 640, 2.5], ['Supper', 10.4, 14, 1010, 625, 2.95], ['Supper', 14, 15.5, 830, 640, 2.5],
  ['Good night', 11.55, 15.6, 960, 540, 1.02], // The donkey sleeps in the yard, so the whole room says good night.
];
const cameras: Cameras = { name: `${project.name}, new cut`, cameras: {}, details: {} };
for (const a of project.assets) { const all = PAINTED[a.name.replace(/^set-/, '')]; if (all) cameras.details![a.id] = a.details = all.map(([name, x, y, width, height]) => ({ name, x, y, width, height })); }
for (const scene of project.scenes) {
  if (KEPT.includes(scene.name)) continue;
  const views = cut(project, scene, { close: 'medium' }); if (!views) continue;
  const near = (f: number) => [...views.stays.map((q) => q.from), scene.duration].find((q) => Math.abs(q - f) < fps * 0.5) ?? f;
  scene.camera.rotation = { value: 0, keys: [] }; cutTo(scene.camera, views.stays, 0, scene.duration, scene.duration);
  for (const [name, from, until, x, y, zoom] of CHOSEN) if (name === scene.name) { const a = near(Math.round(from * fps)), b = near(Math.round(until * fps)); cutTo(scene.camera, [{ from: a, to: b - 1, view: { x, y, zoom }, end: { x, y, zoom: zoom * 1.03 }, who: [] }], a, b, scene.duration); }
  cameras.cameras[scene.id] = scene.camera;
  console.log(`${scene.name}: ${new Set(scene.camera.x.keys.filter((k) => k.ease === 'hold').map((k) => k.frame)).size} views`);
}
await writeFile(at('bremen-cuts.json'), JSON.stringify(cameras));
const film = value('film') ?? (value('render') ? '/tmp/bremen-cuts.2dfilm' : undefined);
if (film) await writeFile(film, packFilm(recut(project, cameras), material));
if (value('render')) { const { Headless } = await import('../../server/headless.ts'), h = await Headless.open(film!); await h.render(value('render')!, 1080); process.exit(0); }

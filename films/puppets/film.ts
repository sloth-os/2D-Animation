/**
 * A short film with three drawn figures and not one new drawing: each stands still in a sheet that the Christmas film bought, and
 * a skeleton moves it. One movement is copied from a shot of the panda fight.
 *   node films/puppets/film.ts OUT.mp4 [--height 720]      --film writes OUT.2dfilm only
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Headless } from '../../server/headless.ts';
import { allTools, runTool } from '../../src/tools/registry.ts';

const here = dirname(fileURLToPath(import.meta.url)), at = (f: string) => join(here, '..', f), out = process.argv[2] ?? 'out/puppets.mp4', project = out.replace(/\.\w+$/, '.2dfilm');
if (existsSync(project)) rmSync(project);
const h = await Headless.open(project), t0 = Date.now(), t = async (name: string, args: Record<string, unknown> = {}): Promise<any> => { const r = await runTool(allTools, name, args, h); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
const kinds: Record<string, [string, 'image' | 'video']> = { webp: ['image/webp', 'image'], mp4: ['video/mp4', 'video'] };
const bring = (name: string, file: string) => { const [mime, kind] = kinds[file.split('.').pop()!]; return h.add(new Uint8Array(readFileSync(at(file))), { name, kind, mime, provenance: { origin: 'imported' } }); };

await t('update_film', { name: 'Three still drawings', width: 1920, height: 1080, fps: 24 });
await Promise.all([bring('Cast', 'puppets/material/cast.webp'), bring('Vixen', 'puppets/material/vixen.webp'), bring('Hut with a tree', 'puppets/material/lit.webp'), bring('Valley at dawn', 'puppets/material/dawn.webp'), bring('Hut', 'puppets/material/room.webp'), bring('Fight', 'puppets/material/fight.mp4'), bring('Boxes', 'puppets/material/boxes.webp'), bring('Walk', 'puppets/material/thread.webp')]);
const scene = async (name: string, seconds: number, asset: string, first = false) => { const id = first ? h.store.project.scenes[0].id : (await t('add_scene', { name, seconds, transition: 'fade', transition_seconds: 0.4 })).id; if (first) await t('update_scene', { scene: id, name, seconds }); await t('add_media', { scene: id, asset, fill_picture: true, name: 'Set' }); return id; };
const say = (scene: string, text: string, at = 0.4, end = 3.4) => t('add_text', { scene, text, x: 960, y: 84, size: 44, color: '#ffffff', start: at, end, name: 'Words', shadow: 0.8 });
type Cue = Record<string, unknown>;
// A figure is cut out of its sheet once, and then used again.
const cut = new Map<string, string>();
const play = async (scene: string, sheet: string, name: string, place: Cue, cues: Cue[], figure?: number) => { const had = cut.get(sheet + figure), r = await t('rig_picture', { scene, asset: had ?? sheet, name, ...(figure && !had && { figure }), ...place }), made = h.store.project.scenes.find((s) => s.id === scene)!.layers.at(-1)!.content; if (made.type === 'puppet') cut.set(sheet + figure, made.assetId); await t('direct_puppet', { scene, layer: name, hold: 2, cues }); return r; };

const a = await scene('Morning', 9, 'Valley at dawn', true);
await t('animate', { scene: a, layer: 'camera', keys: [{ at: 0, zoom: 1 }, { at: 9, zoom: 1.1 }] });
await play(a, 'Cast', 'Sammy', { x: 1330, y: 690, height: 600 }, [{ at: 0, act: 'look' }, { at: 2.6, act: 'wave' }, { at: 5.4, act: 'nod' }, { at: 6.6, act: 'laugh' }], 1);
await play(a, 'Cast', 'Roise', { x: -140, y: 800, height: 420 }, [{ at: 0.2, act: 'walk', move_to_x: 820, move_seconds: 4.6 }, { at: 4.9, act: 'wave' }, { at: 6.6, act: 'jump' }, { at: 7.8, act: 'cheer' }], 2);
await say(a, 'Each figure is one still drawing');

const b = await scene('Dance', 9, 'Hut with a tree');
await t('animate', { scene: b, layer: 'camera', keys: [{ at: 0, zoom: 1.08 }, { at: 9, zoom: 1 }] });
await play(b, 'Cast', 'Sammy', { x: 640, y: 660, height: 640 }, [{ at: 0, act: 'clap' }, { at: 4.2, act: 'dance' }], 1);
await play(b, 'Vixen', 'Fox', { x: 1010, y: 640, height: 640 }, [{ at: 0, act: 'sway' }, { at: 1.6, act: 'dance' }], 1);
await play(b, 'Cast', 'Roise', { x: 1380, y: 790, height: 440 }, [{ at: 0, act: 'dance' }, { at: 5, act: 'jump' }, { at: 6.2, act: 'dance' }], 2);
await say(b, 'A skeleton moves it. No picture was generated');

const c = await scene('Copied', 8, 'Hut'), copied = await t('copy_motion', { asset: 'Fight', name: 'Duck and punch' }); console.log('copied', copied, `${((Date.now() - t0) / 1000).toFixed(1)} s so far`);
await play(c, 'Vixen', 'Fox', { x: 760, y: 650, height: 700 }, [{ at: 0, act: 'Duck and punch' }, { at: copied.seconds, act: 'cheer' }], 1);
await t('add_media', { scene: c, asset: 'Fight', x: 1590, y: 300, width: 580, name: 'Where it comes from' });
await say(c, 'This move is copied from a shot of the panda fight', 0.6, 5.6);
// The same two drawings, close up. Their heads turn, their eyes look, their faces change, and still nothing is drawn anew.
const d = await scene('Quiet talk', 14, 'Hut');
await t('animate', { scene: d, layer: 'camera', keys: [{ at: 0, zoom: 1.02 }, { at: 14, zoom: 1.12 }] });
await play(d, 'Cast', 'Sammy', { x: 560, y: 1010, height: 1500 }, [{ at: 0, act: 'breathe' }], 1); await t('animate', { scene: d, layer: 'Sammy', keys: [{ at: 0, scale_x: -1 }] });
await play(d, 'Cast', 'Roise', { x: 1400, y: 1090, height: 1180 }, [{ at: 0, act: 'breathe' }, { at: 9.4, act: 'laugh' }, { at: 11.6, act: 'breathe' }], 2);
await t('act_face', { scene: d, layer: 'Sammy', cues: [{ at: 0, turn: 0 }, { at: 1.4, turn: 16, nod: 4, look_x: 0.6 }, { at: 3.6, mood: 'happy' }, { at: 5, turn: -26, nod: -5, look_x: -0.6, look_y: -0.4, mood: 'thoughtful', takes: 0.6 }, { at: 7, mood: 'plain', turn: 14, nod: 5, look_x: 0.5, look_y: 0.2 }, { at: 8.6, mood: 'sly' }, { at: 9.8, mood: 'happy', nod: -6 }, { at: 12, turn: 0, nod: 0, look_x: 0, look_y: 0 }] });
await t('act_face', { scene: d, layer: 'Roise', cues: [{ at: 0, turn: 30, look_x: 0.8, look_y: -0.2, takes: 0 }, { at: 1.8, turn: -8, look_x: -0.6, look_y: -0.3 }, { at: 3, mood: 'surprised' }, { at: 4.2, mood: 'happy', nod: 6 }, { at: 5.6, turn: 6, mood: 'worried', nod: 0 }, { at: 7.4, turn: -12, mood: 'plain', look_x: -0.6 }, { at: 8.9, mood: 'surprised', nod: -6 }, { at: 9.5, mood: 'plain' }, { at: 11.7, mood: 'joyful', nod: -4 }, { at: 12.8, mood: 'happy', turn: 12, look_x: 0, look_y: 0, nod: 0 }] });
await say(d, 'The head turns and the face acts, from the same drawing', 0.5, 5);
// Key poses that the Christmas film bought, four on a sheet. The sheets of drawings in between are not used: the poses are bent into each other.
const poses = async (scene: string, sheet: string, name: string, place: Cue, up: [number, number][], changes: Cue[]) => {
  const { drawings } = await t('cut_sheet', { asset: sheet, name }); await t('add_media', { scene, asset: drawings[0].asset, name, ...place });
  await t('set_poses', { scene, layer: name, poses: up.map(([at, n]) => ({ at, asset: drawings[n].asset })) }); console.log(name, JSON.stringify((await t('bend_poses', { scene, layer: name, changes })).bent.map((b: { jump: number; result: string }) => [b.jump, b.result])));
};
const e = await scene('Two small boxes', 9, 'Hut with a tree');
await t('animate', { scene: e, layer: 'camera', keys: [{ at: 0, zoom: 1 }, { at: 9, zoom: 1.1 }] });
await poses(e, 'Boxes', 'The two', { x: 960, y: 640, width: 1420 }, [[0, 0], [1.9, 1], [3.6, 2], [5, 3], [7.4, 2]], [{ at: 1.9, seconds: 0.7 }, { at: 3.6, seconds: 0.6 }, { at: 5, seconds: 0.34 }, { at: 7.4, seconds: 0.7 }]);
await say(e, 'Four key poses from one sheet, bent into each other', 0.5, 5);
const g = await scene('Homewards', 8, 'Valley at dawn'), step = 0.5, steps = Array.from({ length: 17 }, (_, i): [number, number] => [i * step, i % 4]);
await poses(g, 'Walk', 'Walkers', { x: 300, y: 720, width: 1180 }, steps, steps.slice(1).map(([at]) => ({ at, seconds: step, ease: 'linear' })));
await t('animate', { scene: g, layer: 'Walkers', keys: [{ at: 0, x: 380, ease: 'linear' }, { at: 8, x: 1560 }] });
await say(g, 'A walk from four drawings', 0.5, 4);
await t('add_sound', { music: 'happy', at: 0 }).catch((e: Error) => console.log(e.message));

// The sheets have done their work, and are not kept in the film.
for (const sheet of ['Cast', 'Vixen', 'Boxes', 'Walk']) { const id = h.store.project.assets.find((a) => a.name === sheet)!.id; h.store.update('Tidy up', (d) => { d.assets = d.assets.filter((a) => a.id !== id); }); h.material.delete(id); }
console.log('issues', await t('check_film')); console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)} s`); await h.flush();
if (process.argv.includes('--film')) console.log(project);
else if (process.argv.includes('--frames')) for (const [i, at] of [[0, 1], [0, 3.2], [0, 5.2], [0, 7], [0, 8.4], [1, 1], [1, 3], [1, 5.4], [1, 7], [2, 0.6], [2, 1.8], [2, 2.6], [2, 3.4], [2, 4.2], [2, 5], [2, 7], [3, 0.6], [3, 2.4], [3, 3.4], [3, 4.8], [3, 6], [3, 8], [3, 9.2], [3, 10.4], [3, 12.4], [3, 13.5], [4, 1.6], [4, 3.3], [4, 4.8], [4, 4.9], [4, 6], [5, 0.2], [5, 0.3], [5, 1.2], [5, 1.3], [5, 6]] as const) { const { data } = await h.renderFrame(i, Math.round(at * 24), 960); writeFileSync(`${out}-${i}-${at}.jpg`, Buffer.from(data, 'base64')); }
else { const height = Number(process.argv[process.argv.indexOf('--height') + 1]) || 720, t1 = Date.now(); await h.render(out, height); console.log(`rendered in ${((Date.now() - t1) / 1000).toFixed(1)} s`); }
h.close(); process.exit(0);

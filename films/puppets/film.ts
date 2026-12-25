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
await Promise.all([bring('Cast', 'puppets/material/cast.webp'), bring('Vixen', 'puppets/material/vixen.webp'), bring('Hut with a tree', 'puppets/material/lit.webp'), bring('Valley at dawn', 'puppets/material/dawn.webp'), bring('Hut', 'puppets/material/room.webp'), bring('Fight', 'puppets/material/fight.mp4')]);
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
await t('add_sound', { music: 'happy', at: 0 }).catch((e: Error) => console.log(e.message));

// The sheets have done their work, and are not kept in the film.
for (const sheet of ['Cast', 'Vixen']) { const id = h.store.project.assets.find((a) => a.name === sheet)!.id; h.store.update('Tidy up', (d) => { d.assets = d.assets.filter((a) => a.id !== id); }); h.material.delete(id); }
console.log('issues', await t('check_film')); console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)} s`); await h.flush();
if (process.argv.includes('--film')) console.log(project);
else if (process.argv.includes('--frames')) for (const [i, at] of [[0, 1], [0, 3.2], [0, 5.2], [0, 7], [0, 8.4], [1, 1], [1, 3], [1, 5.4], [1, 7], [2, 0.6], [2, 1.8], [2, 2.6], [2, 3.4], [2, 4.2], [2, 5], [2, 7]] as const) { const { data } = await h.renderFrame(i, Math.round(at * 24), 960); writeFileSync(`${out}-${i}-${at}.jpg`, Buffer.from(data, 'base64')); }
else { const height = Number(process.argv[process.argv.indexOf('--height') + 1]) || 720, t1 = Date.now(); await h.render(out, height); console.log(`rendered in ${((Date.now() - t1) / 1000).toFixed(1)} s`); }
h.close(); process.exit(0);

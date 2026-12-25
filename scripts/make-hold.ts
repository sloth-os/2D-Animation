/** Builds the sample in which the ready-made characters hold things, with the same tools the agents and MCP clients use. Run: node scripts/make-hold.ts */
import { writeFileSync } from 'node:fs';
import { checkFilm } from '../src/engine/check.ts';
import { newProject } from '../src/engine/defaults.ts';
import { Store } from '../src/state/store.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

const store = new Store(newProject({ id: 'prj_sample_hold', name: 'Pass it on', width: 1280, height: 720, fps: 24 }));
const t = async (name: string, args: Record<string, unknown> = {}) => { const r = await runTool(allTools, name, args, { store } as never); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
const prop = (scene: number, kind: string, more: Record<string, unknown> = {}) => t('add_prop', { scene, kind, ...more }), hold = async (scene: number, layer: string, cues: Record<string, unknown>[]) => { const r = await t('hold_object', { scene, layer, cues }); if (r.warnings) console.log(layer, r.warnings); };
const place = (scene: number, character: string, x: number, y: number, more: Record<string, unknown> = {}) => t('place_character', { scene, character, x, y, ...more }), direct = (scene: number, character: string, cues: Record<string, unknown>[]) => t('direct_character', { scene, character, cues });
/** A soft shade under everybody's feet. It goes where they go. */
const shade = async (scene: number, who: string, x: number, y: number, wide: number, keys: Record<string, unknown>[] = [], opacity = 0.22) => { await t('add_shape', { scene, shape: 'ellipse', name: `Shade of ${who}`, x, y: y + 3, width: wide, height: 17, fill: '#10202a', opacity }); if (keys.length) await t('animate', { scene, layer: `Shade of ${who}`, keys }); };

await t('add_character', { name: 'Tom', species: 'person', build: 'child', skin: '#e9b48c', hair: '#5a3220', hair_style: 'curly', top: '#e0a030', bottom: '#38536b', shoes: '#5a3a2c', accessory: 'scarf', accessory_color: '#c2413b' });
await t('add_character', { name: 'Ada', species: 'person', build: 'elder', skin: '#c98d62', hair: '#e2dfe6', hair_style: 'bun', top: '#7a4b6a', bottom: '#4a4560', shoes: '#33293a', accessory: 'glasses', accessory_color: '#f0e6d2' });
await t('add_character', { name: 'Rex', species: 'dog', stance: 'fours', skin: '#d9a066', hair: '#7a4a2c', accessory: 'scarf', accessory_color: '#2f7d86' });
await t('add_character', { name: 'Don', species: 'donkey', stance: 'fours', skin: '#8f8d99', hair: '#3f3b47', shoes: '#4a4048', accessory: 'cape', accessory_color: '#a8443c' });
await t('add_character', { name: 'Pip', species: 'rooster', build: 'child' });

// 1. A dog finds something in the grass and brings it.
await t('update_scene', { scene: 1, name: 'Look what I found', seconds: 10, background: '#bfe3f2', note: 'Rex finds a candy cane in the grass and brings it to Tom.' });
await prop(1, 'sky', { colors: ['#8fc9ea', '#fbe9cf'], depth: 0.9 }); await prop(1, 'clouds', { depth: 0.7 }); await prop(1, 'hills', { depth: 0.4 }); await prop(1, 'ground', { width: 1700 });
await prop(1, 'tree', { x: 180, y: 430, scale: 1.5 }); await prop(1, 'bush', { x: 1165, y: 548, scale: 1.1 }); await prop(1, 'fence', { x: 690, y: 520, scale: 0.9, colors: ['#e6d9c2'] });
await shade(1, 'Tom', 345, 648, 130); await shade(1, 'Rex', 560, 640, 170, [{ at: 0.4, x: 560 }, { at: 1.7, x: 905, ease: 'linear' }, { at: 3.1, x: 905 }, { at: 4.7, x: 535, ease: 'linear' }]);
await place(1, 'Rex', 560, 640, { scale: 1.08, facing: 'right' }); await place(1, 'Tom', 345, 648, { scale: 1.1, facing: 'right', expression: 'worried', action: 'think' });
await prop(1, 'candy_cane', { name: 'Candy cane', x: 1010, y: 605, scale: 0.55, rotation: 62 });
await direct(1, 'Rex', [{ at: 0, action: 'talk' }, { at: 0.4, action: 'run', move_to_x: 905, move_seconds: 1.3 }, { at: 1.75, action: 'idle' }, { at: 3.1, action: 'run', move_to_x: 535, move_seconds: 1.6 }, { at: 4.75, action: 'idle', expression: 'happy' }, { at: 6.6, action: 'cheer' }, { at: 8.6, action: 'sit' }]);
await direct(1, 'Tom', [{ at: 0, action: 'think', expression: 'worried' }, { at: 3.2, action: 'idle', expression: 'surprised' }, { at: 6.1, expression: 'happy' }, { at: 7.6, action: 'jump' }, { at: 8.7, action: 'idle', expression: 'love' }]);
await hold(1, 'Candy cane', [{ at: 2.4, by: 'Rex', takes: 0.6 }, { at: 5.5, by: 'Tom', takes: 0.6 }, { at: 7, by: 'Tom', way: 'high', takes: 0.45 }]);
await t('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, x: 640, y: 380, zoom: 1.05 }, { at: 3.2, x: 690, y: 420, zoom: 1.12, ease: 'inOut' }, { at: 5.6, x: 500, y: 450, zoom: 1.35, ease: 'inOut' }, { at: 10, x: 470, y: 430, zoom: 1.4 }] });
await t('add_sound', { scene: 1, effect: 'footsteps', at: 0.4, seconds: 1.3, volume: 0.3 }); await t('add_sound', { scene: 1, effect: 'footsteps', at: 3.1, seconds: 1.6, volume: 0.3 }); await t('add_sound', { scene: 1, effect: 'giggle', at: 7.6, volume: 0.35 });

// 2. A mug goes from the table to the one who is cold.
await t('add_scene', { name: 'Something warm', seconds: 11, background: '#e9d8c3', transition: 'wipe', transition_seconds: 0.5, note: 'Ada brings Tom hot chocolate from the table.' });
await prop(2, 'room', { colors: ['#d9b890', '#8d5c40', '#f7d9a0', '#f0e2c8'] }); await prop(2, 'table', { x: 1010, y: 565, scale: 1.15, colors: ['#8a5a3b'] }); await prop(2, 'chair', { x: 235, y: 560, scale: 0.95 });
await shade(2, 'Tom', 330, 655, 130); await shade(2, 'Ada', 830, 655, 160, [{ at: 2.7, x: 830 }, { at: 4.4, x: 490, ease: 'linear' }]);
await place(2, 'Tom', 330, 655, { scale: 1.1, facing: 'right', expression: 'sad' }); await place(2, 'Ada', 830, 655, { scale: 1.05, facing: 'right' });
await prop(2, 'mug', { name: 'Mug', x: 965, y: 463, scale: 0.55 });
await direct(2, 'Ada', [{ at: 0, action: 'idle' }, { at: 2.7, action: 'walk', move_to_x: 490, move_seconds: 1.7 }, { at: 4.4, action: 'idle', expression: 'happy' }, { at: 9.2, action: 'wave' }]);
await direct(2, 'Tom', [{ at: 0, action: 'sad', expression: 'sad' }, { at: 3, action: 'idle', expression: 'surprised' }, { at: 5.6, expression: 'happy' }, { at: 9.2, expression: 'love' }]);
await hold(2, 'Mug', [{ at: 1.4, by: 'Ada', takes: 0.6 }, { at: 5.3, by: 'Tom', takes: 0.6 }, { at: 6.9, by: 'Tom', way: 'mouth', takes: 0.55 }, { at: 8.7, by: 'Tom', way: 'front', takes: 0.5 }]);
await t('animate', { scene: 2, layer: 'camera', keys: [{ at: 0, x: 700, y: 400, zoom: 1.12 }, { at: 2.6, x: 700, y: 400, zoom: 1.12 }, { at: 5, x: 440, y: 440, zoom: 1.4, ease: 'inOut' }, { at: 11, x: 410, y: 450, zoom: 1.55 }] });
await t('add_sound', { scene: 2, effect: 'fire', at: 0, seconds: 11, volume: 0.15 }); await t('add_sound', { scene: 2, effect: 'footsteps', at: 2.7, seconds: 1.7, volume: 0.35 });

// 3. A donkey brings the light, and there is a present in the snow.
await t('add_scene', { name: 'Home by lantern light', seconds: 12, background: '#101a33', transition: 'fade', transition_seconds: 0.6, note: 'Don carries the lantern. Ada takes it, and Tom finds a present in the snow.' });
await prop(3, 'night', { depth: 0.9 }); await prop(3, 'snowfield', { colors: ['#3b4f78', '#b9cbe6', '#24405a'], depth: 0.1 }); await prop(3, 'pine', { x: 120, y: 420, scale: 1.4, colors: ['#27506a', '#3d3440'] }); await prop(3, 'pine', { x: 1190, y: 415, scale: 1.55, colors: ['#234863', '#3d3440'] });
const still = 0.3; await shade(3, 'Ada', 800, 650, 160, [], still); await shade(3, 'Tom', 1015, 655, 130, [], still); await shade(3, 'Don', -190, 652, 250, [{ at: 0, x: -190 }, { at: 3.4, x: 500, ease: 'linear' }], still); await shade(3, 'Pip', 215, 688, 90, [], still);
await place(3, 'Don', -190, 652, { scale: 1.02, facing: 'right' }); await place(3, 'Ada', 800, 650, { scale: 1.05, facing: 'left' }); await place(3, 'Tom', 1015, 655, { scale: 1.1, facing: 'right' });
await place(3, 'Pip', 215, 688, { facing: 'right' }); await prop(3, 'lantern', { name: 'Lantern', x: 0, y: 560, scale: 0.62 }); await prop(3, 'gift', { name: 'Present', x: 1100, y: 618, scale: 0.75, colors: ['#c2413b', '#ffd36b'] });
await direct(3, 'Don', [{ at: 0, action: 'walk', move_to_x: 500, move_seconds: 3.4 }, { at: 3.4, action: 'idle', expression: 'happy' }]); await direct(3, 'Pip', [{ at: 0, action: 'idle' }, { at: 8.8, action: 'cheer' }]);
await direct(3, 'Ada', [{ at: 0, action: 'wave', expression: 'happy' }, { at: 2.6, action: 'idle' }]); await direct(3, 'Tom', [{ at: 0, action: 'idle', expression: 'sleepy' }, { at: 5.6, action: 'idle', expression: 'surprised' }, { at: 9, action: 'idle', expression: 'love' }]);
await hold(3, 'Lantern', [{ at: 0, by: 'Don' }, { at: 4.4, by: 'Ada', way: 'front', takes: 0.6 }, { at: 5.8, by: 'Ada', way: 'high', takes: 0.6 }]); await hold(3, 'Present', [{ at: 7.6, by: 'Tom', hand: 'both', takes: 0.8 }, { at: 9.2, by: 'Tom', hand: 'both', way: 'high', takes: 0.5 }]);
await prop(3, 'snow', { opacity: 0.8 }); await prop(3, 'vignette', { opacity: 0.35 });
await t('animate', { scene: 3, layer: 'camera', keys: [{ at: 0, x: 560, y: 400, zoom: 1.08 }, { at: 4, x: 650, y: 430, zoom: 1.22, ease: 'inOut' }, { at: 6.4, x: 840, y: 420, zoom: 1.28, ease: 'inOut' }, { at: 9, x: 860, y: 415, zoom: 1.25, ease: 'inOut' }, { at: 12, x: 700, y: 390, zoom: 1.08, ease: 'inOut' }] });
await t('add_sound', { scene: 3, effect: 'wind', at: 0, seconds: 12, volume: 0.12 }); await t('add_sound', { scene: 3, effect: 'footsteps', at: 0, seconds: 3.4, volume: 0.25 }); await t('add_sound', { scene: 3, effect: 'sparkle', at: 9.3, volume: 0.4 });
await t('add_sound', { music: 'lullaby', volume: 0.45, fade_in: 0.6, fade_out: 2 });

for (const i of checkFilm(store.project)) console.log(i.level, i.scene ?? '', i.text);
writeFileSync(new URL('../examples/pass-it-on.json', import.meta.url), JSON.stringify(store.project));
console.log(store.project.scenes.length, 'scenes', JSON.stringify(store.project).length, 'bytes');

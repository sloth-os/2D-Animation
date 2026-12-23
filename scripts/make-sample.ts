/** Builds the sample film with the same tools the agents and MCP clients use. Run: node scripts/make-sample.ts */
import { writeFileSync } from 'node:fs';
import { newProject } from '../src/engine/defaults.ts';
import { Store } from '../src/state/store.ts';
import { filmTools } from '../src/tools/film-tools.ts';
import { runTool } from '../src/tools/registry.ts';

const store = new Store(newProject({ name: 'The Last Lamp', captions: true, style: 'Flat storybook shapes, ink outlines, deep blue night against warm lamplight' }));
const t = async (name: string, args: Record<string, unknown>) => { const r = await runTool(filmTools, name, args, { store }); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };

await t('update_film', { script: `THE LAST LAMP\n\nA bay at night. A lighthouse turns its beam over the sea.\n\nIn the lamp room, NIMA, the old keeper, has dozed off. PEPPER, her cat, watches the lamp. It gutters and goes out.\n\nPEPPER\nThe lamp! It went out!\n\nOut at sea a storm has caught a small boat.\n\nSAILOR\nWhere is the light?\n\nPepper runs along the shore for the spare flame. In the dark lamp room the cat reaches up, and the lamp blazes.\n\nNIMA\nGood cat, Pepper.\n\nThe boat comes home.` });
await t('add_character', { name: 'Pepper', description: 'The lighthouse cat, small and brave', species: 'cat', build: 'child', skin: '#e8923c', top: '#2a6f77', bottom: '#264653', shoes: '#1d2f3a', accessory: 'scarf', accessory_color: '#f2d06b' });
await t('add_character', { name: 'Nima', description: 'The old lighthouse keeper', build: 'elder', skin: '#c98d62', hair: '#d9d6de', hair_style: 'bun', top: '#7a4b6a', bottom: '#4a4560', accessory: 'glasses', accessory_color: '#f0e6d2' });

// 1. The bay
await t('add_scene', { name: 'The bay', seconds: 6, background: '#0b1433', note: 'Night. The lighthouse beam sweeps the sea. Title.' });
await t('add_prop', { scene: 1, kind: 'night', depth: 0.8 });
await t('add_prop', { scene: 1, kind: 'sea', colors: ['#1d4e7a'], depth: 0.35 });
await t('add_prop', { scene: 1, kind: 'boat', x: 300, y: 505, scale: 0.42, depth: 0.35, name: 'Boat' });
await t('animate', { scene: 1, layer: 'Boat', keys: [{ at: 0, x: 210, ease: 'linear' }, { at: 6, x: 370 }] });
await t('add_prop', { scene: 1, kind: 'rock', x: 985, y: 610, width: 470, height: 260, colors: ['#3b4258'], name: 'Cliff' });
await t('add_prop', { scene: 1, kind: 'lighthouse', x: 985, y: 300, name: 'Lighthouse' });
await t('add_text', { scene: 1, text: 'The Last Lamp', x: 430, y: 215, size: 92, color: '#fff3cf', effect: 'rise', start: 1, end: 5.4, name: 'Title' });
await t('animate', { scene: 1, layer: 'Title', keys: [{ at: 4.7, opacity: 1 }, { at: 5.3, opacity: 0 }] });
await t('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, x: 640, y: 360, zoom: 1 }, { at: 6, x: 760, y: 330, zoom: 1.18 }] });
await t('add_sound', { scene: 1, effect: 'waves', at: 0, seconds: 6, volume: 0.45, fade_out: 1 });

// 2. The lamp room
/** A lamp room whose lamp is lit between two moments and out the rest of the time. */
const room = async (n: number, on: number, off: number, length: number) => {
  await t('add_prop', { scene: n, kind: 'room', colors: ['#54506e', '#3b3348', '#1b2a55', '#6d6889'], name: 'Lamp room' });
  const lamp = { scene: n, kind: 'lamp', x: 660, y: 455, scale: 1.05 };
  if (on > 0) await t('add_prop', { ...lamp, name: 'Lamp, out', end: on, colors: ['#4a4862', '#2b2e40'] });
  await t('add_prop', { ...lamp, name: 'Lamp, lit', start: on, end: off, colors: ['#ffe08a', '#2b2e40'] });
  if (off < length) await t('add_prop', { ...lamp, name: 'Lamp, out', start: off, colors: ['#4a4862', '#2b2e40'] });
};
await t('add_scene', { name: 'The lamp goes out', seconds: 6.5, background: '#2a2740', note: 'Nima sleeps in her chair. The lamp gutters and dies. Pepper jumps.', transition: 'crossfade', transition_seconds: 0.7 });
await room(2, 0, 2.7, 6.5);
await t('add_prop', { scene: 2, kind: 'chair', x: 258, y: 575, scale: 0.95 });
await t('place_character', { scene: 2, character: 'Nima', x: 262, y: 655, scale: 0.9, action: 'sit', expression: 'sleepy' });
await t('place_character', { scene: 2, character: 'Pepper', x: 930, y: 655, facing: 'left', expression: 'happy' });
await t('add_shape', { scene: 2, shape: 'rect', width: 1700, height: 1000, fill: '#070b20', name: 'Dark', opacity: 0 });
await t('animate', { scene: 2, layer: 'Dark', keys: [{ at: 1.9, opacity: 0, ease: 'hold' }, { at: 2.05, opacity: 0.45, ease: 'hold' }, { at: 2.2, opacity: 0.05, ease: 'hold' }, { at: 2.45, opacity: 0.5, ease: 'hold' }, { at: 2.6, opacity: 0.1 }, { at: 3, opacity: 0.6 }] });
await t('direct_character', { scene: 2, character: 'Pepper', cues: [{ at: 0, action: 'idle', expression: 'happy' }, { at: 2.1, expression: 'worried' }, { at: 2.9, action: 'jump', expression: 'surprised' }, { at: 3.7, action: 'talk', expression: 'worried' }, { at: 5.7, action: 'point' }] });
await t('add_dialogue', { scene: 2, character: 'Pepper', text: 'The lamp! It went out!', at: 3.7 });
await t('add_sound', { scene: 2, effect: 'click', at: 2.05 }); await t('add_sound', { scene: 2, effect: 'click', at: 2.45 });
await t('add_sound', { scene: 2, effect: 'jump', at: 3.1, volume: 0.35 });
await t('animate', { scene: 2, layer: 'camera', keys: [{ at: 2.9, x: 640, y: 360, zoom: 1 }, { at: 4.2, x: 780, y: 430, zoom: 1.4 }] });

// 3. The storm
await t('add_scene', { name: 'The storm', seconds: 5, background: '#141a2e', note: 'A small boat in heavy rain. Thunder.', transition: 'wipe', transition_seconds: 0.5 });
await t('add_prop', { scene: 3, kind: 'sky', colors: ['#141a2e', '#3a4663'], depth: 0.8 });
await t('add_prop', { scene: 3, kind: 'clouds', colors: ['#4a5470'], depth: 0.6 });
await t('add_prop', { scene: 3, kind: 'boat', x: 560, y: 395, scale: 1.05, name: 'Boat' });
await t('animate', { scene: 3, layer: 'Boat', keys: [0, 1, 2, 3, 4, 5].map((i) => ({ at: i, x: 520 + i * 28, y: i % 2 ? 365 : 415, rotation: i % 2 ? -9 : 8 })) });
await t('add_prop', { scene: 3, kind: 'sea', colors: ['#234a68'], y: 385, speed: 2.4 });
await t('add_prop', { scene: 3, kind: 'rain', speed: 1.4 });
await t('add_shape', { scene: 3, shape: 'rect', width: 1700, height: 1000, fill: '#eaf2ff', name: 'Lightning', opacity: 0 });
await t('animate', { scene: 3, layer: 'Lightning', keys: [{ at: 0.9, opacity: 0, ease: 'hold' }, { at: 1, opacity: 0.75, ease: 'hold' }, { at: 1.1, opacity: 0.1, ease: 'hold' }, { at: 1.2, opacity: 0.6, ease: 'out' }, { at: 1.7, opacity: 0 }] });
await t('add_sound', { scene: 3, effect: 'rain', at: 0, seconds: 5, volume: 0.6, loop: true }); await t('add_sound', { scene: 3, effect: 'thunder', at: 1.1, volume: 0.9 });
await t('add_dialogue', { scene: 3, text: 'Where is the light?', at: 2.6 });

// 4. Pepper runs
await t('add_scene', { name: 'Pepper runs', seconds: 4, background: '#10183a', note: 'Pepper runs along the shore in the rain.', transition: 'slide', transition_seconds: 0.5 });
await t('add_prop', { scene: 4, kind: 'sky', colors: ['#10183a', '#2f3b69'], depth: 0.9 });
await t('add_prop', { scene: 4, kind: 'mountains', colors: ['#2b3558', '#222b4a', '#4a5678'], depth: 0.7 });
await t('add_prop', { scene: 4, kind: 'forest', colors: ['#24405a', '#1c3345', '#1b2c39'], depth: 0.35 });
await t('add_prop', { scene: 4, kind: 'ground', colors: ['#24384a', '#33506a'], width: 3200, height: 900, x: 1000 });
for (const [i, x] of [420, 1050, 1720].entries()) await t('add_prop', { scene: 4, kind: 'rock', x, y: 632, scale: 0.6 + i * 0.12, colors: ['#3b4660'] });
await t('place_character', { scene: 4, character: 'Pepper', x: 200, y: 690, action: 'run', expression: 'worried', scale: 1.1 });
await t('direct_character', { scene: 4, character: 'Pepper', cues: [{ at: 0, action: 'run', move_to_x: 1650, move_seconds: 4 }] });
await t('add_prop', { scene: 4, kind: 'rain', depth: -0.2 });
await t('animate', { scene: 4, layer: 'camera', keys: [{ at: 0, x: 420, ease: 'linear' }, { at: 4, x: 1420 }] });
await t('add_sound', { scene: 4, effect: 'footsteps', at: 0, seconds: 4, volume: 0.6, loop: true }); await t('add_sound', { scene: 4, effect: 'rain', at: 0, seconds: 4, volume: 0.35, loop: true });

// 5. The light
await t('add_scene', { name: 'The light', seconds: 8, background: '#2a2740', note: 'Dark lamp room. Pepper reaches up; the lamp blazes. Nima wakes.', transition: 'fade', transition_seconds: 0.6 });
await room(5, 2.6, 8, 8);
await t('add_prop', { scene: 5, kind: 'chair', x: 258, y: 575, scale: 0.95 });
await t('place_character', { scene: 5, character: 'Nima', x: 262, y: 655, scale: 0.9, action: 'sit', expression: 'sleepy' });
await t('place_character', { scene: 5, character: 'Pepper', x: 1330, y: 655, facing: 'left', action: 'run', expression: 'worried' });
await t('add_shape', { scene: 5, shape: 'rect', width: 1700, height: 1000, fill: '#070b20', name: 'Dark' });
await t('animate', { scene: 5, layer: 'Dark', keys: [{ at: 0, opacity: 0.62, ease: 'hold' }, { at: 2.6, opacity: 0.62, ease: 'out' }, { at: 3, opacity: 0 }] });
await t('add_prop', { scene: 5, kind: 'sparkles', x: 660, y: 280, start: 2.6, end: 5.4, scale: 1.2 });
await t('direct_character', { scene: 5, character: 'Pepper', cues: [{ at: 0, action: 'run', move_to_x: 775, move_seconds: 1.5 }, { at: 1.5, action: 'reach' }, { at: 2.7, action: 'cheer', expression: 'happy' }, { at: 5.2, action: 'wave', expression: 'love' }] });
await t('direct_character', { scene: 5, character: 'Nima', cues: [{ at: 0, action: 'sit', expression: 'sleepy' }, { at: 2.9, expression: 'surprised' }, { at: 4.2, expression: 'happy' }] });
await t('add_dialogue', { scene: 5, character: 'Nima', text: 'Good cat, Pepper.', at: 4.4 });
await t('add_sound', { scene: 5, effect: 'footsteps', at: 0, seconds: 1.4, volume: 0.6 }); await t('add_sound', { scene: 5, effect: 'chime', at: 2.6 });
await t('animate', { scene: 5, layer: 'camera', keys: [{ at: 3, zoom: 1, x: 640, y: 360 }, { at: 5, zoom: 1.22, x: 540, y: 420 }] });

// 6. Home
await t('add_scene', { name: 'Home', seconds: 6, background: '#0b1433', note: 'Calm sea. The boat comes in under the beam. The end.', transition: 'iris', transition_seconds: 0.8 });
await t('add_prop', { scene: 6, kind: 'night', depth: 0.8 }); await t('add_prop', { scene: 6, kind: 'sea', colors: ['#1d4e7a'], depth: 0.35 });
await t('add_prop', { scene: 6, kind: 'rock', x: 985, y: 610, width: 470, height: 260, colors: ['#3b4258'], name: 'Cliff' });
await t('add_prop', { scene: 6, kind: 'lighthouse', x: 985, y: 300 });
await t('add_prop', { scene: 6, kind: 'boat', x: 200, y: 520, scale: 0.7, name: 'Boat' });
await t('animate', { scene: 6, layer: 'Boat', keys: [{ at: 0, x: 60, ease: 'out' }, { at: 5.5, x: 610 }] });
await t('add_text', { scene: 6, text: 'The End', x: 400, y: 230, size: 84, color: '#fff3cf', effect: 'pop', start: 2.8, name: 'The end' });
await t('add_sound', { scene: 6, effect: 'waves', at: 0, seconds: 6, volume: 0.4, fade_out: 1.5 });
await t('add_sound', { music: 'lullaby', at: 0, volume: 0.5, fade_in: 1, fade_out: 2, seed: 7 });

const issues = await t('check_film', {});
console.log(issues);
writeFileSync(new URL('../examples/the-last-lamp.json', import.meta.url), JSON.stringify(store.project, null, 1) + '\n');

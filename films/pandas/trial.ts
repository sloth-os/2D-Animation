/**
 * Four of the hardest shots of the panda fight, to see how good they can get before the film is made.
 *   node films/pandas/trial.ts                    put them together from the material
 *   node films/pandas/trial.ts --make --budget 3  make what is missing (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
import { Cut } from './cut.ts';
import { drawn, sheets, STYLE, type Shot } from './look.ts';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined), url = process.env.MM_GATEWAY_URL;
const d = await Director.open(value('film') ?? '/tmp/pandas-trial.2dfilm', value('material') ?? join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: has('make'), budget: Number(value('budget') ?? 3) });
await d.do('update_film', { name: 'Two pandas, four trial shots', width: 1920, height: 1080, fps: 24, style: STYLE, captions: false });
await sheets(d);

/** Blows at close range, a body thrown through stone, a chase up the bamboo, and two powers meeting. */
const SHOTS: Record<string, Shot> = {
  exchange: {
    seconds: 6, still: 'Film still, wide low angle, in the rain-soaked temple courtyard of the third picture: BAO, the small panda of the first picture with the red scarf, on the left, his fist stopped in the palm of KURO, the huge panda of the second picture in the long coat, on the right. Both in deep, wide martial arts stances, water bursting outwards from their feet, faces tense, eye to eye',
    move: 'A furious close-range martial arts exchange that begins from this picture. KURO shoves the fist aside; BAO ducks under a huge hook, blocks a second blow with crossed forearms, spins and answers with a fast flurry of four punches that KURO parries with his iron bracers, then BAO leaps and lands a spinning kick on KURO’s guard, which drives him sliding back across the wet stone. The camera circles them low and fast. Rain and spray fly off every blow.',
  },
  thrown: {
    seconds: 6, still: 'Film still, dynamic diagonal composition in the temple courtyard of the third picture: KURO, the huge panda of the second picture, in the foreground, coat flying, his iron-bound fist drawn far back and glowing violet; BAO, the small panda of the first picture with the red scarf, a few steps before him, arms crossed to guard, eyes wide. A line of tall stone pillars behind BAO',
    move: 'KURO’s fist drives forward in one enormous blow. It lands on BAO’s crossed arms with a blinding flash, and BAO is hurled backwards through the air at terrifying speed. The camera flies along beside him as his back smashes through one stone pillar, then a second and a third, each bursting into tumbling blocks and dust. He twists in the air, digs his claws into the ground and skids to a crouching stop, scarf whipping, and lifts his head with burning amber eyes.',
  },
  climb: {
    seconds: 6, like: ['bao', 'kuro'],
    move: 'In a dark forest of gigantic green bamboo stalks as thick as towers, in the rain: BAO, the small panda of the first picture with the red scarf, and KURO, the huge panda of the second picture in the long coat, race straight up two neighbouring bamboo stalks, running on all fours, bark splitting under their claws. The camera shoots up with them, looking down past them into the misty depth. They kick off at the same instant, spin through the open air and meet in the middle, forearm against forearm, and a ring of wind bends every stalk outwards and tears the leaves away.',
  },
  powers: {
    seconds: 5, still: 'Film still, very wide shot of the ruined temple courtyard of the third picture: BAO, the small panda of the first picture with the red scarf, crouched on the far left inside a tall blazing jade-green aura; KURO, the huge panda of the second picture, crouched on the far right inside a towering violet-black aura with crackling lightning. The flagstones between them crack and small stones float upwards, the rain bends away from both',
    move: 'Both burst forward at the same instant, leaving craters. The camera drops to the ground between them as green light and violet darkness streak together. Their fists meet exactly in the centre: a moment of complete stillness, then a gigantic sphere of green and violet energy swells, tears the flagstones up in rings and turns the whole picture to white light.',
  },
};
const made: Record<string, string | null> = {};
for (const [name, s] of Object.entries(SHOTS)) {
  if (s.still) await d.set(`${name}-still`, s.still, ['bao', 'kuro', 'court']);
  made[name] = await d.clip(name, drawn(s.move), s.seconds, s.still ? { from: `${name}-still` } : { like: s.like });
}
// ---------------------------------------------------------------- The cut
let c = await Cut.open(d, 'Exchange', 5.6);
await c.clip(made.exchange, [[0, 0], [1.3, 1.34], [1.54, 1.34], [1.96, 2.24], [2.84, 3.14], [3.58, 3.94], [3.79, 3.94], [3.83, 4.44], [3.96, 4.6], [4.17, 4.6], [5.6, 5.9]]);
await c.sound('rain', 0, { seconds: 5.6, volume: 0.35 }); await c.sound('swish', 0.42); await c.hit(1.33, 1010, 330, { shake: 22, star: true, size: 620 });
for (const [t, k] of [[2.08, 12], [2.46, 14], [2.68, 18]] as const) { await c.shake(t, k, 0.14); await c.sound('punch', t, { volume: 0.7 }); }
await c.sound('swish', 3.2); await c.hit(3.58, 1230, 330, { shake: 24, size: 800 }); await c.hit(3.96, 1080, 470, { shake: 44, size: 1200, ring: true, ink: ['#0b0a10', '#ffffff', '#c8102e'], sound: 'boom' });

c = await Cut.open(d, 'Thrown', 8.1);
await c.clip(made.thrown, [[0, 0], [0.45, 0.36], [1.05, 0.5], [1.12, 0.6], [1.4, 0.62], [1.44, 0.95], [1.92, 1.42], [2.12, 1.42], [2.16, 2.76], [2.42, 3.04], [2.58, 3.04], [2.62, 3.2], [3.9, 3.9], [5.0, 5.0], [6.1, 5.6], [8.1, 5.96]]);
await c.sound('rain', 0, { seconds: 8.1, volume: 0.3 }); await c.sound('charge', 0, { seconds: 1.08, volume: 0.7, fade_out: 0.04 }); await c.shake(0.4, 5, 0.7); await c.fx('lightning', 0.3, 0.78, { x: 720, y: 330, width: 620, height: 620 });
await c.hit(1.12, 1240, 470, { size: 1500, shake: 60, ink: ['#12061f', '#ffffff', '#8b2be2'], ring: true, sound: 'boom' }); await c.fx('speed_lines', 1.44, 0.48);
await c.hit(1.92, 1240, 420, { size: 1000, shake: 34, sound: 'boom', volume: 0.7 }); 
await c.hit(2.42, 1180, 430, { size: 900, shake: 30, ink: null, sound: 'boom', volume: 0.6 }); await c.shake(4.05, 16, 0.4); await c.sound('hit', 4.05); await c.fx('embers', 5.4, 2.7);
await c.do('animate', { layer: 'camera', keys: [{ at: 5.2, zoom: 1, y: 540, ease: 'in' }, { at: 8.1, zoom: 1.5, y: 430 }], replace: false });

c = await Cut.open(d, 'Climb', 5.7);
await c.clip(made.climb, [[0, 0.5], [1.25, 2.48], [1.32, 2.66], [1.4, 3.02], [2.75, 3.84], [2.82, 3.94], [3.1, 3.94], [3.14, 5.02], [5.7, 5.96]], { scale: 1.12 });
await c.sound('rain', 0, { seconds: 5.7, volume: 0.3 }); await c.do('animate', { layer: 'camera', keys: [{ at: 0, y: 600, zoom: 1.03, ease: 'linear' }, { at: 1.3, y: 480, zoom: 1.08, ease: 'expo' }, { at: 2.7, y: 530, zoom: 1.32, ease: 'hold' }, { at: 3.12, y: 540, zoom: 1, ease: 'out' }] });
await c.fx('speed_lines', 0, 1.3, { rotation: 86, width: 2400, height: 2300, opacity: 0.55 }); for (const t of [0.1, 0.32, 0.54, 0.76, 0.98, 1.2]) await c.sound('hit', t, { volume: 0.35 }); await c.sound('swish', 1.3); await c.fx('gale', 1.4, 4.3);
await c.hit(2.82, 960, 480, { size: 1300, shake: 56, ink: ['#071713', '#ffffff', '#2fae83'], sound: 'boom' }); await c.fx('shockwave', 3.1, 0.75, { x: 960, y: 500, width: 2600, height: 1500 }); await c.sound('wind', 3.1, { seconds: 2.6, volume: 0.5, fade_out: 1 });

c = await Cut.open(d, 'Powers', 7.4);
await c.clip(made.powers, [[0, 0], [1.3, 0.5], [1.75, 1.1], [2.4, 1.9], [2.46, 2.02], [3.5, 2.12], [3.56, 2.72], [5.9, 4.55], [6.6, 4.94], [7.4, 4.94]]);
await c.sound('charge', 0, { seconds: 1.35, volume: 0.6 }); await c.sound('crackle', 0, { seconds: 1.4, volume: 0.4 }); await c.shake(0.05, 7, 1.3); await c.sound('boom', 1.36, { volume: 0.6 }); await c.shake(1.4, 30, 0.4); await c.sound('swish', 1.8);
await c.hit(2.46, 960, 540, { size: 1500, shake: 40, ink: ['#0b0a10', '#ffffff', ''], sound: 'clash' }); await c.fx('focus_lines', 2.6, 0.9, { opacity: 0.5 });
await c.sound('rumble', 3.5, { seconds: 3.4, volume: 0.8 }); await c.sound('boom', 3.54); await c.shake(3.54, 30, 0.8); await c.fx('shockwave', 3.54, 0.75, { x: 960, y: 560, width: 2600, height: 2000 }); await c.fx('debris', 4.7, 1.8, { x: 960, y: 640, colors: ['#5f5d75', '#3a3950'] });
await c.hit(5.9, 960, 560, { size: 2000, shake: 80, ink: ['#ffffff', '#0c2b23', '#41d9a4'], sound: 'boom', volume: 1 });
await c.do('add_shape', { shape: 'rect', name: 'White', width: 2600, height: 1600, fill: '#ffffff', start: 6.3, enter: 'fade', enter_seconds: 0.7 }); await c.do('update_layer', { layer: 'White', pinned: true });

console.log(`Spent now: $${d.spent.toFixed(3)}. Paid so far: $${Object.values(d.manifest).reduce((n, m) => n + (m.cost_usd ?? 0), 0).toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
await d.h.flush();
if (has('frames')) { const { mkdirSync, writeFileSync } = await import('node:fs'), dir = value('frames')!, only = value('only'); mkdirSync(dir, { recursive: true }); for (const [i, s] of d.h.store.project.scenes.entries()) if (!only || s.name === only) for (let f = 0; f < s.duration; f += Math.round(Number(value('every') ?? 0.25) * 24)) writeFileSync(join(dir, `${i + 1}-${String(f).padStart(4, '0')}.jpg`), Buffer.from((await d.h.renderFrame(i, f, 480)).data, 'base64')); }
if (value('render')) await d.h.render(value('render')!, Number(value('height') ?? 1080));
d.h.close();
if (d.failed.length) process.exitCode = 1;

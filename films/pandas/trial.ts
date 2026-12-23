/**
 * Four of the hardest shots of the panda fight, to see how good they can get before the film is made.
 *   node films/pandas/trial.ts                    put them together from the material
 *   node films/pandas/trial.ts --make --budget 3  make what is missing (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../director.ts';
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
for (const [name, s] of Object.entries(SHOTS)) {
  if (s.still) await d.set(`${name}-still`, s.still, ['bao', 'kuro', 'court']);
  await d.clip(name, drawn(s.move), s.seconds, s.still ? { from: `${name}-still` } : { like: s.like });
}
console.log(`Spent now: $${d.spent.toFixed(3)}. Paid so far: $${Object.values(d.manifest).reduce((n, m) => n + (m.cost_usd ?? 0), 0).toFixed(3)}.${d.missing.length ? ` Missing: ${d.missing.join(', ')}.` : ''}`);
await d.h.flush();
if (d.failed.length) process.exitCode = 1;

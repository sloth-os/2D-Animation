/**
 * The Town Musicians of Bremen, after the Brothers Grimm, told again in our own words.
 *   node films/bremen/film.ts                      put the film together from the material in this folder
 *   node films/bremen/film.ts --render out.mp4     and render it (--height 720 for a smaller one)
 *   node films/bremen/film.ts --make --budget 1    make missing voices, music and pictures (MM_GATEWAY_URL, MM_GATEWAY_KEY)
 *   node films/bremen/film.ts --light --film public/films/bremen.2dfilm   the copy that the site offers
 *   node films/bremen/film.ts --voices             list the models and voices
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backHeight } from '../../src/engine/animal.ts';
import { checkFilm } from '../../src/engine/check.ts';
import { spans } from '../../src/engine/film.ts';
import type { Look } from '../../src/engine/types.ts';
import { Director, Scene, type Voice } from '../director.ts';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), has = (n: string) => args.includes(`--${n}`), value = (n: string) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const url = process.env.MM_GATEWAY_URL, W = 1920, G = 950;
const d = await Director.open(value('film') ?? '/tmp/bremen.2dfilm', value('material') ?? join(here, 'material'), { gateway: url ? { url, key: process.env.MM_GATEWAY_KEY ?? '' } : undefined, generate: has('make'), budget: Number(value('budget') ?? 1) });
if (has('voices')) { for (const tool of ['list_models', 'list_voices']) for (const m of await d.do(tool)) console.log(JSON.stringify(m).slice(0, 500)); process.exit(0); }

const voices: Record<string, Voice> = {
  Narrator: { voice: 'narrator' }, Donkey: { voice: 'donkey' }, Dog: { voice: 'dog' }, Cat: { voice: 'cat' }, Rooster: { voice: 'rooster', speed: 1.05 },
  Captain: { voice: 'captain' }, Robber: { voice: 'robber' }, Miller: { voice: 'miller' },
};
const STYLE = 'flat storybook illustration for children, bold simple shapes, clean dark plum outlines, soft gouache texture, warm limited palette, gentle light, old German countryside. A wide empty background for an animated film: no people, no animals, no text, no letters, open flat empty ground across the whole lower third';
await d.do('update_film', { name: 'The Town Musicians of Bremen', width: W, height: 1080, fps: 24, style: STYLE, captions: false });

const cast = {
  Donkey: { species: 'donkey', stance: 'fours', skin: '#8d8a96', hair: '#3b3440', shoes: '#4a4048' },
  Dog: { species: 'dog', stance: 'fours', skin: '#b9804a', hair: '#6b4326' },
  Cat: { species: 'cat', stance: 'fours', skin: '#5d6272', hair: '#3f4351' },
  Rooster: { species: 'rooster', skin: '#a8442a', hair: '#e9a93a', top: '#1f5f5b', bottom: '#2f3e73', shoes: '#e6a530', accessory_color: '#d7352f' },
  Captain: { species: 'person', build: 'big', beard: true, skin: '#e9b48c', hair: '#2a1f22', hair_style: 'short', accessory: 'hat', accessory_color: '#5a2530', top: '#7a2f33', bottom: '#33303f', shoes: '#231c22' },
  Robber: { species: 'person', accessory: 'mask', accessory_color: '#2a2433', skin: '#f1c8a0', hair: '#8a3d20', hair_style: 'short', top: '#4c5b45', bottom: '#3b3440', shoes: '#2a2433' },
  'Second robber': { species: 'person', build: 'big', accessory: 'mask', accessory_color: '#2a2433', skin: '#d99a6c', hair: '#1f1a22', hair_style: 'none', top: '#54496b', bottom: '#2f3340', shoes: '#2a2433' },
  Miller: { species: 'person', build: 'elder', beard: true, skin: '#f1c8a0', hair: '#d9d4cc', hair_style: 'none', top: '#e8e0d0', bottom: '#8a7a66', shoes: '#4a3a30' },
  Witch: { species: 'person', build: 'elder', skin: '#8fae6a', hair: '#4a4458', hair_style: 'long', accessory: 'hat', accessory_color: '#2a2433', top: '#3b3050', bottom: '#2a2433', shoes: '#2a2433' },
  'Man with a knife': { species: 'person', build: 'big', beard: true, skin: '#d99a6c', hair: '#2a1f22', hair_style: 'short', accessory: 'scarf', accessory_color: '#b5383a', top: '#33404a', bottom: '#2a2433', shoes: '#231c22' },
  Monster: { species: 'bear', build: 'big', skin: '#2f2a38', top: '#2f2a38', bottom: '#2f2a38', shoes: '#1c1822' },
  Judge: { species: 'person', build: 'elder', skin: '#f1c8a0', hair: '#f2f0ea', hair_style: 'curly', accessory: 'cape', accessory_color: '#1f1c26', top: '#1f1c26', bottom: '#1f1c26', shoes: '#1f1c26' },
};
for (const [name, look] of Object.entries(cast)) await d.do('add_character', { name, ...look });
const S: Record<string, number> = { Donkey: 1.5, Dog: 1.42, Cat: 1.4, Rooster: 1.4, Captain: 1.2, Robber: 1.32, 'Second robber': 1.15, Miller: 1.32 };
const back = (who: 'Donkey' | 'Dog' | 'Cat') => backHeight({ ...cast[who], build: 'adult' } as Look) * S[who];

/** The sets. The night and morning pictures follow another one, so that it stays the same house. */
const SETS: Record<string, [string, string?]> = {
  valley: ['A wide green valley at sunrise: rolling hills, a winding sandy road leading far away to a tiny old walled town with church towers on the horizon, big soft pink and gold sky with a few clouds filling the upper half'],
  mill: ['The yard of an old watermill in the morning: a half-timbered mill with a big wooden water wheel and a stack of flour sacks on the left side, a low stone wall and an open gate on the right, sandy flat ground in front'],
  road: ['A country road on a sunny morning: a straight flat sandy road running from left to right across the whole lower third, meadow with poppies behind it, one apple tree at the far left, distant hills'],
  cottage: ['A small thatched cottage beside a flat sandy path, late morning: the cottage with a closed door stands on the left side, a wooden fence and sunflowers behind the path on the right, soft clouds'],
  farm: ['A farmyard at noon seen from outside: a wide wooden farm gate with two thick posts in the middle distance on the right side, a red barn and haystack behind it, flat sandy ground in front'],
  dusk: ['A path through the edge of a forest at dusk: tall dark trunks on both sides, deep orange and violet sky between them, a flat straight path running from left to right across the whole lower third'],
  tree: ['A forest clearing at night: one huge old oak tree in the centre with a thick trunk and two long strong horizontal branches, one on the left and one on the right, deep blue starry sky, a crescent moon, flat mossy ground across the whole lower third'],
  house: ['A lonely half-timbered house in a forest clearing at night, seen straight from the side: the house fills the right third of the picture and has one large low square window glowing bright yellow, a steep roof with a chimney, dark blue forest and stars behind, flat grass across the whole lower third and the left half open'],
  parlour: ['Inside an old timbered forest house at night, seen straight from the front like a theatre stage: a stone fireplace with a burning fire on the left, one large dark square window in the middle of the back wall, a wooden door on the right wall, thick ceiling beams across the top, bare wooden floor across the whole lower third, no table and no chairs, candle light'],
  parlour_dark: ['The very same room, exactly the same view and layout, late at night with all the lights out: deep blue darkness, pale moonlight falling through the window onto the floor, only a few faint red embers in the fireplace', 'parlour'],
  camp: ['A hidden hollow in a dark forest at night: big mossy rocks and roots around a flat empty clearing, thick black-green tree trunks, a little misty moonlight, flat ground across the whole lower third'],
  morning: ['The very same house, exactly the same view and layout, on a bright sunny morning: blue sky, green trees, flowers in the grass, the window with open shutters, a wisp of smoke from the chimney', 'house'],
};
const paint = (key: string) => d.set(key, ...SETS[key]);
const THEMES = {
  road: 'Cheerful folk tune for a fairy tale puppet film: plucked lute, wooden recorder melody, soft hand drum, bassoon, walking pace, 104 bpm, warm and a little comical, instrumental, ends gently',
  night: 'Sneaky night music for a comical fairy tale: soft pizzicato strings, low clarinet, celesta sparkles, light brushes, 88 bpm, mysterious but never scary, playful pauses, instrumental, ends gently',
};

type Where = { x: number; y?: number; facing?: 'left' | 'right'; action?: string; expression?: string; scale?: number; [k: string]: unknown };
let number = 0; const starts: string[] = [];
/** How near the painted set is, and where its middle lies. A little larger than the picture, so that the camera never finds its edge. */
type View = { scale: number; x: number; y: number };
const NEAR: View = { scale: 2, x: 570, y: 320 }, YARD: View = { scale: 1.15, x: 900, y: 618 };
async function scene(name: string, set: string, o: { transition?: string; seconds?: number; lead?: number; note: string; tint?: string; view?: View; push?: [number, number, number, number, number, number] }, build: (s: Stage) => Promise<void>, tail = 0.6) {
  const prefix = String(++number).padStart(2, '0'), picture = await paint(set); starts.push(name);
  await d.do('add_scene', { name, seconds: 4, note: o.note, background: '#2b2740', transition: o.transition ?? 'crossfade', transition_seconds: o.seconds ?? 0.6 });
  const s = new Stage(d, name, voices, o.lead ?? 0.9, prefix);
  if (picture) await s.do('add_media', { asset: picture, fill_picture: true, name: 'Set', ...(o.view ?? { scale: 1.05, x: W / 2, y: 540 }) });
  await build(s);
  // Night falls over the puppets too.
  if (o.tint) await s.do('add_shape', { shape: 'rect', name: 'Night', x: W / 2, y: 540, width: 2400, height: 1400, fill: o.tint }).then(() => s.do('update_layer', { layer: 'Night', blend: 'multiply' }));
  for (const light of s.lights) await light();
  await s.end(tail);
  const long = d.h.store.project.scenes.find((x) => x.name === name)!.duration / 24;
  if (o.push) await s.do('animate', { layer: 'camera', keys: [{ at: 0, x: o.push[0], y: o.push[1], zoom: o.push[2] }, { at: long, x: o.push[3], y: o.push[4], zoom: o.push[5] }] });
}
class Stage extends Scene {
  /** What shines in the dark is put over the night. */
  lights: (() => Promise<unknown>)[] = [];
  /** The lit window of the house, wherever the set is. */
  window(from: View, to?: View) {
    const at = (v: View) => ({ x: v.x + 465 * v.scale, y: v.y + 100 * v.scale, scale: v.scale });
    this.lights.push(async () => { for (const [name, size, fill] of [['Window light', 88, '#6b4400'], ['Window glow', 190, '#241600']] as const) { await this.do('add_shape', { shape: size > 100 ? 'ellipse' : 'rect', name, width: size, height: size, fill, ...at(from) }); await this.do('update_layer', { layer: name, blend: 'lighter' }); if (to) await this.do('animate', { layer: name, keys: [{ at: 0, ...at(from) }, { at: 6, ...at(to) }] }); } });
  }
  put(character: string, w: Where) { return this.do('place_character', { character, y: G, scale: S[character], ...w }); }
  /** Four friends, one on top of the other. */
  async stack(x: number, facing: 'left' | 'right' = 'right') {
    const y = [G, G - back('Donkey'), G - back('Donkey') - back('Dog'), G - back('Donkey') - back('Dog') - back('Cat')], side = facing === 'right' ? 1 : -1;
    await this.put('Donkey', { x, facing }); await this.put('Dog', { x: x - 18 * side, y: y[1], facing }); await this.put('Cat', { x: x - 10 * side, y: y[2], facing }); await this.put('Rooster', { x: x - 6 * side, y: y[3], facing });
    return y;
  }
  shape(shape: string, name: string, x: number, y: number, width: number, height: number, fill: string, o: Record<string, unknown> = {}) { return this.do('add_shape', { shape, name, x, y, width, height, fill, stroke: '#2a2433', stroke_width: 5, ...o }); }
  /** A table with a feast on it. */
  async feast(x: number, y: number, k = 1, eaten = false) {
    await this.do('add_prop', { kind: 'table', name: 'Table', x, y: y - 105 * k, width: 900 * k, height: 230 * k, colors: ['#8a5a3b'] });
    const top = y - 212 * k, at = (dx: number) => x + dx * k;
    await this.shape('ellipse', 'Plate', at(-250), top + 4, 190 * k, 34 * k, '#e8e2d6');
    if (!eaten) { await this.shape('ellipse', 'Roast', at(-262), top - 34 * k, 140 * k, 80 * k, '#b5682f'); await this.shape('ellipse', 'Drumstick', at(-190), top - 40 * k, 74 * k, 40 * k, '#c97b3a', { rotation: -28 }); await this.shape('ellipse', 'Bone', at(-158), top - 58 * k, 26 * k, 22 * k, '#fbf4e4'); } else await this.shape('ellipse', 'Bone', at(-250), top - 10 * k, 70 * k, 16 * k, '#fbf4e4', { rotation: 8 });
    await this.shape('rect', 'Jug', at(-60), top - 48 * k, 76 * k, 104 * k, '#6f7fa3', { corner_radius: 22 * k });
    await this.shape('ellipse', 'Cake plate', at(110), top + 4, 200 * k, 32 * k, '#e8e2d6');
    if (!eaten) { await this.shape('rect', 'Cake', at(110), top - 38 * k, 150 * k, 78 * k, '#7a4a35', { corner_radius: 10 }); await this.shape('rect', 'Icing', at(110), top - 72 * k, 158 * k, 26 * k, '#f3c6cf', { corner_radius: 12 }); for (const c of [-45, 0, 45]) await this.shape('ellipse', 'Cherry', at(110 + c), top - 94 * k, 24 * k, 24 * k, '#c8323a', { stroke_width: 4 }); }
    await this.shape('rect', 'Candle', at(290), top - 48 * k, 26 * k, 96 * k, '#f7efd9', { corner_radius: 6 }); await this.shape('ellipse', 'Glow', at(290), top - 112 * k, 150, 150, '#ffd98a', { stroke_width: 0, opacity: 0.3, loop: 'pulse' }); await this.shape('ellipse', 'Flame', at(290), top - 112 * k, 18 * k, 34 * k, '#ffb03a', { stroke_width: 3, loop: 'pulse' });
  }
}

// ---------------------------------------------------------------- The story

await scene('Once upon a time', 'valley', { note: 'Sunrise over the road to Bremen. The title.', transition: 'cut', lead: 5.2, push: [960, 560, 1.08, 960, 520, 1] }, async (s) => {
  await s.do('add_text', { text: 'The Town Musicians', name: 'Title', x: 960, y: 215, size: 132, font: 'serif', weight: 800, color: '#fff6df', outline: '#4a2740', start: 0.6, enter: 'up', enter_seconds: 0.9, exit: 'fade' });
  await s.do('add_text', { text: 'of Bremen', name: 'Title 2', x: 960, y: 365, size: 132, font: 'serif', weight: 800, color: '#fff6df', outline: '#4a2740', start: 1.1, enter: 'up', enter_seconds: 0.9 });
  await s.do('add_text', { text: 'after the Brothers Grimm', name: 'Credit', x: 960, y: 478, size: 46, font: 'serif', weight: 700, color: '#5a2f4a', start: 2, enter: 'fade' });
  for (const [who, x] of [['Donkey', -200], ['Dog', -470], ['Cat', -690], ['Rooster', -880]] as const) { await s.put(who, { x, y: 985, scale: S[who] * 0.8, action: 'walk', expression: 'happy' }); s.cue(who, 3.6, { action: 'walk', move_to_x: x + 1900, move_seconds: 11 }); }
  await s.sound('birds', 0.3, { seconds: 9, volume: 0.35 });
  await s.say('Narrator', 'Once upon a time, four old friends set out to become musicians. This is the story of how they nearly got there.');
});

await scene('The mill', 'mill', { note: 'The miller has no more use for the old donkey, who has an idea.', push: [960, 540, 1, 1000, 600, 1.12] }, async (s) => {
  await s.put('Donkey', { x: 1160, action: 'sad', expression: 'sad' }); await s.put('Miller', { x: 760, facing: 'right', expression: 'angry' });
  await s.say('Narrator', 'A donkey had carried sacks to the mill for many a long year. But now he was old, and his back was stiff.');
  await s.say('Miller', 'That donkey eats more than he carries! Tomorrow, he goes.', { expression: 'angry', then: 'idle' });
  s.cue('Miller', s.now, { action: 'walk', move_to_x: -260, move_seconds: 3.4 }); await s.sound('footsteps', s.now, { seconds: 2.6, volume: 0.4 });
  s.cue('Donkey', s.now + 0.2, { expression: 'worried', action: 'idle' }); s.wait(0.9);
  await s.say('Donkey', 'Tomorrow? Then I had better go today.', { act: 'talk', then: 'think', gap: 0.7 });
  await s.say('Donkey', 'I know! I will walk to Bremen, and be a town musician!', { act: 'talk', expression: 'happy', then: 'cheer' });
  await s.sound('donkey', s.now, { character: 'Donkey', volume: 0.4 }); s.wait(1.6);
  s.cue('Donkey', s.now, { action: 'walk', move_to_x: 2300, move_seconds: 4.6 }); s.wait(2.6);
}, 0.2);

await scene('The dog', 'road', { note: 'An old hunting dog lies panting by the road.', push: [960, 540, 1, 1040, 620, 1.16] }, async (s) => {
  await s.put('Dog', { x: 1300, facing: 'left', action: 'sleep', expression: 'sad' }); await s.put('Donkey', { x: -300, action: 'walk', expression: 'happy' });
  s.cue('Donkey', 0, { action: 'walk', move_to_x: 760, move_seconds: 4.6 }); s.cue('Donkey', 4.6, { action: 'idle' }); s.cue('Dog', 3.6, { action: 'sit', expression: 'worried' });
  await s.say('Narrator', 'He had not gone far when he found an old hunting dog beside the road, panting as if he had run all day.');
  await s.say('Donkey', 'Why are you puffing so, old fellow?');
  await s.say('Dog', 'I am too old to hunt, so my master has no use for me. I ran away! But how shall I earn my supper now?', { act: 'sit', then: 'sit', expression: 'sad' });
  await s.say('Donkey', 'Come to Bremen with me! I shall play the lute, and you can beat the drum.', { expression: 'happy' });
  s.cue('Dog', s.now - 0.2, { action: 'jump', expression: 'happy' }); await s.sound('dog', s.now, { character: 'Dog', volume: 0.42 }); s.wait(1.3);
  await s.say('Dog', 'The drum? Oh, I like the sound of that!', { expression: 'happy' });
  s.cue('Donkey', s.now, { action: 'walk', move_to_x: 1900, move_seconds: 5 }); s.cue('Dog', s.now, { action: 'walk', move_to_x: 2440, move_seconds: 5, facing: 'right' }); s.wait(2.2);
}, 0.2);

await scene('The cat', 'cottage', { note: 'A cat with a face like three days of rain.', push: [960, 540, 1, 1080, 620, 1.16] }, async (s) => {
  await s.put('Cat', { x: 1420, facing: 'left', action: 'sit', expression: 'sad' }); await s.put('Donkey', { x: -140, action: 'walk', expression: 'happy' }); await s.put('Dog', { x: -480, action: 'walk', expression: 'happy' });
  s.cue('Donkey', 0, { action: 'walk', move_to_x: 940, move_seconds: 4.6 }); s.cue('Donkey', 4.6, { action: 'idle' }); s.cue('Dog', 0, { action: 'walk', move_to_x: 540, move_seconds: 4.6 }); s.cue('Dog', 4.6, { action: 'idle' });
  await s.say('Narrator', 'Before long they met a cat, sitting by the path with a face like three days of rain.');
  await s.say('Donkey', 'What has gone wrong with you, old whiskers?');
  await s.say('Cat', 'My teeth are worn, and I would rather nap by the stove than chase mice. So my mistress chased me instead!', { act: 'sit', then: 'sit', expression: 'angry' });
  await s.say('Dog', 'Come with us to Bremen! You know all about night music.', { expression: 'happy' });
  s.cue('Cat', s.now, { expression: 'happy', action: 'idle' });
  await s.say('Cat', 'Night music? That is what I do best.', { expression: 'happy' });
  await s.sound('cat', s.now, { character: 'Cat', volume: 0.38 }); s.wait(1.1);
  for (const [who, x] of [['Cat', 2700], ['Donkey', 2200], ['Dog', 1800]] as const) s.cue(who, s.now, { action: 'walk', move_to_x: x, move_seconds: 5.2, facing: 'right' }); s.wait(2.2);
}, 0.2);

await scene('The rooster', 'farm', { note: 'A rooster crows with all his might, because the cook is coming.', push: [960, 540, 1, 1060, 590, 1.12] }, async (s) => {
  await s.put('Rooster', { x: 1238, y: 488, facing: 'left', expression: 'worried' });
  for (const [who, from, to] of [['Donkey', -140, 900], ['Dog', -520, 540], ['Cat', -820, 270]] as const) { await s.put(who, { x: from, action: 'walk', expression: 'happy' }); s.cue(who, 0, { action: 'walk', move_to_x: to, move_seconds: 4.8 }); s.cue(who, 4.8, { action: 'idle' }); }
  await s.sound('rooster', 0.5, { character: 'Rooster', volume: 0.32 }); s.cue('Rooster', 0.5, { action: 'cheer' }); s.cue('Rooster', 3, { action: 'idle' }); s.now = 3.1;
  await s.say('Narrator', 'At a farmyard gate sat a rooster, crowing with all his might.');
  await s.say('Donkey', 'Your crowing goes right through me! Whatever is the matter?', { expression: 'surprised' });
  await s.say('Rooster', 'Guests are coming on Sunday, and the cook wants me in the soup! So I am crowing while I still can.', { expression: 'worried', act: 'wave' });
  s.cue('Donkey', s.now, { expression: 'happy' });
  await s.say('Cat', 'Soup? Nonsense! Come with us. There is something better than soup to be found anywhere.', { expression: 'happy' });
  await s.say('Rooster', 'Then off to Bremen we go!', { expression: 'happy', act: 'cheer' });
  s.cue('Rooster', s.now, { action: 'jump', move_to_x: 1330, move_to_y: G, move_seconds: 0.9 }); s.cue('Rooster', s.now + 0.95, { action: 'idle', facing: 'right' }); await s.sound('whoosh', s.now, { volume: 0.35 }); s.wait(1.2);
}, 0.3);

await scene('On the road', 'dusk', { note: 'Four friends walk until evening.', tint: '#f0c9b8', push: [900, 560, 1.12, 1020, 560, 1.12] }, async (s) => {
  for (const [who, x] of [['Rooster', 760], ['Donkey', 430], ['Dog', 30], ['Cat', -300]] as const) { await s.put(who, { x, y: 985, action: 'walk', expression: 'happy' }); s.cue(who, 0, { action: 'walk', move_to_x: x + 1050, move_seconds: 9.5 }); }
  await s.sound('footsteps', 0, { seconds: 8.5, volume: 0.25 });
  await s.say('Narrator', 'So the four of them walked on together. But Bremen is a long way off, and by evening they had only come as far as the forest.');
}, 0.5);

await scene('The great tree', 'tree', { note: 'The rooster sees a light far away.', tint: '#b3bbe8', push: [960, 540, 1, 960, 500, 1.06] }, async (s) => {
  await s.put('Donkey', { x: 420, y: 1000, action: 'sleep', expression: 'sleepy' }); await s.put('Dog', { x: 1400, y: 1000, facing: 'left', action: 'sleep', expression: 'sleepy' });
  await s.put('Cat', { x: 1120, y: 446, facing: 'right', action: 'sit', expression: 'sleepy' }); await s.put('Rooster', { x: 440, y: 246, scale: 1.12, facing: 'left', action: 'idle' });
  await s.sound('crickets', 0, { seconds: 24, volume: 0.35 });
  await s.say('Narrator', 'The donkey and the dog lay down beneath a great tree. The cat settled in the branches, and the rooster flew up highest of all.');
  s.cue('Rooster', s.now, { facing: 'right', expression: 'surprised', action: 'reach' }); await s.sound('sparkle', s.now, { volume: 0.35 }); s.wait(0.9);
  await s.say('Rooster', 'Friends! I can see a light, far away!', { act: 'cheer', expression: 'surprised' });
  s.cue('Donkey', s.now - 1.2, { action: 'idle', expression: 'surprised' }); s.cue('Dog', s.now - 0.7, { action: 'sit', expression: 'happy' }); s.cue('Cat', s.now - 0.9, { expression: 'happy' });
  await s.say('Donkey', 'Then there must be a house. Let us go, for this is a poor sort of bed.');
  await s.say('Dog', 'And a bone or two would do me good.', { act: 'sit', then: 'idle', expression: 'happy' });
}, 0.5);

await scene('The house in the forest', 'house', { note: 'The donkey looks in at the window.', tint: '#b3bbe8' }, async (s) => {
  for (const [who, from, to] of [['Donkey', -160, 1100], ['Dog', -520, 720], ['Cat', -800, 450], ['Rooster', -1010, 230]] as const) { await s.put(who, { x: from, action: 'walk' }); s.cue(who, 0, { action: 'walk', move_to_x: to, move_seconds: 5.6 }); s.cue(who, 5.6, { action: 'idle' }); }
  s.window({ scale: 1.05, x: W / 2, y: 540 }, NEAR); await s.do('animate', { layer: 'Set', keys: [{ at: 0, x: W / 2, y: 540, scale: 1.05 }, { at: 6, ...NEAR }] });
  await s.sound('crickets', 0, { seconds: 22, volume: 0.25 });
  await s.say('Narrator', 'The light grew bigger and brighter, until they stood before a house in the forest. The donkey was the tallest, so he looked in at the window.');
  s.cue('Donkey', s.now - 1.2, { action: 'reach', expression: 'surprised' });
  await s.say('Rooster', 'What do you see, grey one?', { expression: 'surprised' });
  await s.say('Donkey', 'I see a table full of good things to eat. And robbers sitting round it, enjoying themselves!', { act: null, expression: 'surprised' });
}, 0.5);

await scene('The robbers', 'parlour', { note: 'The robbers feast on what they have stolen.', transition: 'iris', seconds: 0.8, push: [960, 540, 1, 1000, 600, 1.12] }, async (s) => {
  await s.put('Second robber', { x: 700, y: 930, action: 'talk', expression: 'happy' }); await s.put('Captain', { x: 1010, y: 930, facing: 'left', action: 'idle', expression: 'happy' }); await s.put('Robber', { x: 1290, y: 930, facing: 'left', action: 'talk', expression: 'happy' });
  await s.feast(1000, 1010, 1.05);
  for (const [i, x] of [1540, 1590, 1640, 1565, 1615, 1590].entries()) await s.shape('ellipse', 'Coin', x, 985 - Math.floor(i / 3) * 0 - (i > 2 ? 22 : 0) - (i > 4 ? 22 : 0), 58, 26, '#f2c14e', { stroke_width: 4 });
  await s.sound('fire', 0, { seconds: 14, volume: 0.35 });
  await s.say('Captain', 'Eat up, lads! Nobody will ever find us here!', { expression: 'happy' });
  await s.say('Robber', 'More cake, captain! It tastes even better when it is stolen!', { expression: 'happy' });
  s.cue('Second robber', s.now, { action: 'cheer' }); s.cue('Captain', s.now, { action: 'cheer' }); s.wait(1);
}, 0.4);

await scene('The plan', 'house', { note: 'Dog on donkey, cat on dog, rooster on top.', tint: '#b3bbe8', view: NEAR, transition: 'iris', seconds: 0.8, push: [900, 540, 1, 960, 540, 1.05] }, async (s) => {
  s.window(NEAR);
  const x = 1130, y = [G, G - back('Donkey'), G - back('Donkey') - back('Dog'), G - back('Donkey') - back('Dog') - back('Cat')];
  await s.put('Donkey', { x, expression: 'happy' }); await s.put('Dog', { x: 760, expression: 'happy' }); await s.put('Cat', { x: 500, expression: 'happy' }); await s.put('Rooster', { x: 290, expression: 'happy' });
  await s.say('Narrator', 'So they put their heads together and made a plan. The donkey stood beneath the window.', { gap: 0.2 });
  let i = 0;
  for (const [who, text, to] of [['Dog', 'The dog jumped onto the donkey.', x - 18], ['Cat', 'The cat climbed onto the dog.', x - 10], ['Rooster', 'And the rooster flew up, and perched on top of them all.', x - 6]] as const) {
    i++; const line = await s.say('Narrator', text, { gap: 0.15 }); const at = line.from + 0.35;
    s.cue(who, at, { action: 'jump', move_to_x: to, move_to_y: y[i], move_seconds: 0.95 }); s.cue(who, at + 1, { action: 'idle' }); await s.sound(who === 'Rooster' ? 'whoosh' : 'jump', at + 0.2, { volume: 0.4 });
    s.cue('Donkey', at + 1, { expression: i === 1 ? 'worried' : 'surprised' }); s.now = Math.max(s.now, at + 1.3);
  }
  s.cue('Donkey', s.now, { expression: 'happy' });
  await s.say('Donkey', 'Ready? One. Two. Three!', { act: null, expression: 'happy', gap: 0.05 });
}, 0.05);

await scene('The concert', 'house', { note: 'All four make music at once.', tint: '#c3caf2', view: NEAR, transition: 'cut', lead: 0, push: [1130, 515, 1.05, 1160, 500, 1.15] }, async (s) => {
  s.window(NEAR); await s.stack(1130);
  for (const [who, effect, at, volume] of [['Donkey', 'donkey', 0.05, 0.5], ['Dog', 'dog', 0.3, 0.42], ['Dog', 'dog', 1.8, 0.42], ['Cat', 'cat', 0.5, 0.34], ['Cat', 'cat', 1.75, 0.34], ['Rooster', 'rooster', 0.6, 0.32]] as const) await s.sound(effect, at, { character: who, volume });
  for (const who of ['Dog', 'Cat', 'Rooster']) s.cue(who, 0.1, { action: who === 'Rooster' ? 'cheer' : 'dance', expression: 'happy' }); s.cue('Donkey', 0.1, { action: 'talk', expression: 'happy' });
  const notes = [['♪', 820, 520, '#ffd166'], ['♫', 700, 330, '#ff9f7a'], ['♪', 900, 210, '#9fe0c0'], ['♫', 1370, 250, '#ffd166'], ['♪', 1480, 760, '#ff9f7a'], ['♫', 640, 720, '#9fe0c0'], ['♪', 1330, 100, '#ffb3d1'], ['♫', 1620, 380, '#ffb3d1']] as const;
  for (const [i, [text, x, y, color]] of notes.entries()) await s.do('add_text', { text, name: `Note ${i + 1}`, x, y, size: 110 + (i % 3) * 30, color, outline: '#2a2433', pinned: false, rotation: i % 2 ? 12 : -10, start: 0.15 + i * 0.22, enter: 'pop', loop: 'float' });
  s.now = 3.1;
}, 0);

await scene('Run!', 'parlour', { note: 'The robbers think it is a ghost, and run.', transition: 'cut', lead: 0, push: [960, 540, 1.04, 960, 540, 1] }, async (s) => {
  await s.put('Second robber', { x: 700, y: 930, expression: 'surprised' }); await s.put('Captain', { x: 1010, y: 930, facing: 'left', expression: 'surprised' }); await s.put('Robber', { x: 1290, y: 930, facing: 'left', expression: 'surprised' });
  await s.feast(1000, 1010, 1.05);
  await s.sound('crash', 0.05, { volume: 0.75 }); for (const w of ['Second robber', 'Captain', 'Robber']) s.cue(w, 0.05, { action: 'jump', expression: 'surprised' });
  await s.do('add_shape', { shape: 'star', name: 'Crash', x: 1045, y: 520, width: 620, height: 620, sides: 12, fill: '#ffe08a', stroke: '#c8502e', stroke_width: 14, end: 0.55, enter: 'pop', enter_seconds: 0.15, exit: 'fade', exit_seconds: 0.2 });
  s.now = 0.9;
  await s.say('Robber', 'A ghost! A ghost!', { act: 'cheer', expression: 'surprised', gap: 0.05 });
  const run = s.now; await s.say('Captain', 'Run for your lives!', { act: null, expression: 'worried' });
  for (const [w, x, k] of [['Robber', 2300, 0], ['Captain', 2400, 0.25], ['Second robber', 2300, 0.5]] as const) s.cue(w, run + k, { action: 'run', move_to_x: x, move_seconds: 1.9 + (w === 'Second robber' ? 0.6 : 0) }); await s.sound('footsteps', run, { seconds: 2.4, volume: 0.6 });
  s.now = Math.max(s.now, run + 2.5); const enter = s.now - 0.2;
  for (const [w, x, k] of [['Rooster', 330, 0], ['Cat', 560, 0.45], ['Dog', 840, 0.9], ['Donkey', 1180, 1.35]] as const) { await s.put(w, { x: 1045, y: 640, expression: 'happy', behind: 'Table', start: enter + k }); s.cue(w, enter + k, { action: 'jump', move_to_x: x, move_to_y: 930, move_seconds: 0.9 }); s.cue(w, enter + k + 1.05, { action: 'cheer' }); await s.sound('jump', enter + k, { volume: 0.3 }); }
  await s.sound('door', enter - 0.6, { volume: 0.5 }); s.now = enter + 4;
}, 0.4);

await scene('Supper', 'parlour', { note: 'The four friends eat as if for a month.', push: [960, 560, 1.05, 1000, 620, 1.16] }, async (s) => {
  await s.put('Donkey', { x: 1230, y: 930, facing: 'left', expression: 'happy' }); await s.put('Dog', { x: 770, y: 800, action: 'sit', expression: 'happy' }); await s.put('Cat', { x: 1000, y: 790, facing: 'left', action: 'sit', expression: 'love' });
  await s.feast(1000, 1010, 1.05); await s.put('Rooster', { x: 1385, y: 790, facing: 'left', expression: 'happy' });
  await s.sound('fire', 0, { seconds: 16, volume: 0.35 });
  await s.say('Narrator', 'And the four friends sat down to supper, and ate as if they would not eat again for a month.');
  await s.say('Dog', 'That was the best concert we have ever given!', { act: 'sit', then: 'sit', expression: 'happy' });
  await s.say('Cat', 'It was the only concert we have ever given.', { act: 'sit', then: 'sit', expression: 'neutral', gap: 0.6 });
  s.cue('Dog', s.now - 0.4, { expression: 'surprised' }); s.wait(0.4);
}, 0.6);

await scene('Good night', 'parlour_dark', { note: 'Everyone finds a bed.', tint: '#a4afea', transition: 'fade', seconds: 1, push: [960, 540, 1, 960, 520, 1.04] }, async (s) => {
  await s.put('Dog', { x: 1500, y: 930, facing: 'left', action: 'sleep' }); await s.put('Cat', { x: 560, y: 925, action: 'sleep' }); await s.put('Rooster', { x: 1180, y: 192, scale: 1.05, facing: 'left', action: 'sleep' });
  await s.sound('crickets', 0, { seconds: 14, volume: 0.25 });
  await s.say('Narrator', 'Then they put out the light, and each found the bed that suited him best. The dog lay behind the door. The cat curled up by the warm ashes. The rooster flew up to the beams. And the donkey lay down outside in the yard.');
}, 0.6);

await scene('In the forest', 'camp', { note: 'The captain sends one robber back.', tint: '#d3d8f4', push: [960, 540, 1, 960, 600, 1.14] }, async (s) => {
  await s.do('add_prop', { kind: 'campfire', name: 'Fire', x: 960, y: G - 60, width: 190, height: 190 });
  await s.put('Captain', { x: 640, action: 'think', expression: 'angry' }); await s.put('Robber', { x: 1270, facing: 'left', expression: 'worried' }); await s.put('Second robber', { x: 1560, facing: 'left', action: 'sit', expression: 'worried' });
  await s.sound('fire', 0, { seconds: 14, volume: 0.4 });
  await s.say('Narrator', 'Far away in the forest, the robbers saw that the light had gone out.');
  await s.say('Captain', 'We should not have let ourselves be frightened. You! Go back and look.', { act: 'point', expression: 'angry' });
  await s.say('Robber', 'Me? Why is it always me?', { expression: 'surprised', then: 'sad' });
}, 0.7);

await scene('The visitor', 'parlour_dark', { note: 'The cat’s eyes shine like coals.', tint: '#a4afea', transition: 'fade', seconds: 0.8, push: [960, 540, 1, 910, 560, 1.06] }, async (s) => {
  await s.put('Dog', { x: 1500, y: 930, facing: 'left', action: 'sleep' }); await s.put('Cat', { x: 560, y: 925, action: 'sleep' }); await s.put('Rooster', { x: 1180, y: 192, scale: 1.05, facing: 'left', action: 'sleep' });
  await s.put('Robber', { x: 1860, facing: 'left', action: 'walk', expression: 'worried' });
  s.cue('Robber', 0.4, { action: 'walk', move_to_x: 1040, move_seconds: 5.4 }); s.cue('Robber', 5.8, { action: 'idle' }); await s.sound('door', 0, { volume: 0.4 });
  await s.say('Narrator', 'The house was dark and quiet. Then he saw the cat’s two shining eyes, and took them for glowing coals.');
  const seen = 3.6; s.cue('Cat', seen, { action: 'idle', expression: 'surprised' });
  await s.say('Robber', 'Ah, good. I will light my candle.', { act: 'reach', expression: 'happy', gap: 0.1 });
  s.cue('Robber', s.now - 1.2, { action: 'reach', move_to_x: 830, move_seconds: 0.9 });
  s.cue('Cat', s.now, { action: 'jump', expression: 'angry', move_to_x: 770, move_to_y: 640, move_seconds: 0.45 }); { const until = s.now; s.lights.push(async () => { for (const [i, x] of [634, 675].entries()) await s.do('add_shape', { shape: 'ellipse', name: `Eye ${i + 1}`, x, y: 766, width: 24, height: 27, fill: '#ffcf3f', start: seen + 0.25, end: until, enter: 'fade', loop: 'pulse' }); }); }
  await s.sound('hiss', s.now - 0.05, { character: 'Cat', volume: 0.8 }); s.wait(0.45);
  s.cue('Cat', s.now, { action: 'dance' }); s.cue('Robber', s.now, { action: 'cheer', expression: 'surprised' }); s.wait(0.2);
  await s.say('Robber', 'Ow! Ow! Ow!', { act: 'cheer', expression: 'surprised', gap: 0 });
  s.cue('Cat', s.now, { action: 'jump', move_to_x: 560, move_to_y: 925, move_seconds: 0.5 }); s.cue('Cat', s.now + 0.6, { action: 'idle' });
  s.cue('Robber', s.now, { action: 'run', move_to_x: 1330, move_seconds: 1 }); s.cue('Dog', s.now + 0.2, { action: 'idle', expression: 'angry' });
  s.wait(0.95); await s.sound('dog', s.now, { character: 'Dog', volume: 0.55 }); s.cue('Dog', s.now, { action: 'jump', move_to_x: 1450, move_seconds: 0.4 }); s.cue('Dog', s.now + 0.9, { action: 'idle' }); s.cue('Robber', s.now, { action: 'kick', expression: 'surprised' }); s.wait(0.75);
  s.cue('Robber', s.now, { action: 'run', move_to_x: 2250, move_seconds: 1.3 }); s.wait(1);
}, 0.1);

await scene('The kick', 'house', { note: 'The donkey kicks and the rooster crows.', tint: '#b3bbe8', view: YARD, transition: 'cut', lead: 0.1 }, async (s) => {
  await s.put('Donkey', { x: 860, y: 985, facing: 'right', action: 'sleep' }); await s.put('Rooster', { x: 1400, y: 246, scale: 1.15, facing: 'left', expression: 'surprised' }); await s.put('Robber', { x: 1500, y: 975, facing: 'left', action: 'run', expression: 'surprised' });
  s.cue('Robber', 0, { action: 'run', move_to_x: 640, move_seconds: 1.6 }); s.cue('Donkey', 0.7, { action: 'idle', expression: 'angry' }); s.cue('Donkey', 1.35, { action: 'kick' }); s.cue('Donkey', 2.2, { action: 'idle' });
  await s.sound('footsteps', 0, { seconds: 1.5, volume: 0.6 }); await s.sound('hit', 1.72, { volume: 0.9 }); await s.sound('boing', 1.8, { volume: 0.5 });
  s.cue('Robber', 1.7, { action: 'cheer', move_to_x: -350, move_to_y: 330, move_seconds: 1.1 }); s.cue('Rooster', 2.5, { action: 'cheer', expression: 'happy' }); await s.sound('rooster', 2.5, { character: 'Rooster', volume: 0.4 }); s.cue('Donkey', 2.6, { expression: 'happy' });
  s.now = 5;
}, 0.2);

await scene('What the robber saw', 'camp', { note: 'He tells the captain what lives in the house.', tint: '#d3d8f4', push: [960, 540, 1, 960, 540, 1.03] }, async (s) => {
  await s.do('add_prop', { kind: 'campfire', name: 'Fire', x: 880, y: G - 60, width: 170, height: 170 });
  await s.put('Captain', { x: 420, expression: 'surprised' }); await s.put('Second robber', { x: 160, expression: 'worried' }); await s.put('Robber', { x: 1900, facing: 'left', action: 'run', expression: 'surprised' });
  s.cue('Robber', 0, { action: 'run', move_to_x: 640, move_seconds: 1.4 }); s.cue('Robber', 1.4, { action: 'talk' }); s.now = 1.5;
  await s.do('add_shape', { shape: 'ellipse', name: 'Thought', x: 1420, y: 430, width: 820, height: 700, fill: '#f4f0fb', stroke: '#2a2433', stroke_width: 6, start: 1.6, enter: 'pop' });
  for (const [i, [x, y, r]] of ([[1010, 700, 90], [900, 770, 54], [820, 800, 32]] as const).entries()) await s.do('add_shape', { shape: 'ellipse', name: `Bubble ${i + 1}`, x, y, width: r, height: r * 0.86, fill: '#f4f0fb', stroke: '#2a2433', stroke_width: 5, start: 1.5, enter: 'pop' });
  const tales = [
    ['Witch', 'Captain! In that house sits a horrible witch. She hissed at me, and scratched me with her long nails!', 'wave', 1.15],
    ['Man with a knife', 'By the door stands a man with a knife, who stabbed me in the leg!', 'point', 0.98],
    ['Monster', 'In the yard lies a black monster, who hit me with a wooden club!', 'cheer', 0.98],
    ['Judge', 'And up on the roof sits a judge, who called out: bring the rascal here to me!', 'point', 1.15],
  ] as const;
  for (const [who, text, action, scale] of tales) {
    const line = await s.say('Robber', text, { act: who === 'Monster' ? 'wave' : 'talk', expression: 'worried', gap: 0.3 }), from = line.from + (who === 'Witch' ? 1.2 : 0.25);
    await s.do('place_character', { character: who, x: 1420, y: 735, scale, facing: 'left', action, expression: 'angry', start: from, end: line.to + 0.28, enter: 'pop', exit: 'fade', exit_seconds: 0.25 });
    if (who === 'Man with a knife') await s.do('add_shape', { shape: 'polygon', sides: 3, name: 'Knife', x: 1198, y: 464, width: 34, height: 96, rotation: -90, fill: '#cfd6e2', stroke: '#2a2433', stroke_width: 5, start: from, end: line.to + 0.28, enter: 'pop', exit: 'fade' });
  }
  s.cue('Captain', s.now - 2, { action: 'cheer', expression: 'worried' });
  const gone = Math.round((s.now + 0.3) * 100) / 100;
  await s.say('Captain', 'Then they can keep the house! We are never going back!', { expression: 'worried', act: 'wave' });
  for (const [w, k] of [['Captain', 0], ['Second robber', 0.2], ['Robber', 0.1]] as const) s.cue(w, s.now + k, { action: 'run', move_to_x: -500, move_seconds: 1.4 }); await s.sound('footsteps', s.now, { seconds: 1.5, volume: 0.5 });
  for (const n of ['Thought', 'Bubble 1', 'Bubble 2', 'Bubble 3']) await s.do('update_layer', { layer: n, end: gone, exit: 'pop' }); s.wait(1.5);
}, 0.2);

await scene('Morning', 'morning', { note: 'They stay. Bremen can wait.', transition: 'fade', seconds: 1, view: { scale: 1.1, x: 960, y: 594 }, push: [980, 505, 1.08, 960, 540, 1] }, async (s) => {
  for (const [who, x] of [['Donkey', 760], ['Dog', 380], ['Cat', 1090]] as const) await s.put(who, { x, y: 985, facing: who === 'Cat' ? 'left' : 'right', expression: 'happy' }); await s.put('Rooster', { x: 1440, y: 238, scale: 1.15, facing: 'left', expression: 'happy' });
  await s.sound('birds', 0, { seconds: 24, volume: 0.35 });
  await s.say('Narrator', 'From that day on, the robbers never dared go near the house again. And the four musicians liked it so well that they stayed.');
  await s.say('Dog', 'But what about Bremen?', { expression: 'surprised' });
  await s.say('Cat', 'Bremen can wait.', { expression: 'happy', gap: 0.6 });
  s.cue('Rooster', s.now, { action: 'cheer' }); await s.sound('rooster', s.now, { character: 'Rooster', volume: 0.28 }); for (const w of ['Donkey', 'Dog', 'Cat']) s.cue(w, s.now + 0.3, { action: 'dance' });
  s.wait(1.6);
  await s.say('Narrator', 'And if they have not left since, then they are playing there still.', { gap: 1 });
  await s.do('add_text', { text: 'The End', name: 'The End', x: 640, y: 290, size: 170, font: 'serif', weight: 800, color: '#fff6df', outline: '#4a2740', start: Math.round((s.now - 0.6) * 100) / 100, enter: 'pop' });
  s.wait(3.4);
}, 0.6);

// ---------------------------------------------------------------- Music, from scene to scene
const at = (name: string) => { const p = d.h.store.project; return spans(p)[p.scenes.findIndex((s) => s.name === name)].start / 24; }, total = spans(d.h.store.project).at(-1)!, end = (total.start + d.h.store.project.scenes.at(-1)!.duration) / 24;
const tunes = { road: await d.music('music-road', THEMES.road, 120), night: await d.music('music-night', THEMES.night, 120) };
for (const [tune, from, to, volume] of [['road', 0, at('The great tree') + 1, 0.3], ['night', at('The great tree'), at('The concert'), 0.28], ['road', at('Run!') + 6, at('Good night') + 0.6, 0.28], ['night', at('Good night'), at('The visitor') + 7, 0.26], ['night', at('What the robber saw'), at('Morning') + 0.5, 0.26], ['road', at('Morning'), end, 0.34]] as const) {
  const asset = tunes[tune]; if (!asset) { await d.do('add_sound', { music: tune === 'road' ? 'comic' : 'mysterious', at: from, seconds: to - from, volume: 0.35, fade_in: 0.6, fade_out: 1.4 }); continue; }
  const long = d.h.store.project.assets.find((a) => a.id === asset)!.seconds ?? 60;
  // A tune shorter than its stretch of the film starts again, faded over.
  for (let t = from; t < to - 1; t += long - 2) await d.do('add_sound', { asset, track: 'music', at: t, seconds: Math.min(long, to - t), volume, fade_in: t === from ? 0.6 : 2, fade_out: 1.8 });
}

for (const i of checkFilm(d.h.store.project)) console.log(`${i.level}: ${i.scene ?? ''} ${i.text}`);
const p = d.h.store.project; spans(p).forEach((x, i) => console.log(`${(x.start / 24).toFixed(1).padStart(6)}  ${p.scenes[i].name} (${(p.scenes[i].duration / 24).toFixed(1)} s)`));
console.log(`${end.toFixed(1)} s, ${p.scenes.length} scenes, ${p.audio.filter((c) => c.text).length} lines. Spent now: $${d.spent.toFixed(3)}. Paid so far: $${Object.values(d.manifest).reduce((n, m) => n + (m.cost_usd ?? 0), 0).toFixed(3)}.`);
if (d.missing.length) console.log(`Without real material: ${d.missing.length} pieces${d.missing.length < 12 ? `: ${d.missing.join(', ')}` : ''}.`);
if (has('light')) { // A smaller film file, for the site: the same sounds at a lower rate
  const { spawnSync } = await import('node:child_process');
  for (const a of p.assets.filter((x) => x.kind === 'audio')) {
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', ...(a.name.startsWith('music') ? ['-b:a', '96k'] : ['-ac', '1', '-b:a', '56k']), '-f', 'mp3', 'pipe:1'], { input: d.h.material.get(a.id), maxBuffer: 1 << 26 });
    if (r.status === 0) { d.h.material.set(a.id, new Uint8Array(r.stdout)); d.h.store.update('Make a sound smaller', (x) => { x.assets.find((y) => y.id === a.id)!.size = r.stdout.length; }); }
  }
}
await d.h.flush();
if (has('frames')) { // Pictures of the film for a look: --frames DIR [--every 2] [--only "The cat"]
  const { mkdirSync, writeFileSync } = await import('node:fs'), dir = value('frames')!, every = Number(value('every') ?? 3), only = value('only'); mkdirSync(dir, { recursive: true });
  for (const [i, s] of p.scenes.entries()) if (!only || s.name === only) for (let t = 0.8; t < s.duration / 24; t += every) writeFileSync(join(dir, `${String(i + 1).padStart(2, '0')}-${t.toFixed(1).padStart(5, '0')}.jpg`), Buffer.from((await d.h.renderFrame(i, Math.round(t * 24), 640)).data, 'base64'));
}
if (value('sound')) { const { mixdown, toWav } = await import('../../src/engine/mix.ts'); (await import('node:fs')).writeFileSync(value('sound')!, toWav(mixdown(p, (id) => d.h.sound(id)))); }
if (value('render')) { let last = 0; await d.h.render(value('render')!, Number(value('height') ?? 1080), (n, all) => { const k = Math.floor((n / all) * 10); if (k > last) { last = k; console.log(`${k * 10}%`); } }); }
if (d.failed.length) process.exitCode = 1;

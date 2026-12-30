/** What happens in The Bell, second by second. x is to the right and z towards the viewer, both in metres. The bell hangs at 8.2, 0. */
const LIN = { name: 'Lin', cast: 'brawler', height: 1.62, heads: 6, bulk: 0.95, wears: 'vest', sleeves: 'none', top: '#2f7fb8', bottom: '#f3ead6', trousers: 'loose', footwear: 'wraps', shoes: '#c94f3a', accent: '#c8412f', hair: '#2a1c28', hair_style: 'ponytail', eyes: '#5a3a22', skin: '#eeb48a', headband: true, belt: true, scarf: false, gloves: false, weapon: 'none' };
const ABBOT = { name: 'Abbot', cast: 'monk', height: 2.02, heads: 6.1, bulk: 1.95, wears: 'gi', sleeves: 'wide', top: '#e8a13a', bottom: '#a4502c', trousers: 'wide', footwear: 'wraps', shoes: '#d9b27a', accent: '#8c3324', hair_style: 'bald', eyes: '#3a2a20', skin: '#d99a6c', belt: true, scarf: false, headband: false, weapon: 'none' };
const DAWN = { ground: 'none', sky: 'sun', sky_top: '#7fb6cf', sky_bottom: '#ffe3b8', far: '#a9b9c6', light_from: -48, light_up: 34, shadow: '#3a3560', shadow_depth: 0.4 };
const STYLE = { line: 3.4, ink: '#1c1420', dust: '#e9dcc6', sparks: '#ffd666', glow: '#ffb03a' };
export interface Scene { name: string; seconds: number; fight: Record<string, unknown>; words?: Record<string, unknown>[]; /** Shots of our own for a stretch of the scene, in place of those that the studio cut by itself. */ own?: { from: number; to: number; shots: Record<string, unknown>[] }[] }
export const SCENES: Scene[] = [
  { name: 'Dawn', seconds: 9, words: [{ text: 'The Bell', x: 960, y: 930, size: 170, color: '#7a2a1e', font: 'serif', weight: 900, start: 0.5, end: 3 }], fight: {
    fighters: [{ ...LIN, at: [-10.6, 0.3], faces: 90 }, { ...ABBOT, at: [4.6, -5.4], faces: 0 }],
    beats: [{ at: 0, who: 'Lin', does: 'run', goal: [1.7, 0.2], seconds: 4.4 }, { at: 0, who: 'Abbot', does: 'stand' }, { at: 2.6, who: 'Abbot', does: 'leap', goal: [4.2, 0.1], power: 2.2 }, { at: 4.5, who: 'Lin', does: 'backstep' }, { at: 5.4, who: 'Lin', does: 'stand' }, { at: 5.6, who: 'Abbot', does: 'stand' }, { at: 7.4, who: 'Lin', does: 'guard' }, { at: 7.9, who: 'Abbot', does: 'guard' }],
    camera: [{ at: 0, view: 'free', camera_at: [-3.6, 5.4, 9.4], look_at: [1.6, 2.2, -3.4], lens: 25, push: 0.22 }, { at: 3.0, view: 'free', camera_at: [10.3, 1.15, 1.3], look_at: [0, 1.45, 0], lens: 26, push: 0.05 }, { at: 5.3, view: 'free', camera_at: [-1.6, 0.6, 1.5], look_at: [6, 2.0, -0.4], lens: 28, push: 0.08 }, { at: 7.3, view: 'close', on: 'Lin', lens: 55, push: 0.16 }],
  } },
  { name: 'The test', seconds: 14.5, fight: {
    fighters: [{ ...LIN, at: [0.4, 0.2] }, { ...ABBOT, at: [3.4, 0.1] }],
    beats: [{ at: 0.9, who: 'Lin', does: 'jab', to: 'Abbot', result: 'blocked' }, { at: 1.4, who: 'Lin', does: 'cross', to: 'Abbot', result: 'blocked' }, { at: 2.0, who: 'Lin', does: 'hook', to: 'Abbot', result: 'dodged' }, { at: 2.9, who: 'Lin', does: 'roundhouse', to: 'Abbot', result: 'caught' }, { at: 4.6, who: 'Abbot', does: 'palm', to: 'Lin', result: 'launched', power: 1.5 },
      { at: 6.9, who: 'Lin', does: 'dash', to: 'Abbot', seconds: 0.4 }, { at: 7.9, who: 'Lin', does: 'flurry', to: 'Abbot', seconds: 1.5 }, { at: 9.9, who: 'Lin', does: 'spin_kick', to: 'Abbot', result: 'blocked', power: 1.2 }, { at: 11.8, who: 'Abbot', does: 'shoulder_throw', to: 'Lin' }],
    slow_motion: [{ at: 2.75, seconds: 0.9, speed: 0.35 }],
  }, own: [{ from: 6.4, to: 10.6, shots: [{ at: 6.5, view: 'over', on: 'Abbot', with: 'Lin', lens: 32 }, { at: 7.35, view: 'side', lens: 32, nearer: 1.25, push: 0.12 }, { at: 9.5, view: 'low', lens: 24 }] }] },
  { name: 'Up', seconds: 13, fight: {
    fighters: [{ ...LIN, at: [-1.6, 0.4] }, { ...ABBOT, at: [1.4, 0.1] }],
    beats: [{ at: 0, who: 'Lin', does: 'charge', seconds: 1.2 }, { at: 0.2, who: 'Abbot', does: 'taunt' }, { at: 2.6, who: 'Abbot', does: 'hook', to: 'Lin', result: 'dodged' }, { at: 3.4, who: 'Lin', does: 'uppercut', to: 'Abbot', result: 'launched', power: 1.7 }, { at: 3.95, who: 'Lin', does: 'cross', to: 'Abbot' }, { at: 4.45, who: 'Lin', does: 'roundhouse', to: 'Abbot' }, { at: 5.25, who: 'Lin', does: 'axe_kick', to: 'Abbot', result: 'slammed', power: 1.5 },
      { at: 8.2, who: 'Abbot', does: 'palm', to: 'Lin', result: 'dodged' }, { at: 9.0, who: 'Lin', does: 'wall_flip', to: 'Abbot' }, { at: 11.6, who: 'Lin', does: 'front_kick', to: 'Abbot', result: 'blocked', power: 1.3 }],
    slow_motion: [{ at: 4.95, seconds: 0.7, speed: 0.35 }],
  } },
  { name: 'The bell', seconds: 14, fight: {
    fighters: [{ ...LIN, at: [0.2, 0.1] }, { ...ABBOT, at: [3.2, 0] }],
    beats: [{ at: 0.9, who: 'Lin', does: 'cross', to: 'Abbot', result: 'clashed' }, { at: 2.7, who: 'Abbot', does: 'dive_punch', to: 'Lin', result: 'dodged' }, { at: 3.6, who: 'Lin', does: 'elbow', to: 'Abbot', power: 1.2 }, { at: 5.0, who: 'Lin', does: 'flying_kick', to: 'Abbot', result: 'launched', power: 3.4 }, { at: 6.8, who: 'Lin', does: 'stand' }, { at: 9.6, who: 'Abbot', does: 'stand' }, { at: 10.9, who: 'Lin', does: 'kneel' }],
    slow_motion: [{ at: 4.55, seconds: 0.8, speed: 0.25 }],
  }, own: [{ from: 5.1, to: 99, shots: [{ at: 5.25, view: 'free', camera_at: [1.8, 0.85, 2.0], look_at: [8, 1.75, -0.1], lens: 24, push: 0.12 }, { at: 7.1, view: 'free', camera_at: [3.2, 1.7, -2.5], look_at: [7.4, 1.0, 0.1], lens: 30, push: 0.1 }, { at: 8.7, view: 'close', on: 'Lin', lens: 55, push: 0.12 }, { at: 10.2, view: 'free', camera_at: [-3.4, 2.4, 6.8], look_at: [3.6, 1.9, -1.2], lens: 26, push: -0.12 }] }] },
].map((s) => ({ ...s, fight: { ...s.fight, setting: { ...DAWN, set: 'Temple' }, style: STYLE } })) as Scene[];

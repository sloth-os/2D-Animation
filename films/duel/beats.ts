/** What happens in The Gate, second by second. x is to the right and z towards the viewer, both in metres. */
const MARA = { name: 'Mara', cast: 'swordsman', top: '#c8412f', bottom: '#26283c', accent: '#f2dfb4', hair: '#1d1a2a', hair_style: 'ponytail', scarf: true, eyes: '#7a3b22', height: 1.7, sleeves: 'wide', belt: true };
const NINJA = (name: string, at: [number, number], o = {}) => ({ name, cast: 'ninja', at, ...o });
const GIANT = { name: 'Warden', cast: 'knight', height: 2.7, heads: 7.2, bulk: 1.7, top: '#4d4458', bottom: '#2c2836', accent: '#a3273a', shoes: '#3a3446', hair_style: 'helmet', cape: true, mask: true, eyes: '#e8432a', metal: '#cfd3de' };
const DUSK = { ground: 'stone', ground_color: '#c98f6a', sky: 'sun', sky_top: '#5b3a6e', sky_bottom: '#ffb36b', far: '#7a4a6c', light_from: -60, light_up: 28, shadow: '#5a1c3c', shadow_depth: 0.4 };
const STYLE = { line: 3.6, ink: '#1a0f22', dust: '#e6bf9c', sparks: '#ffe08a', glow: '#ff8a3c' };
const GATE = [
  { name: 'Left pillar', kind: 'pillar', at: [9, -3.2], size: [1.3, 7, 1.3], color: '#b56a55' }, { name: 'Right pillar', kind: 'pillar', at: [9, 3.4], size: [1.3, 7, 1.3], color: '#b56a55' },
  { name: 'The gate', kind: 'gate', at: [9, 0.1], size: [5.4, 5, 0.4], turn: 90, color: '#7a4a36' },
  { name: 'Wall behind', kind: 'wall', at: [9, -9], size: [9, 3.4, 0.7], turn: 90, color: '#a8655a' }, { name: 'Wall before', kind: 'wall', at: [9, 9], size: [9, 3.4, 0.7], turn: 90, color: '#a8655a' },
];
const YARD = [...GATE, { name: 'Crate', kind: 'crate', at: [-4.6, -2.4], size: [1.1, 1.1, 1.1], color: '#a86a3e' }, { name: 'Crate 2', kind: 'crate', at: [-5.7, -2.2], size: [1.1, 1.1, 1.1], turn: 20, color: '#9a5f38' }, { name: 'Crate 3', kind: 'crate', at: [-5.1, -2.3], size: [0.9, 0.9, 0.9], color: '#b3744a' }, { name: 'Maple', kind: 'tree', at: [-9, -7], size: [6, 7, 6], color: '#c4472f' }, { name: 'Maple 2', kind: 'tree', at: [1, -11], size: [7, 8, 7], color: '#d86a35' }, { name: 'Rock', kind: 'rock', at: [3.4, -4.6], color: '#8f5a58' }];
export const SCENES: { name: string; seconds: number; fight: Record<string, unknown>; words?: Record<string, unknown>[]; /** From this second on the shots are these, and not those that the studio cut by itself. */ after?: number; camera?: Record<string, unknown>[] }[] = [
  { name: 'The road', seconds: 9, words: [{ text: 'The Gate', x: 960, y: 965, size: 165, color: '#3a1424', font: 'serif', weight: 900, start: 0.6, end: 3 }], fight: {
    fighters: [{ ...MARA, at: [-9, 0.4] }, { ...GIANT, at: [7.4, 0], faces: -90 }, NINJA('Crow', [5, -6]), NINJA('Rook', [6, 6]), NINJA('Jay', [3, -7])],
    beats: [{ at: 0, who: 'Warden', does: 'stand' }, { at: 0, who: 'Mara', does: 'walk', goal: [-3.6, 0.4], seconds: 3.8 }, { at: 3.9, who: 'Mara', does: 'stand' }, { at: 4.6, who: 'Crow', does: 'leap', goal: [1.4, -2], power: 2.4 }, { at: 4.8, who: 'Rook', does: 'leap', goal: [1.9, 2.4], power: 2.6 }, { at: 5.0, who: 'Jay', does: 'leap', goal: [0.6, 0.2], power: 2.6 }, { at: 7.3, who: 'Mara', does: 'guard' }],
    camera: [{ at: 0, view: 'free', camera_at: [-13, 0.5, 2.6], look_at: [2, 2.6, -0.3], lens: 24, push: 0.12 }, { at: 3.5, view: 'free', camera_at: [3.2, 0.35, 1.5], look_at: [7.4, 1.9, 0], lens: 24, push: 0.15 }, { at: 4.6, view: 'free', camera_at: [-7.4, 0.7, 2.2], look_at: [1.4, 2.2, -0.4], lens: 24, push: 0.12 }, { at: 7, view: 'close', on: 'Mara', lens: 55, push: 0.2 }],
    things: YARD, setting: DUSK, style: STYLE } },
  { name: 'Three at once', seconds: 17, fight: {
    fighters: [{ ...MARA, at: [-3.6, 0.4] }, NINJA('Crow', [1.4, -2]), NINJA('Rook', [1.9, 2.4]), NINJA('Jay', [0.6, 0.2])],
    beats: [
      { at: 1.1, who: 'Jay', does: 'slash_side', to: 'Mara', result: 'blocked' }, { at: 1.75, who: 'Jay', does: 'slash_down', to: 'Mara', result: 'blocked' }, { at: 2.5, who: 'Mara', does: 'front_kick', to: 'Jay', power: 1.3 },
      { at: 3.3, who: 'Crow', does: 'flying_kick', to: 'Mara', result: 'dodged' }, { at: 4.3, who: 'Mara', does: 'slash_up', to: 'Crow', result: 'blocked' }, { at: 5.0, who: 'Crow', does: 'sweep', to: 'Mara', result: 'dodged' }, { at: 5.9, who: 'Mara', does: 'spin_kick', to: 'Crow', result: 'felled', power: 1.5 },
      { at: 7.2, who: 'Rook', does: 'leap_slash', to: 'Mara', result: 'blocked' }, { at: 8.2, who: 'Rook', does: 'spin_slash', to: 'Mara', result: 'dodged' }, { at: 9.9, who: 'Mara', does: 'slash_side', to: 'Rook', result: 'felled', power: 1.3 },
      { at: 11.4, who: 'Jay', does: 'run', goal: [-1, 0.6], seconds: 1 }, { at: 12.9, who: 'Jay', does: 'thrust', to: 'Mara', result: 'dodged' }, { at: 13.7, who: 'Mara', does: 'elbow', to: 'Jay' }, { at: 14.6, who: 'Mara', does: 'roundhouse', to: 'Jay', result: 'felled', power: 1.6 }],
    slow_motion: [{ at: 7.75, seconds: 1.1, speed: 0.3 }, { at: 14.2, seconds: 0.8, speed: 0.3 }],
    things: YARD, setting: DUSK, style: STYLE } },
  { name: 'The Warden', seconds: 27.5, fight: {
    fighters: [{ ...MARA, at: [-3, 0.4] }, { ...GIANT, at: [6.6, 0] }],
    beats: [
      { at: 0.2, who: 'Warden', does: 'walk', goal: [2.2, 0.2], seconds: 1.9 }, { at: 3.1, who: 'Warden', does: 'slash_down', to: 'Mara', result: 'dodged', power: 1.4 }, { at: 4.4, who: 'Warden', does: 'slash_side', to: 'Mara', result: 'dodged' }, { at: 5.3, who: 'Mara', does: 'slash_up', to: 'Warden', result: 'blocked' }, { at: 6.0, who: 'Mara', does: 'slash_side', to: 'Warden', result: 'blocked' },
      { at: 7.1, who: 'Warden', does: 'front_kick', to: 'Mara', result: 'launched', power: 1.8 }, { at: 9.4, who: 'Warden', does: 'taunt' }, { at: 10.2, who: 'Mara', does: 'charge', seconds: 1.4 },
      { at: 13.6, who: 'Mara', does: 'leap_slash', to: 'Warden', result: 'blocked' }, { at: 14.5, who: 'Warden', does: 'spin_slash', to: 'Mara', result: 'dodged' }, { at: 15.4, who: 'Mara', does: 'slash_up', to: 'Warden', power: 0.9 }, { at: 16.05, who: 'Mara', does: 'slash_side', to: 'Warden', power: 0.9, left_handed: true }, { at: 16.8, who: 'Mara', does: 'front_kick', to: 'Warden', power: 1.1 },
      { at: 18.8, who: 'Mara', does: 'spin_slash', to: 'Warden', result: 'felled', power: 2.2 }, { at: 20.4, who: 'Mara', does: 'stand' }, { at: 22.6, who: 'Mara', does: 'walk', goal: [13, 0.4], seconds: 4.8 }],
    slow_motion: [{ at: 18.0, seconds: 0.95, speed: 0.22 }],
    things: YARD, setting: DUSK, style: STYLE },
    after: 18.9, camera: [{ at: 19.05, view: 'free', camera_at: [0.2, 0.9, 2.2], look_at: [9, 2.3, -0.1], lens: 26, push: 0.08 }, { at: 20.9, view: 'close', on: 'Mara', lens: 60, push: 0.12 }, { at: 22.8, view: 'free', camera_at: [1.6, 0.5, 1.6], look_at: [10, 2.6, -0.2], lens: 24, push: 0.1 }] },
];

/** What happens in Special Delivery, second by second. x is to the right and z towards where the painter stood, both in metres. */
type Any = Record<string, any>;
export interface Line { line: string; at: number; who: string }
export interface Scene { name: string; seconds: number; /** How it comes in. A cut without it. */ into?: string; place: Any; fight: Any; things?: Any[]; powers?: Any[]; lines?: Line[]; faces?: Record<string, Any[]>; sounds?: Any[]; words?: Any[] }

const PIP = { name: 'Pip', drawn: { like: 'courier' } }, JUNO = { name: 'Juno', drawn: { like: 'runner' } }, MOSS = { name: 'Moss', drawn: { like: 'deergirl' } };
const STYLE = { line: 2, ink: '#33262b', dust: '#e9dcc4', sparks: '#fff0bd', glow: '#ffe3a1', shake: 0.6, impact_frames: false, rush_lines: false };
/** Shade on people, and the bright edge that the sun, the leaves or the lamps behind them give. */
const lit = <T extends { drawn: object }>(who: T, shade: number, edge_light: string, edge_strength: number): T => ({ ...who, drawn: { ...who.drawn, shade, edge_light, edge_strength } }), SUN = [0.5, '#fff3d2', 0.75] as const, LEAVES = [0.5, '#f1ffd8', 0.5] as const, LAMPS = [0.62, '#ffd48a', 0.8] as const;
const EVENING = { light_from: -138, light_up: 36, shadow: '#56486f', shadow_depth: 0.3 }, WOOD = { light_from: -118, light_up: 50, shadow: '#1f4a4a', shadow_depth: 0.34 }, NIGHT = { light_from: 158, light_up: 52, shadow: '#131a3f', shadow_depth: 0.42 };
const PARCEL = { name: 'parcel', kind: 'parcel', color: '#c98f55', trim: '#d8483c' };

/** A whole roof from one painting of its tiles: a slope towards us and one away from us, from `a` to `b`, whose ridge lies at `y`. */
const roof = (name: string, a: number, b: number, y = 0) => [-41, 41].map((leans) => ({ name: `${name} ${leans < 0 ? 'behind' : 'before'}`, picture: 'roof', behind: 0.02, right: (a + b) / 2, bottom: y - 2.16, height: 2.2, goes_on: 'mirrored', between: [a, b], leans, air: 0.2, air_colour: '#efe6dd' }));
const TOWN = { picture: 'town', horizon: 0.585, eye_height: 15.5, lens: 28, stands: 30, ground_ends: 900, raised: 13.6, light: 0.3 };

/** A camera that goes with somebody: where it stands and what it looks at, measured from them, one place after the other. */
const along = (at: number, on: string, stops: [number, number[], number[], number?][], more: Any = {}) => ({ at, view: 'free', on, follows: true, path: stops.map(([after, place, look, lens]) => ({ after, at: place, look_at: look, ...(lens && { lens }) })), ...more });
/** Running over roofs without stopping: where to, how, and how fast in metres a second. */
const way = (who: string, at: number, from: [number, number], steps: ['run' | 'bound' | 'somersault', number, number, number][], more: Any[] = []) => { let t = at, was = from; return steps.map(([does, x, z, fast], i) => { const seconds = Math.max(1, Math.round((Math.hypot(x - was[0], z - was[1]) / fast) * 24)) / 24, b = { at: t, who, does, goal: [x, z], seconds, ...more[i] }; t += seconds; was = [x, z]; return b; }); };
const turns = (t: number, who: string, faces: number) => ({ at: t, who, does: 'stand', faces });

const GROVE = { picture: 'bamboo', horizon: 0.6, eye_height: 1.5, lens: 26, stands: 7, ground_ends: 13.6, light: 0.45 };
/** One clump and one stem of bamboo make the whole forest. */
const STEMS = [
  { name: 'Ground', picture: 'floor', lies: true, behind: 8, bottom: 0.002, height: 4, goes_on: 'mirrored' },
  { name: 'Far stems', picture: 'culms', behind: 0, height: 5, stacks: 4, forest: { how_many: 90, wide: 46, from: 12, to: 24, clear: 9, again: 3 }, air: 0.42, air_colour: '#cfe3bf' },
  { name: 'Stems', picture: 'culms', behind: 0, height: 5.4, stacks: 4, forest: { how_many: 34, wide: 42, from: 4.5, to: 11, clear: 5, again: 7 }, air: 0.14, air_colour: '#cfe3bf', sways: 0.3 },
  { name: 'Near stems', picture: 'culm', behind: 0, height: 4, stacks: 5, forest: { how_many: 9, wide: 42, from: -4.2, to: -3, clear: 6.5, again: 12 }, sways: 0.2 },
  { name: 'Stems behind the camera', picture: 'culms', behind: 0, height: 5.4, stacks: 4, forest: { how_many: 26, wide: 42, from: -16, to: -7.5, clear: 7, again: 5 }, air: 0.2, air_colour: '#cfe3bf' },
];

export const SCENES: Scene[] = [
  { name: 'Post', seconds: 26.1, place: { ...TOWN, pieces: [...roof('Roof', -60, 60), { name: 'Cloths', picture: 'cloths', behind: 0.45, right: -3.2, bottom: -0.25, height: 2.5, sways: 0.04 }, { name: 'Lamp', picture: 'lamp', behind: 0.35, right: 3.4, bottom: -0.2, height: 2.5 }, { name: 'Pots', picture: 'pots', behind: 0.35, right: 2.1, bottom: -0.15, height: 0.85 }, { name: 'Town houses', picture: 'roofs_far', behind: 34, bottom: -15, height: 11, goes_on: 'mirrored', air: 0.45, air_colour: '#e6e6ec', fades: 0.4 }] },
    fight: {
      fighters: [{ ...lit(PIP, ...SUN), at: [0, 0], faces: 25 }, { ...lit(JUNO, ...SUN), at: [-16, 0], faces: 90 }], setting: EVENING, style: STYLE,
      beats: [{ at: 0, who: 'Pip', does: 'perch', faces: 25 }, turns(5.9, 'Pip', 60), turns(8.5, 'Pip', 10), ...way('Juno', 13.6, [-16, 0], [['run', -3.0, 0, 6.5], ['somersault', 1.0, 0.25, 4.6]]), { at: 19.5, who: 'Pip', does: 'point', faces: 90 }, turns(16.8, 'Juno', -50), turns(16.5, 'Pip', 90), { at: 23.7, who: 'Juno', does: 'run', goal: [18, 0], seconds: 2.5 }, { at: 24.3, who: 'Pip', does: 'run', goal: [14, 0], seconds: 2.4 }],
      camera: [
        { at: 0, view: 'free', path: [{ after: 0, at: [-9, 2.3, 13], look_at: [1.2, 3.3, -6], lens: 24 }, { after: 3.6, at: [-1.6, 1.15, 4.4], look_at: [0.25, 0.7, 0], lens: 32 }], held: 'drone' },
        { at: 3.6, view: 'front', on: 'Pip', shows: 'waist', lens: 45, around: 12, push: 0.1, focus: { on: 'Pip', open: 2 } },
        along(6.6, 'Pip', [[0, [-1.9, 0.55, 3.3], [0.9, 1.35, 0], 24], [2.4, [-1.7, 0.45, 3.6], [1.6, 2.1, 0], 24]], { held: 'steady' }),
        { at: 8.6, view: 'front', on: 'Pip', shows: 'waist', lens: 50, higher: 0.1, focus: { on: 'Pip', open: 1.8 } },
        { at: 11.4, view: 'front', on: 'Pip', shows: 'chest', lens: 60, push: 0.12, focus: { on: 'Pip', open: 1.8 } },
        { at: 14.5, view: 'free', camera_at: [0.6, 0.9, 5.4], look_at: [-0.5, 1.15, 0], lens: 27 },
        { at: 17.15, view: 'front', on: 'Juno', around: -14, shows: 'waist', lens: 48, focus: { on: 'Juno', open: 2 } },
        { at: 19.4, view: 'front', on: 'Pip', around: 20, shows: 'chest', lens: 60, focus: { on: 'Pip', open: 2 } },
        { at: 21.3, view: 'free', camera_at: [1.6, 1.15, 4.3], look_at: [0.9, 0.95, 0], lens: 30 },
        { at: 24.3, view: 'free', path: [{ after: 0, at: [5, 1.6, 9], look_at: [4, 0.8, 0], lens: 30 }, { after: 2, at: [12, 2.4, 11], look_at: [13, 0.8, 0], lens: 28 }] },
      ],
    },
    things: [{ name: 'letter', kind: 'letter', from: 0, until: 7.0, where: [{ at: 0, who: 'Pip', hand: 'both' }] }, { ...PARCEL, where: [{ at: 0, who: 'Pip', hand: 'back' }, { at: 8.6, who: 'Pip', hand: 'both' }, { at: 16.4, who: 'Juno', hand: 'left' }, { at: 17.1, who: 'Juno', hand: 'both' }, { at: 23.5, who: 'Juno', hand: 'left' }] }],
    powers: [{ at: 7.0, seconds: 2.6, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', goal: [9, 8, -9], size: 1.6, much: 1.5 }],
    lines: [{ line: 'p1', at: 3.3, who: 'Pip' }, { line: 'p2', at: 6.9, who: 'Pip' }, { line: 'p3', at: 8.9, who: 'Pip' }, { line: 'p4', at: 13.15, who: 'Pip' }, { line: 'j1', at: 17.2, who: 'Juno' }, { line: 'p5', at: 19.5, who: 'Pip' }, { line: 'j2', at: 21.5, who: 'Juno' }],
    faces: { Pip: [{ at: 0, mood: 'happy', strength: 0.6 }, { at: 3.3, mood: 'happy', nod: 14 }, { at: 6.7, mood: 'joyful', nod: -14 }, { at: 8.8, mood: 'curious', nod: 16 }, { at: 11.6, mood: 'confused' }, { at: 16.3, mood: 'surprised' }, { at: 19.2, mood: 'angry', strength: 0.9 }], Juno: [{ at: 0, mood: 'confident' }, { at: 16.5, mood: 'happy' }, { at: 21.1, mood: 'playful' }] },
    words: [{ text: 'Special Delivery', x: 960, y: 300, size: 190, color: '#7c3f38', font: 'serif', weight: 800, start: 0.6, end: 3.4 }],
  },
  { name: 'Roofs', seconds: 13.5, place: { ...TOWN, picture: 'town_b', pieces: [
    { name: 'Town houses', picture: 'roofs_far', behind: 22, bottom: -11.5, height: 9, goes_on: 'mirrored', air: 0.5, air_colour: '#dfe6ec', fades: 0.4 }, { name: 'Nearer houses', picture: 'roofs_far', behind: 9, right: 7, bottom: -8.5, height: 6.5, goes_on: 'mirrored', air: 0.3, air_colour: '#e9e6e4', fades: 0.4 },
    ...roof('Roof 1', -40, 5.6), ...roof('Roof 2', 8.6, 22.5, 1.1), ...roof('Roof 3', 25.6, 38, -0.5), ...roof('Roof 4', 41.6, 95, 0.9),
    { name: 'Cloths', picture: 'cloths', behind: 0.5, right: 14, bottom: 0.85, height: 2.5, sways: 0.05 }, { name: 'Tank', picture: 'tank', behind: 0.5, right: 31, bottom: -0.7, height: 1.7 }, { name: 'Rack', picture: 'rack', behind: 0.5, right: 48, bottom: 0.7, height: 1.8 }, { name: 'Lamp', picture: 'lamp', behind: 0.5, right: 20.5, bottom: 0.9, height: 2.6 }, { name: 'Pots', picture: 'pots', behind: 0.4, right: 3.6, bottom: -0.15, height: 0.9 },
  ] },
    fight: {
      fighters: [{ ...lit(JUNO, ...SUN), at: [-10, 0], faces: 90 }, { ...lit(PIP, ...SUN), at: [-14.5, 0], faces: 90 }], setting: { ...EVENING, heights: [{ from: -40, to: 5.6, high: 0 }, { from: 8.6, to: 22.5, high: 1.1 }, { from: 25.6, to: 38, high: -0.5 }, { from: 41.6, to: 95, high: 0.9 }] }, style: STYLE,
      beats: [...way('Juno', 0, [-10, 0], [['run', 4.9, 0, 6.4], ['bound', 9.4, 0, 5.8], ['run', 21.9, 0, 6.4], ['somersault', 26.6, 0, 4.6], ['run', 37.3, 0, 6.4], ['bound', 42.4, 0, 5.8], ['run', 84, 0, 6.6]]), ...way('Pip', 0, [-14.5, 0], [['run', 5.0, 0, 6.2], ['bound', 9.2, 0, 5.4], ['run', 22, 0, 6.3], ['bound', 26.2, 0, 5.2], ['run', 37.5, 0, 6.3], ['bound', 42.2, 0, 5.4], ['run', 80, 0, 6.5]])],
      camera: [
        along(0, 'Juno', [[0, [-3.4, 1.2, 8.2], [-1.4, 1.1, 0], 30], [3.3, [-2.2, 1.9, 7.4], [-1.2, 1.5, 0], 30]], { blur: 0.5 }),
        along(3.3, 'Juno', [[0, [3.3, 1.0, 1.0], [-2, 1.05, 0], 27], [1.9, [2.3, 1.3, 1.1], [-2, 1.0, 0], 27]], { held: 'shoulder', blur: 0.4 }),
        { at: 5.2, view: 'free', camera_at: [24.9, -2.7, 3.1], look_at: [23.9, 1.6, 0], lens: 20, held: 'handheld', blur: 0.4 },
        along(7.0, 'Pip', [[0, [-2.5, 1.0, 1.2], [3.5, 0.5, 0], 20], [2.2, [-2.2, 1.6, 1.5], [3.5, 0.8, 0], 20]], { held: 'running', blur: 0.5 }),
        { at: 9.3, view: 'free', path: [{ after: 0, at: [41.5, 2.6, 8.5], look_at: [43, 2.1, 0], lens: 24 }, { after: 4.2, at: [57, 5.2, 13], look_at: [66, 2.6, -6], lens: 24 }], held: 'drone' },
      ],
    },
    things: [{ ...PARCEL, where: [{ at: 0, who: 'Juno', hand: 'left' }] }],
    powers: [{ at: 7.9, seconds: 1.6, kind: 'paper', form: 'trail', who: 'Pip', from: 'right_foot', size: 1 }],
    faces: { Pip: [{ at: 0, mood: 'determined' }, { at: 3, mood: 'angry', strength: 0.6 }], Juno: [{ at: 0, mood: 'confident' }, { at: 3.4, mood: 'playful' }] },
  },
  { name: 'Lane', seconds: 5.6, place: { picture: 'lane', horizon: 0.505, centre: 0.53, eye_height: 1.5, lens: 24, stands: 9, room: [0.505, 0.44, 0.556, 0.522], light: 0.35, sky: [[0.235, -0.02], [0.236, 0.03], [0.262, 0.06], [0.268, 0.17], [0.318, 0.215], [0.322, 0.27], [0.372, 0.295], [0.4, 0.335], [0.43, 0.365], [0.46, 0.4], [0.49, 0.43], [0.512, 0.465], [0.53, 0.478], [0.55, 0.465], [0.57, 0.425], [0.6, 0.37], [0.638, 0.335], [0.64, 0.27], [0.69, 0.235], [0.69, 0.15], [0.84, 0.03], [0.845, -0.02]] },
    fight: {
      fighters: [{ ...lit(JUNO, ...SUN), at: [0.4, -24], faces: 0 }, { ...lit(PIP, ...SUN), at: [-0.3, -28], faces: 0 }], setting: { ...EVENING, light_from: -20 }, style: STYLE,
      beats: [...way('Juno', 0, [0.4, -24], [['run', 0.5, -8, 6.2], ['somersault', -0.5, -3.6, 4.6], ['run', 0.5, 14, 6.4]]), ...way('Pip', 0, [-0.3, -28], [['run', 0.3, 11, 6.3]])],
      camera: [along(0, 'Juno', [[0, [0.3, 0.7, 3.2], [-0.15, 0.95, 0], 24], [3.2, [-0.6, 0.95, 2.6], [-0.1, 1.0, 0], 24]], { held: 'running', blur: 0.35 }), { at: 3.9, view: 'free', camera_at: [1.1, 0.35, 3.2], look_at: [0, 1.0, -4], lens: 20, blur: 0.4 }],
    },
    things: [{ ...PARCEL, where: [{ at: 0, who: 'Juno', hand: 'left' }] }],
    powers: [{ at: 1.6, seconds: 1.5, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', goal: [0.6, 3.2, -6], size: 1.5, much: 1.4 }],
    faces: { Pip: [{ at: 0, mood: 'angry' }], Juno: [{ at: 0, mood: 'laughing' }] },
  },
  { name: 'Bamboo', seconds: 24.5, place: { ...GROVE, pieces: [...STEMS] },
    fight: {
      fighters: [{ ...lit(JUNO, ...LEAVES), at: [-22, 0], faces: 90 }, { ...lit(PIP, ...LEAVES), at: [-26, 0.3], faces: 90 }], setting: WOOD, style: STYLE,
      beats: [...way('Juno', 0, [-22, 0], [['run', -3, 0, 6.6], ['somersault', 1.4, 0, 4.4]]), ...way('Pip', 0, [-26, 0.3], [['run', -1.6, 0.1, 6.2]]), turns(4.3, 'Juno', -90), { at: 4.9, who: 'Pip', does: 'point', faces: 90 }, { at: 6.45, who: 'Pip', does: 'guard' },
        { at: 6.9, who: 'Pip', does: 'front_kick', to: 'Juno', result: 'dodged' }, { at: 7.6, who: 'Pip', does: 'roundhouse', to: 'Juno', result: 'dodged' }, { at: 8.3, who: 'Pip', does: 'sweep', to: 'Juno', result: 'dodged' }, { at: 9.1, who: 'Pip', does: 'spin_kick', to: 'Juno', result: 'blocked' },
        { at: 10.0, who: 'Juno', does: 'stand', faces: -80 }, { at: 11.75, who: 'Pip', does: 'stomp', faces: 90 },
        { at: 13.5, who: 'Pip', does: 'flying_kick', to: 'Juno', result: 'dodged' }, { at: 14.3, who: 'Pip', does: 'jab', to: 'Juno', result: 'dodged' }, { at: 14.9, who: 'Juno', does: 'sweep', to: 'Pip', result: 'dodged' }, { at: 15.7, who: 'Pip', does: 'roundhouse', to: 'Juno', result: 'blocked' }, { at: 16.3, who: 'Juno', does: 'palm', to: 'Pip', result: 'blocked', power: 3.6 }, { at: 16.7, who: 'Juno', does: 'backflip' },
        { at: 17.5, who: 'Pip', does: 'throw', to: 'Juno', result: 'blocked' }, { at: 17.6, who: 'Juno', does: 'throw', to: 'Pip', result: 'blocked' }, { at: 20.3, who: 'Pip', does: 'leap', goal: [1.5, 0.3], power: 3.4 }, { at: 20.3, who: 'Juno', does: 'leap', goal: [2.6, 0], power: 3.0 }, turns(23.2, 'Pip', 70), turns(23.3, 'Juno', 60)],
      slow_motion: [{ at: 20.9, seconds: 2.0, speed: 0.3 }],
      camera: [
        along(0, 'Juno', [[0, [-2, 1.0, 6.6], [-1.3, 1.15, 0], 28], [3.1, [-0.5, 0.9, 5.6], [-0.6, 1.15, 0], 28]], { blur: 0.5 }),
        { at: 3.3, view: 'free', camera_at: [0.3, 0.55, 4.6], look_at: [0.1, 1.15, 0], lens: 24 },
        { at: 4.9, view: 'front', on: 'Pip', shows: 'chest', lens: 55, around: 25, focus: { on: 'Pip', open: 2 } },
        { at: 6.4, view: 'side', on: 'Pip', with: 'Juno', shows: 'full', lens: 26, circle: -50, over: 3.6, held: 'handheld', blur: 0.4, stays: true },
        { at: 10.0, view: 'front', on: 'Juno', around: 15, shows: 'waist', lens: 45, focus: { on: 'Juno', open: 2 } },
        { at: 11.7, view: 'front', on: 'Pip', around: 20, shows: 'chest', lens: 55 },
        { at: 12.8, view: 'side', on: 'Pip', with: 'Juno', shows: 'full', lens: 24, circle: 110, over: 4.2, held: 'handheld', blur: 0.4, stays: true },
        { at: 17.0, view: 'free', path: [{ after: 0, at: [3.0, 0.8, 5.0], look_at: [3.7, 1.0, 0], lens: 24 }, { after: 2, at: [3.6, 0.7, 4.1], look_at: [3.8, 1.05, 0], lens: 24 }, { after: 2.9, at: [3.7, 0.8, 5.0], look_at: [3.8, 1.3, 0], lens: 24 }], held: 'handheld' },
        { at: 19.9, view: 'free', path: [{ after: 0, at: [3.0, 0.35, 4.6], look_at: [3.4, 1.9, 0], lens: 20 }, { after: 1.4, at: [2.3, 0.4, 4.0], look_at: [2.3, 2.3, 0], lens: 21 }, { after: 3, at: [2.1, 0.6, 3.7], look_at: [2.0, 2.2, 0], lens: 22 }] },
        { at: 22.9, view: 'free', path: [{ after: 0, at: [2.3, 1.0, 4.2], look_at: [2.1, 1.1, 0], lens: 30 }, { after: 1.6, at: [2.2, 1.1, 3.6], look_at: [2.1, 1.2, 0], lens: 32 }] },
      ],
    },
    things: [{ ...PARCEL, where: [{ at: 0, who: 'Juno', hand: 'left' }, { at: 19.0, place: [3.0, 4.4, 0.9], flies: 2.0, high: 2.4, spins: 2 }, { at: 21.9, place: [2.2, 2.35, 1.5], flies: 2.6, high: 0.2, spins: 0.5 }, { at: 23.1, place: [9, 6, -5], flies: 1.1, high: 0.5, spins: 2 }] }],
    powers: [{ at: 0, seconds: 24.5, kind: 'leaves', form: 'drift', size: 1, much: 0.8 }, { at: 16.9, seconds: 0.9, kind: 'paper', form: 'swirl', who: 'Pip', size: 0.7, much: 2 }, { at: 17.0, seconds: 0.8, kind: 'wind', form: 'swirl', who: 'Juno', size: 1.3 }, { at: 17.5, seconds: 1.5, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', goal: [3.9, 1.1, 0], size: 0.6, much: 3 }, { at: 17.5, seconds: 1.5, kind: 'wind', form: 'stream', who: 'Juno', from: 'right_hand', goal: [3.7, 1.1, 0], size: 1.3, much: 1.6 }, { at: 19.05, seconds: 0.4, kind: 'paper', form: 'burst', place: [3.8, 1.2, 0], size: 0.9, much: 2.4 }, { at: 19.05, seconds: 0.3, kind: 'light', form: 'burst', place: [3.8, 1.2, 0], size: 1.6, color: '#fff2c4' }, { at: 19.1, seconds: 0.5, kind: 'smoke', form: 'burst', place: [3.8, 0.4, 0], size: 1.5, color: '#eef1e6' }, { at: 21.9, seconds: 2.0, kind: 'leaves', form: 'swirl', place: [1.8, 2.9, -0.5], size: 2.4, much: 2.4 }],
    lines: [{ line: 'p6', at: 5.0, who: 'Pip' }, { line: 'j3', at: 10.2, who: 'Juno' }, { line: 'p7', at: 12.33, who: 'Pip' }],
    faces: { Pip: [{ at: 0, mood: 'determined' }, { at: 4.8, mood: 'angry' }, { at: 11.6, mood: 'furious' }, { at: 20.2, mood: 'determined' }, { at: 22.7, mood: 'surprised', nod: -18 }], Juno: [{ at: 0, mood: 'playful' }, { at: 10, mood: 'sly' }, { at: 16.6, mood: 'determined' }, { at: 22.7, mood: 'surprised', nod: -18 }] },
  },
  { name: 'Gate', seconds: 20, place: { picture: 'gate', horizon: 0.56, eye_height: 1.5, lens: 26, stands: 5.6, ground_ends: 9, light: 0.5 },
    fight: {
      fighters: [{ ...lit(MOSS, ...LEAVES), at: [0, -0.4], faces: 0 }, { ...lit(PIP, ...LEAVES), at: [-1.25, 0.9], faces: 150 }, { ...lit(JUNO, ...LEAVES), at: [1.3, 0.9], faces: -150 }], setting: WOOD, style: STYLE,
      beats: [turns(0, 'Moss', 0), turns(0, 'Pip', 150), turns(0, 'Juno', -150), { at: 4.7, who: 'Juno', does: 'bow' }, { at: 4.8, who: 'Pip', does: 'bow' }, turns(8.3, 'Moss', 45), { at: 9.1, who: 'Moss', does: 'offer' }, turns(10.6, 'Moss', 45), { at: 12.6, who: 'Juno', does: 'slump' }, turns(15.5, 'Juno', -90), turns(14.2, 'Pip', 90)],
      camera: [
        { at: 0, view: 'free', path: [{ after: 0, at: [0.2, 2.6, 2.2], look_at: [0, 1.7, -0.4], lens: 40 }, { after: 2.4, at: [0.1, 1.5, 2.6], look_at: [0, 1.15, -0.4], lens: 40 }] },
        { at: 2.5, view: 'front', on: 'Moss', shows: 'waist', lens: 45, push: 0.1, focus: { on: 'Moss', open: 2 } }, { at: 4.5, view: 'free', camera_at: [0.05, 1.25, -1.9], look_at: [0.02, 0.95, 0.9], lens: 27 },
        { at: 5.9, view: 'front', on: 'Moss', shows: 'chest', lens: 60, focus: { on: 'Moss', open: 2 } },
        { at: 8.6, view: 'over', on: 'Juno', with: 'Moss', shows: 'chest', lens: 50, focus: { on: 'Moss', open: 2 } },
        { at: 10.6, view: 'front', on: 'Juno', shows: 'waist', lens: 50, higher: 0.05, focus: { on: 'Juno', open: 2 } }, { at: 12.3, view: 'front', on: 'Juno', around: 18, shows: 'chest', lens: 70, push: 0.2, focus: { on: 'Juno', open: 1.8 } },
        { at: 15.6, view: 'front', on: 'Pip', shows: 'chest', lens: 60, focus: { on: 'Pip', open: 1.8 } },
        { at: 17.9, view: 'free', path: [{ after: 0, at: [0, 1.2, 5.2], look_at: [0, 0.95, 0], lens: 32 }, { after: 2, at: [0, 1.5, 6.6], look_at: [0, 1.2, 0], lens: 32 }] },
      ],
    },
    things: [{ ...PARCEL, where: [{ at: 0, place: [0.1, 3.6, -0.3] }, { at: 0.9, who: 'Moss', hand: 'both', flies: 0.9, high: 0.1, spins: 0.5 }, { at: 9.9, who: 'Juno', hand: 'both', flies: 0.5, high: 0.1, spins: 0 }] }],
    powers: [{ at: 0, seconds: 20, kind: 'leaves', form: 'drift', size: 1, much: 0.7 }, { at: 0.7, seconds: 1.8, kind: 'leaves', form: 'swirl', who: 'Moss', size: 2, much: 1.4 }],
    lines: [{ line: 'm1', at: 2.4, who: 'Moss' }, { line: 'm2', at: 6.1, who: 'Moss' }, { line: 'm3', at: 8.5, who: 'Moss' }, { line: 'j4', at: 10.9, who: 'Juno' }, { line: 'j5', at: 12.4, who: 'Juno' }, { line: 'p8', at: 15.8, who: 'Pip' }],
    faces: { Moss: [{ at: 0, mood: 'plain' }, { at: 2.3, mood: 'annoyed', strength: 0.5 }, { at: 5.4, mood: 'curious', nod: 16 }, { at: 8.2, mood: 'happy' }], Juno: [{ at: 0, mood: 'surprised' }, { at: 4.4, mood: 'embarrassed' }, { at: 10.5, mood: 'surprised' }, { at: 12.2, mood: 'sad', strength: 0.8 }, { at: 17.6, mood: 'moved' }], Pip: [{ at: 0, mood: 'surprised' }, { at: 4.3, mood: 'embarrassed', hands: 'scratch' }, { at: 9, mood: 'happy', hands: 'none' }, { at: 15.4, mood: 'shy' }, { at: 17.2, mood: 'happy' }] },
  },
  { name: 'Terrace', seconds: 19, into: 'fade', place: { picture: 'terrace', horizon: 0.62, eye_height: 1.45, lens: 26, stands: 5, ground_ends: 9, light: 0.5 },
    fight: {
      fighters: [{ ...lit(PIP, ...LAMPS), at: [-0.95, 0.15], faces: 70 }, { ...lit(JUNO, ...LAMPS), at: [0.15, -0.1], faces: -40 }, { ...lit(MOSS, ...LAMPS), at: [1.25, 0.15], faces: -50 }], setting: NIGHT, style: STYLE,
      beats: [turns(0, 'Pip', 65), turns(0, 'Juno', -20), turns(0, 'Moss', -45), { at: 6.5, who: 'Pip', does: 'laugh' }, { at: 10.5, who: 'Moss', does: 'laugh' }, { at: 10.3, who: 'Pip', does: 'laugh' }, turns(12.6, 'Pip', 180), { at: 13.7, who: 'Pip', does: 'wave' }, turns(12.9, 'Juno', 180), turns(13.1, 'Moss', 180)],
      camera: [
        { at: 0, view: 'free', path: [{ after: 0, at: [-0.05, 1.25, 1.25], look_at: [0.02, 1.0, 0.15], lens: 34 }, { after: 1.9, at: [-0.02, 1.4, 1.6], look_at: [0.06, 1.25, 0], lens: 34 }] }, { at: 1.9, view: 'free', path: [{ after: 0, at: [-0.4, 1.5, 5.0], look_at: [0, 1.9, 0], lens: 24 }, { after: 2.1, at: [0.05, 1.25, 4.2], look_at: [0.1, 1.15, 0], lens: 30 }], held: 'steady' },
        { at: 4.0, view: 'front', on: 'Juno', around: -12, shows: 'chest', lens: 60, focus: { on: 'Juno', open: 1.8 } },
        { at: 6.3, view: 'front', on: 'Pip', around: -42, shows: 'chest', lens: 60, focus: { on: 'Pip', open: 1.8 } },
        { at: 8.4, view: 'front', on: 'Moss', around: -10, shows: 'chest', lens: 60, focus: { on: 'Moss', open: 1.8 } },
        { at: 10.4, view: 'free', camera_at: [0.1, 1.2, 4.0], look_at: [0.1, 1.05, 0], lens: 32 },
        { at: 12.8, view: 'free', path: [{ after: 0, at: [0.1, 1.0, 3.2], look_at: [0.1, 1.5, -2], lens: 26 }, { after: 6, at: [0.1, 1.9, 4.9], look_at: [0.1, 3.3, -6], lens: 24 }], held: 'drone' },
      ],
    },
    things: [{ name: 'cake', kind: 'cake', where: [{ at: 0, who: 'Juno', hand: 'both' }] }],
    powers: [{ at: 12.9, seconds: 2.2, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', goal: [5, 5.2, -12], size: 1.1, much: 0.35 }],
    lines: [{ line: 'j6', at: 4.2, who: 'Juno' }, { line: 'p9', at: 6.5, who: 'Pip' }, { line: 'm4', at: 8.6, who: 'Moss' }],
    faces: { Juno: [{ at: 0, mood: 'moved' }, { at: 4, mood: 'embarrassed' }, { at: 10.3, mood: 'laughing' }], Pip: [{ at: 0, mood: 'happy', hands: 'heart' }, { at: 4, mood: 'happy', hands: 'none' }, { at: 6.3, mood: 'laughing' }], Moss: [{ at: 0, mood: 'happy' }, { at: 8.3, mood: 'pleading', hands: 'please' }, { at: 10.3, mood: 'laughing', hands: 'none' }] },
    words: [{ text: 'Special Delivery', x: 960, y: 330, size: 150, color: '#fff6df', font: 'serif', weight: 800, start: 15, end: 19 }],
  },
];

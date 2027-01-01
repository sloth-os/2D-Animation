/** What happens in Special Delivery, second by second. x is to the right and z towards where the painter stood, both in metres. */
type Any = Record<string, any>;
export interface Line { line: string; at: number; who: string }
export interface Scene { name: string; seconds: number; /** How it comes in. A cut without it. */ into?: string; place: Any; fight: Any; things?: Any[]; powers?: Any[]; lines?: Line[]; faces?: Record<string, Any[]>; sounds?: Any[]; words?: Any[] }

const PIP = { name: 'Pip', drawn: { like: 'courier' } }, JUNO = { name: 'Juno', drawn: { like: 'runner' } }, MOSS = { name: 'Moss', drawn: { like: 'deergirl' } };
const STYLE = { line: 2.6, ink: '#33262b', dust: '#e9dcc4', sparks: '#fff0bd', glow: '#ffe3a1', shake: 0.6, impact_frames: false, rush_lines: false };
const EVENING = { light_from: -62, light_up: 34, shadow: '#56486f', shadow_depth: 0.3 }, WOOD = { light_from: -55, light_up: 52, shadow: '#1f4a4a', shadow_depth: 0.34 }, NIGHT = { light_from: 20, light_up: 60, shadow: '#131a3f', shadow_depth: 0.42 };
const PARCEL = { name: 'parcel', kind: 'parcel', color: '#c98f55', trim: '#d8483c' };

/** A whole roof from one painting of its tiles: a slope towards us and one away from us, from `a` to `b`, whose ridge lies at `y`. */
const roof = (name: string, a: number, b: number, y = 0) => [-41, 41].map((leans) => ({ name: `${name} ${leans < 0 ? 'behind' : 'before'}`, picture: 'roof', behind: 0.02, right: (a + b) / 2, bottom: y - 2.16, height: 2.2, goes_on: 'mirrored', between: [a, b], leans }));
const TOWN = { picture: 'town', horizon: 0.47, eye_height: 15.5, lens: 28, stands: 30, ground_ends: 900, raised: 13.6, light: 0.3 };

/** A camera that goes with somebody: where it stands and what it looks at, measured from them, one place after the other. */
const along = (at: number, on: string, stops: [number, number[], number[], number?][], more: Any = {}) => ({ at, view: 'free', on, follows: true, path: stops.map(([after, place, look, lens]) => ({ after, at: place, look_at: look, ...(lens && { lens }) })), ...more });
/** Running over roofs without stopping: where to, how, and how fast in metres a second. */
const way = (who: string, at: number, from: [number, number], steps: ['run' | 'bound' | 'somersault', number, number, number][], more: Any[] = []) => { let t = at, was = from; return steps.map(([does, x, z, fast], i) => { const seconds = Math.max(1, Math.round((Math.hypot(x - was[0], z - was[1]) / fast) * 24)) / 24, b = { at: t, who, does, goal: [x, z], seconds, ...more[i] }; t += seconds; was = [x, z]; return b; }); };
const turns = (t: number, who: string, faces: number) => ({ at: t, who, does: 'stand', faces });

const GROVE = { picture: 'bamboo', horizon: 0.5, eye_height: 1.5, lens: 26, stands: 8, ground_ends: 26, light: 0.45 };
/** One clump and one stem of bamboo make the whole forest. */
const STEMS = [
  { name: 'Ground', picture: 'floor', lies: true, behind: 8, bottom: 0.002, height: 4, goes_on: 'mirrored' },
  { name: 'Far stems', picture: 'culms', behind: 0, height: 10, forest: { how_many: 60, wide: 45, from: 11, to: 22, clear: 9, again: 3 }, air: 0.42, air_colour: '#cfe3bf' },
  { name: 'Stems', picture: 'culms', behind: 0, height: 10, forest: { how_many: 22, wide: 42, from: 4.5, to: 10, clear: 5, again: 7 }, air: 0.14, air_colour: '#cfe3bf', sways: 0.06 },
  { name: 'Near stems', picture: 'culm', behind: 0, height: 9, forest: { how_many: 8, wide: 42, from: -4.2, to: -3, clear: 6.5, again: 12 }, sways: 0.04 },
  { name: 'Leaves', picture: 'leaves', behind: 7, bottom: 3.6, height: 4.2, goes_on: 'mirrored', air: 0.15, air_colour: '#cfe3bf', sways: 0.12 },
];

export const SCENES: Scene[] = [
  { name: 'Post', seconds: 21.5, place: { ...TOWN, pieces: [...roof('Roof', -60, 60), { name: 'Cloths', picture: 'cloths', behind: 0.45, right: -3.2, bottom: -0.25, height: 2.5, sways: 0.04 }, { name: 'Lamp', picture: 'lamp', behind: 0.35, right: 3.4, bottom: -0.2, height: 2.5 }, { name: 'Pots', picture: 'pots', behind: 0.35, right: 2.1, bottom: -0.15, height: 0.85 }, { name: 'Town houses', picture: 'roofs_far', behind: 34, bottom: -15, height: 11, goes_on: 'mirrored', air: 0.25, air_colour: '#f4dfc2', fades: 0.4 }] },
    fight: {
      fighters: [{ ...PIP, at: [0, 0], faces: 25 }, { ...JUNO, at: [-16, 0], faces: 90 }], setting: EVENING, style: STYLE,
      beats: [turns(0, 'Pip', 25), turns(6.0, 'Pip', 60), turns(8.5, 'Pip', 10), ...way('Juno', 12.2, [-16, 0], [['run', -3.0, 0, 6.5], ['somersault', 1.0, 0.25, 4.6]]), turns(15.4, 'Juno', -50), turns(15.1, 'Pip', 90), { at: 19.0, who: 'Juno', does: 'run', goal: [18, 0], seconds: 2.5 }, { at: 19.6, who: 'Pip', does: 'run', goal: [14, 0], seconds: 2.4 }],
      camera: [
        { at: 0, view: 'free', path: [{ after: 0, at: [-9, 5.2, 15], look_at: [1, 1.2, -6], lens: 24 }, { after: 3.6, at: [-1.6, 1.15, 4.4], look_at: [0.25, 0.7, 0], lens: 32 }], held: 'drone' },
        { at: 3.6, view: 'front', on: 'Pip', shows: 'waist', lens: 45, around: 12, push: 0.1, focus: { on: 'Pip', open: 2 } },
        along(6.2, 'Pip', [[0, [-1.9, 0.55, 3.3], [0.9, 1.35, 0], 24], [2.4, [-1.7, 0.45, 3.6], [1.6, 2.1, 0], 24]], { held: 'steady' }),
        { at: 8.6, view: 'front', on: 'Pip', shows: 'waist', lens: 50, higher: 0.1, focus: { on: 'Pip', open: 1.8 } },
        { at: 11.4, view: 'front', on: 'Pip', shows: 'chest', lens: 60, push: 0.12, focus: { on: 'Pip', open: 1.8 } },
        { at: 13.1, view: 'free', camera_at: [0.6, 0.9, 5.4], look_at: [-0.5, 1.15, 0], lens: 27 },
        { at: 15.3, view: 'front', on: 'Juno', around: -14, shows: 'waist', lens: 48, focus: { on: 'Juno', open: 2 } },
        { at: 16.7, view: 'front', on: 'Pip', around: 20, shows: 'chest', lens: 60, focus: { on: 'Pip', open: 2 } },
        { at: 17.8, view: 'free', camera_at: [1.6, 1.15, 4.3], look_at: [0.9, 0.95, 0], lens: 30 },
        { at: 19.5, view: 'free', path: [{ after: 0, at: [5, 1.6, 9], look_at: [4, 0.8, 0], lens: 30 }, { after: 2, at: [12, 2.4, 11], look_at: [13, 0.8, 0], lens: 28 }] },
      ],
    },
    things: [{ name: 'letter', kind: 'letter', from: 0, until: 6.5, where: [{ at: 0, who: 'Pip', hand: 'both' }] }, { ...PARCEL, where: [{ at: 0, who: 'Pip', hand: 'back' }, { at: 8.6, who: 'Pip', hand: 'both' }, { at: 15.0, who: 'Juno', hand: 'left' }] }],
    powers: [{ at: 6.4, seconds: 3, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', goal: [9, 8, -9], size: 1.6, much: 1.5 }],
    lines: [{ line: 'p1', at: 3.3, who: 'Pip' }, { line: 'p2', at: 6.5, who: 'Pip' }, { line: 'p3', at: 8.9, who: 'Pip' }, { line: 'p4', at: 12.0, who: 'Pip' }, { line: 'j1', at: 15.5, who: 'Juno' }, { line: 'p5', at: 16.8, who: 'Pip' }, { line: 'j2', at: 17.9, who: 'Juno' }],
    faces: { Pip: [{ at: 0, mood: 'happy', strength: 0.6 }, { at: 3.3, mood: 'happy', nod: 14 }, { at: 6.2, mood: 'joyful', nod: -14 }, { at: 8.8, mood: 'curious', nod: 16 }, { at: 11.6, mood: 'confused' }, { at: 14.9, mood: 'surprised' }, { at: 16.7, mood: 'angry', strength: 0.9 }], Juno: [{ at: 0, mood: 'confident' }, { at: 15.1, mood: 'happy' }, { at: 17.7, mood: 'playful' }] },
    words: [{ text: 'Special Delivery', x: 960, y: 300, size: 190, color: '#fff6df', font: 'serif', weight: 800, start: 0.6, end: 3.2 }],
  },
  { name: 'Roofs', seconds: 13.5, place: { ...TOWN, picture: 'town_b', pieces: [
    { name: 'Town houses', picture: 'roofs_far', behind: 22, bottom: -11.5, height: 9, goes_on: 'mirrored', air: 0.3, air_colour: '#f2d9b8', fades: 0.4 }, { name: 'Nearer houses', picture: 'roofs_far', behind: 9, right: 7, bottom: -8.5, height: 6.5, goes_on: 'mirrored', air: 0.1, air_colour: '#f2d9b8', fades: 0.4 },
    ...roof('Roof 1', -40, 5.6), ...roof('Roof 2', 8.6, 22.5, 1.1), ...roof('Roof 3', 25.6, 38, -0.5), ...roof('Roof 4', 41.6, 95, 0.9),
    { name: 'Cloths', picture: 'cloths', behind: 0.5, right: 14, bottom: 0.85, height: 2.5, sways: 0.05 }, { name: 'Tank', picture: 'tank', behind: 0.5, right: 31, bottom: -0.7, height: 1.7 }, { name: 'Rack', picture: 'rack', behind: 0.5, right: 48, bottom: 0.7, height: 1.8 }, { name: 'Lamp', picture: 'lamp', behind: 0.5, right: 20.5, bottom: 0.9, height: 2.6 }, { name: 'Pots', picture: 'pots', behind: 0.4, right: 3.6, bottom: -0.15, height: 0.9 },
  ] },
    fight: {
      fighters: [{ ...JUNO, at: [-10, 0], faces: 90 }, { ...PIP, at: [-14.5, 0], faces: 90 }], setting: { ...EVENING, heights: [{ from: -40, to: 5.6, high: 0 }, { from: 8.6, to: 22.5, high: 1.1 }, { from: 25.6, to: 38, high: -0.5 }, { from: 41.6, to: 95, high: 0.9 }] }, style: STYLE,
      beats: [...way('Juno', 0, [-10, 0], [['run', 4.9, 0, 6.4], ['bound', 9.4, 0, 5.8], ['run', 21.9, 0, 6.4], ['somersault', 26.6, 0, 4.6], ['run', 37.3, 0, 6.4], ['bound', 42.4, 0, 5.8], ['run', 84, 0, 6.6]]), ...way('Pip', 0, [-14.5, 0], [['run', 5.0, 0, 6.2], ['bound', 9.2, 0, 5.4], ['run', 22, 0, 6.3], ['bound', 26.2, 0, 5.2], ['run', 37.5, 0, 6.3], ['bound', 42.2, 0, 5.4], ['run', 80, 0, 6.5]])],
      camera: [
        along(0, 'Juno', [[0, [-3.4, 1.2, 8.2], [-1.4, 1.1, 0], 30], [3.3, [-2.2, 1.9, 7.4], [-1.2, 1.5, 0], 30]], { blur: 0.5 }),
        along(3.3, 'Juno', [[0, [3.4, 2.1, 1.1], [-2, 2.1, 0], 26], [1.9, [2.5, 2.4, 1.3], [-2, 2.0, 0], 26]], { held: 'shoulder', blur: 0.4 }),
        { at: 5.2, view: 'free', camera_at: [24.9, -2.7, 3.1], look_at: [23.9, 1.6, 0], lens: 20, held: 'handheld', blur: 0.4 },
        along(7.0, 'Pip', [[0, [-2.5, 1.0, 1.2], [3.5, 0.5, 0], 20], [2.2, [-2.2, 1.6, 1.5], [3.5, 0.8, 0], 20]], { held: 'running', blur: 0.5 }),
        { at: 9.3, view: 'free', path: [{ after: 0, at: [41, 4, 13], look_at: [44, 2, 0], lens: 24 }, { after: 4.2, at: [52, 9, 24], look_at: [68, 3.5, -8], lens: 24 }], held: 'drone' },
      ],
    },
    things: [{ ...PARCEL, where: [{ at: 0, who: 'Juno', hand: 'left' }] }],
    powers: [{ at: 7.9, seconds: 1.6, kind: 'paper', form: 'trail', who: 'Pip', from: 'right_foot', size: 1 }],
    faces: { Pip: [{ at: 0, mood: 'determined' }, { at: 3, mood: 'angry', strength: 0.6 }], Juno: [{ at: 0, mood: 'confident' }, { at: 3.4, mood: 'playful' }] },
  },
  { name: 'Lane', seconds: 6.5, place: { picture: 'lane', horizon: 0.5, eye_height: 1.55, lens: 24, stands: 9, ground_ends: 60, light: 0.35 },
    fight: {
      fighters: [{ ...JUNO, at: [0.4, -24], faces: 0 }, { ...PIP, at: [-0.3, -28], faces: 0 }], setting: { ...EVENING, light_from: -20 }, style: STYLE,
      beats: [...way('Juno', 0, [0.4, -24], [['run', 0.5, -8, 6.2], ['somersault', -0.5, -3.6, 4.6], ['run', 0.5, 14, 6.4]]), ...way('Pip', 0, [-0.3, -28], [['run', 0.3, 11, 6.3]])],
      camera: [along(0, 'Juno', [[0, [0.2, 0.75, 4.2], [-0.1, 0.95, 0], 22], [3.2, [-0.5, 1.0, 3.4], [-0.1, 1.0, 0], 22]], { held: 'running', blur: 0.35 }), { at: 3.9, view: 'free', camera_at: [1.1, 0.35, 3.2], look_at: [0, 1.0, -4], lens: 20, blur: 0.4 }],
    },
    things: [{ ...PARCEL, where: [{ at: 0, who: 'Juno', hand: 'left' }] }],
    powers: [{ at: 1.6, seconds: 1.5, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', goal: [0.6, 3.2, -6], size: 1.5, much: 1.4 }],
    faces: { Pip: [{ at: 0, mood: 'angry' }], Juno: [{ at: 0, mood: 'laughing' }] },
  },
  { name: 'Bamboo', seconds: 27, place: { ...GROVE, pieces: [...STEMS] },
    fight: {
      fighters: [{ ...JUNO, at: [-22, 0], faces: 90 }, { ...PIP, at: [-26, 0.3], faces: 90 }], setting: WOOD, style: STYLE,
      beats: [...way('Juno', 0, [-22, 0], [['run', -3, 0, 6.6], ['somersault', 1.4, 0, 4.4]]), ...way('Pip', 0, [-26, 0.3], [['run', -1.6, 0.1, 6.2]]), turns(4.3, 'Juno', -90), { at: 4.6, who: 'Pip', does: 'guard' },
        { at: 6.9, who: 'Pip', does: 'front_kick', to: 'Juno', result: 'dodged' }, { at: 7.7, who: 'Pip', does: 'roundhouse', to: 'Juno', result: 'dodged' }, { at: 8.5, who: 'Pip', does: 'sweep', to: 'Juno', result: 'dodged' }, { at: 9.4, who: 'Pip', does: 'spin_kick', to: 'Juno', result: 'blocked' },
        { at: 10.7, who: 'Juno', does: 'sidestep' }, { at: 11.5, who: 'Juno', does: 'guard' },
        { at: 13.6, who: 'Pip', does: 'flying_kick', to: 'Juno', result: 'dodged' }, { at: 14.8, who: 'Pip', does: 'uppercut', to: 'Juno', result: 'blocked' }, { at: 15.5, who: 'Juno', does: 'palm', to: 'Pip', result: 'blocked' },
        { at: 17.2, who: 'Pip', does: 'charge', seconds: 1.3 }, { at: 17.5, who: 'Juno', does: 'charge', seconds: 1.0 }, { at: 18.8, who: 'Pip', does: 'throw' }, { at: 18.8, who: 'Juno', does: 'throw' }, { at: 21.4, who: 'Pip', does: 'leap', goal: [-0.7, 0.2], power: 2.4 }, { at: 21.5, who: 'Juno', does: 'leap', goal: [0.7, 0], power: 2.4 }],
      slow_motion: [{ at: 21.9, seconds: 2.6, speed: 0.28 }],
      camera: [
        along(0, 'Juno', [[0, [-2, 1.1, 7.5], [-1.2, 1.15, 0], 28], [3.1, [-0.4, 1.0, 6.4], [-0.6, 1.1, 0], 28]], { blur: 0.5 }),
        { at: 3.2, view: 'free', camera_at: [0.1, 0.75, 5.6], look_at: [0, 1.0, 0], lens: 26 },
        { at: 4.9, view: 'front', on: 'Pip', shows: 'chest', lens: 55, around: 25, focus: { on: 'Pip', open: 2 } },
        { at: 6.4, view: 'free', path: [{ after: 0, at: [-0.6, 0.8, 4.4], look_at: [0.4, 0.85, 0], lens: 28 }, { after: 3.4, at: [1.6, 1.0, 4.2], look_at: [1.0, 0.85, 0], lens: 28 }], held: 'handheld', blur: 0.4 },
        { at: 9.9, view: 'front', on: 'Juno', around: 15, shows: 'waist', lens: 45, focus: { on: 'Juno', open: 2 } },
        { at: 11.6, view: 'front', on: 'Pip', around: -15, shows: 'chest', lens: 55 },
        { at: 12.7, view: 'side', on: 'Pip', with: 'Juno', shows: 'full', lens: 26, circle: 70, over: 3.6, held: 'handheld', blur: 0.4 },
        { at: 16.6, view: 'side', on: 'Pip', with: 'Juno', shows: 'distant', nearer: 1.7, lens: 22, push: 0.25 },
        { at: 20.9, view: 'free', camera_at: [0.2, 0.3, 4.6], look_at: [0, 2.0, 0], lens: 20 },
        { at: 22.6, view: 'free', path: [{ after: 0, at: [0, 2.2, 3.4], look_at: [0, 2.9, 0], lens: 30 }, { after: 2, at: [0.2, 2.5, 2.6], look_at: [0, 3.0, 0], lens: 34 }] },
      ],
    },
    things: [{ ...PARCEL, where: [{ at: 0, who: 'Juno', hand: 'left' }, { at: 15.0, who: 'Juno', hand: 'right', flies: 1.2, high: 3 }, { at: 25.5, place: [0.1, 3.4, -0.6], flies: 5, high: 2.2, spins: 1 }] }],
    powers: [{ at: 0, seconds: 27, kind: 'leaves', form: 'drift', size: 1, much: 0.8 }, { at: 17.3, seconds: 1.5, kind: 'paper', form: 'swirl', who: 'Pip', size: 1.8, much: 1.6 }, { at: 17.6, seconds: 1.2, kind: 'wind', form: 'swirl', who: 'Juno', size: 1.8 }, { at: 18.8, seconds: 1.9, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', to: 'Juno', size: 2.2, much: 2 }, { at: 18.8, seconds: 1.9, kind: 'wind', form: 'stream', who: 'Juno', from: 'right_hand', to: 'Pip', size: 2.2, much: 1.4 }, { at: 20.5, seconds: 0.6, kind: 'light', form: 'burst', place: [0, 1.1, 0], size: 2.4 }],
    lines: [{ line: 'p6', at: 5.0, who: 'Pip' }, { line: 'j3', at: 10.1, who: 'Juno' }, { line: 'p7', at: 11.8, who: 'Pip' }],
    faces: { Pip: [{ at: 0, mood: 'determined' }, { at: 4.8, mood: 'angry' }, { at: 11.6, mood: 'furious' }, { at: 21.4, mood: 'surprised' }], Juno: [{ at: 0, mood: 'playful' }, { at: 10, mood: 'sly' }, { at: 17.4, mood: 'determined' }, { at: 21.4, mood: 'surprised' }] },
  },
  { name: 'Gate', seconds: 20, place: { picture: 'gate', horizon: 0.53, eye_height: 1.5, lens: 26, stands: 6.5, ground_ends: 16, light: 0.5, pieces: [{ name: 'Ferns', picture: 'ferns', behind: -3.2, bottom: -0.35, height: 0.8, goes_on: 'mirrored', sways: 0.03 }] },
    fight: {
      fighters: [{ ...MOSS, at: [0, -0.4], faces: 0 }, { ...PIP, at: [-1.25, 0.9], faces: 150 }, { ...JUNO, at: [1.3, 0.9], faces: -150 }], setting: WOOD, style: STYLE,
      beats: [turns(0, 'Moss', 0), turns(0, 'Pip', 150), turns(0, 'Juno', -150), turns(8.3, 'Moss', 45), turns(13.9, 'Juno', -90), turns(14.2, 'Pip', 90)],
      camera: [
        { at: 0, view: 'free', path: [{ after: 0, at: [0.2, 2.6, 2.2], look_at: [0, 1.7, -0.4], lens: 40 }, { after: 2.4, at: [0.1, 1.5, 2.6], look_at: [0, 1.15, -0.4], lens: 40 }] },
        { at: 2.9, view: 'free', camera_at: [0, 1.5, 6.4], look_at: [0, 1.0, 0], lens: 30 },
        { at: 5.3, view: 'front', on: 'Moss', shows: 'chest', lens: 60, focus: { on: 'Moss', open: 2 } },
        { at: 8.6, view: 'over', on: 'Juno', with: 'Moss', shows: 'chest', lens: 50, focus: { on: 'Moss', open: 2 } },
        { at: 10.6, view: 'front', on: 'Juno', shows: 'chest', lens: 65, push: 0.15, focus: { on: 'Juno', open: 1.8 } },
        { at: 15.6, view: 'front', on: 'Pip', shows: 'chest', lens: 60, focus: { on: 'Pip', open: 1.8 } },
        { at: 17.9, view: 'free', path: [{ after: 0, at: [0, 1.2, 5.2], look_at: [0, 0.95, 0], lens: 32 }, { after: 2, at: [0, 1.5, 6.6], look_at: [0, 1.2, 0], lens: 32 }] },
      ],
    },
    things: [{ ...PARCEL, where: [{ at: 0, place: [0.1, 3.6, -0.3] }, { at: 0.9, who: 'Moss', hand: 'both', flies: 0.9, high: 0.1, spins: 0.5 }, { at: 9.9, who: 'Juno', hand: 'both', flies: 0.5, high: 0.1, spins: 0 }] }],
    powers: [{ at: 0, seconds: 20, kind: 'leaves', form: 'drift', size: 1, much: 0.7 }, { at: 0.7, seconds: 1.8, kind: 'leaves', form: 'swirl', who: 'Moss', size: 2, much: 1.4 }],
    lines: [{ line: 'm1', at: 2.4, who: 'Moss' }, { line: 'm2', at: 5.6, who: 'Moss' }, { line: 'm3', at: 8.5, who: 'Moss' }, { line: 'j4', at: 10.9, who: 'Juno' }, { line: 'j5', at: 12.4, who: 'Juno' }, { line: 'p8', at: 15.8, who: 'Pip' }],
    faces: { Moss: [{ at: 0, mood: 'plain' }, { at: 2.3, mood: 'annoyed', strength: 0.6 }, { at: 5.4, mood: 'curious', nod: 16 }, { at: 8.2, mood: 'happy' }], Juno: [{ at: 0, mood: 'surprised' }, { at: 3.4, mood: 'embarrassed' }, { at: 10.5, mood: 'surprised' }, { at: 12.2, mood: 'sad', strength: 0.8 }, { at: 17.6, mood: 'moved' }], Pip: [{ at: 0, mood: 'surprised' }, { at: 3.4, mood: 'embarrassed' }, { at: 15.4, mood: 'shy' }, { at: 17.2, mood: 'happy' }] },
  },
  { name: 'Terrace', seconds: 19, into: 'fade', place: { picture: 'terrace', horizon: 0.5, eye_height: 1.4, lens: 26, stands: 6, ground_ends: 9, light: 0.5 },
    fight: {
      fighters: [{ ...PIP, at: [-0.95, 0.15], faces: 70 }, { ...JUNO, at: [0.15, -0.1], faces: -40 }, { ...MOSS, at: [1.25, 0.15], faces: -50 }], setting: NIGHT, style: STYLE,
      beats: [turns(0, 'Pip', 65), turns(0, 'Juno', -20), turns(0, 'Moss', -45), turns(12.6, 'Pip', 180), turns(12.9, 'Juno', 180), turns(13.1, 'Moss', 180)],
      camera: [
        { at: 0, view: 'free', path: [{ after: 0, at: [0, 1.7, 7.4], look_at: [0, 1.5, 0], lens: 28 }, { after: 3.6, at: [0, 1.25, 4.6], look_at: [0.1, 1.0, 0], lens: 30 }], held: 'steady' },
        { at: 4.0, view: 'front', on: 'Juno', around: -12, shows: 'chest', lens: 60, focus: { on: 'Juno', open: 1.8 } },
        { at: 6.3, view: 'front', on: 'Pip', around: 12, shows: 'chest', lens: 60, focus: { on: 'Pip', open: 1.8 } },
        { at: 8.4, view: 'front', on: 'Moss', around: -10, shows: 'chest', lens: 60, focus: { on: 'Moss', open: 1.8 } },
        { at: 10.4, view: 'free', camera_at: [0.1, 1.2, 4.0], look_at: [0.1, 1.05, 0], lens: 32 },
        { at: 12.8, view: 'free', path: [{ after: 0, at: [0.1, 1.15, 3.8], look_at: [0.1, 1.35, -2], lens: 28 }, { after: 6, at: [0.1, 2.6, 5.6], look_at: [0.1, 4.0, -6], lens: 26 }], held: 'drone' },
      ],
    },
    things: [{ name: 'cake', kind: 'cake', where: [{ at: 0, who: 'Juno', hand: 'both' }] }],
    powers: [{ at: 12.9, seconds: 2.2, kind: 'paper', form: 'stream', who: 'Pip', from: 'right_hand', goal: [2, 7, -12], size: 1.3, much: 0.6 }],
    lines: [{ line: 'j6', at: 4.2, who: 'Juno' }, { line: 'p9', at: 6.5, who: 'Pip' }, { line: 'm4', at: 8.6, who: 'Moss' }],
    faces: { Juno: [{ at: 0, mood: 'moved' }, { at: 4, mood: 'embarrassed' }, { at: 10.3, mood: 'laughing' }], Pip: [{ at: 0, mood: 'happy' }, { at: 6.3, mood: 'laughing' }], Moss: [{ at: 0, mood: 'happy' }, { at: 8.3, mood: 'pleading' }, { at: 10.3, mood: 'laughing' }] },
    words: [{ text: 'Special Delivery', x: 960, y: 330, size: 150, color: '#fff6df', font: 'serif', weight: 800, start: 15, end: 19 }],
  },
];

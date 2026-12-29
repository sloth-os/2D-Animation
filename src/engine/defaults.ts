import { anim } from './anim.ts';
import type {
  Asset, AudioClip, Camera, Character, Content, Effect, EffectKind, Layer, Look, Project, Scene, Transform,
} from './types.ts';

let counter = 0;
export function uid(prefix: string): string {
  counter = (counter + 1) % 1296;
  const rnd = globalThis.crypto?.getRandomValues
    ? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(5)), (b) => (b % 36).toString(36)).join('')
    : Math.random().toString(36).slice(2, 7);
  return `${prefix}_${rnd}${counter.toString(36).padStart(2, '0')}`;
}

export const newTransform = (x: number, y: number): Transform => ({
  x: anim(x), y: anim(y), scaleX: anim(1), scaleY: anim(1), rotation: anim(0), opacity: anim(1),
});
export const newCamera = (width: number, height: number): Camera => ({
  x: anim(width / 2), y: anim(height / 2), zoom: anim(1), rotation: anim(0), shake: anim(0),
});

export function newLayer(name: string, content: Content, x: number, y: number, extra: Partial<Layer> = {}): Layer {
  return {
    id: uid('lay'), name, visible: true, locked: false, start: 0, end: null, depth: 0, pinned: false,
    blend: 'normal', transform: newTransform(x, y), content, ...extra,
  };
}
export function newScene(project: Pick<Project, 'width' | 'height' | 'fps'>, extra: Partial<Scene> = {}): Scene {
  return {
    id: uid('scn'), name: 'Scene', duration: Math.round(project.fps * 4), background: '#f4efe6', note: '',
    transition: { type: 'cut', frames: 0 }, camera: newCamera(project.width, project.height), layers: [], ...extra,
  };
}
export function newClip(extra: Partial<AudioClip> & Pick<AudioClip, 'track' | 'source'>): AudioClip {
  return {
    id: uid('aud'), name: 'Sound', sceneId: null, start: 0, duration: 24, offset: 0, volume: 1, fadeIn: 0,
    fadeOut: 0, loop: false, text: '', characterId: null, mouth: [], ...extra,
  };
}
export const DEFAULT_LOOK: Look = {
  species: 'person', build: 'adult', skin: '#f1c8a0', hair: '#4a2f27', hairStyle: 'short', top: '#3d7ea6',
  bottom: '#34495e', shoes: '#2c2c34', accessory: 'none', accessoryColor: '#d1495b',
};
export const newCharacter = (name: string, look: Partial<Look> = {}, description = ''): Character => ({
  id: uid('chr'), name, description, look: { ...DEFAULT_LOOK, ...look },
});
export const newAsset = (extra: Omit<Asset, 'id' | 'createdAt'>): Asset => ({
  id: uid('ast'), createdAt: new Date().toISOString(), ...extra,
});

export function newProject(extra: Partial<Project> = {}): Project {
  const base = { width: 1280, height: 720, fps: 24, ...extra };
  return {
    format: '2d-animation', version: 1, id: uid('prj'), name: 'Untitled film', captions: false, script: '',
    style: '', characters: [], scenes: [newScene(base, { name: 'Scene 1' })], audio: [], assets: [], ...base,
  };
}
export const newDrawing = (): Content => ({ type: 'drawing', cels: [] });
export const newText = (text: string, extra: Partial<Extract<Content, { type: 'text' }>> = {}): Content => ({
  type: 'text', text, font: 'rounded', size: 64, color: '#1d2433', align: 'center', weight: 700, outline: '',
  effect: 'none', width: 0, ...extra,
});
export const newShape = (extra: Partial<Extract<Content, { type: 'shape' }>> = {}): Content => ({
  type: 'shape', kind: 'rect', width: 200, height: 140, fill: '#e76f51', stroke: '', strokeWidth: 0, sides: 5,
  radius: 0, ...extra,
});

/** What a fresh block shows until it is given its own words and numbers. */
export const BLOCKS: { [T in 'number' | 'icon' | 'chart' | 'plot' | 'diagram' | 'code' | 'formula' | 'screen']: Extract<Content, { type: T }> } = {
  number: { type: 'number', from: 0, to: 100, seconds: 1.6, decimals: 0, prefix: '', suffix: '%', size: 150, color: '@accent', font: 'sans', weight: 800, align: 'center' },
  icon: { type: 'icon', name: 'sparkles', width: 160, height: 160, color: '@accent', strokeWidth: 1.8 },
  chart: { type: 'chart', kind: 'columns', width: 900, height: 500, data: 'Quarter,Sales\nSpring,42\nSummer,61\nAutumn,55\nWinter,88', title: 'Sales by season', source: '', prefix: '', suffix: '', seconds: 1.4, values: true, colors: [], cues: [] },
  plot: { type: 'plot', width: 900, height: 520, functions: 'sin(x) : sine\ncos(x) : cosine', x: [-6.5, 6.5], y: [0, 0], seconds: 1.8, colors: [], cues: [] },
  diagram: { type: 'diagram', width: 1000, height: 420, source: 'Browser (globe) -> Server (server): request\nServer -> Database (database): query', flow: 'auto', seconds: 1.8, colors: [], cues: [] },
  code: { type: 'code', width: 860, height: 420, code: 'function greet(name: string) {\n  return `Hello, ${name}!`;\n}\n\nconsole.log(greet("world"));', language: 'typescript', title: 'greet.ts', size: 26, lines: true, typing: false, dark: true, cues: [] },
  formula: { type: 'formula', tex: 'e^{i\\pi} + 1 = 0', size: 110, color: '', width: 900, height: 260, writing: true, set: {}, cues: [] },
  screen: { type: 'screen', device: 'browser', width: 1000, height: 600, source: 'brand: Acme\nnav: Home | Pricing | Docs\ntitle: Welcome back, Ada\nstats: Revenue = $48,200 (+12%) | Orders = 1,204 (+3%) | Refunds = 18\nchart: Orders = 12,18,15,22,27,31,38\nbutton: New report | Share', url: 'app.acme.com', dark: false, follow: true, cues: [] },
};
export const newBlock = <T extends keyof typeof BLOCKS>(type: T, extra: Partial<(typeof BLOCKS)[T]> = {}): (typeof BLOCKS)[T] => ({ ...structuredClone(BLOCKS[type]), ...extra });

const FIRST: Record<EffectKind, [amount: number, size: number, color: string, angle: number, soft: number]> = {
  blur: [1, 12, '', 0, 0], glow: [0.8, 24, '', 0, 0], shade: [0.45, 22, '#2a2140', 135, 4], rim: [0.8, 8, '#fff3d6', -45, 1.5],
  outline: [1, 6, '#ffffff', 0, 0], tint: [0.4, 0, '#1b2a5a', 0, 0], color: [1, 1, '', 0, 0], wave: [6, 80, '', 0, 1],
};
export const newEffect = (kind: EffectKind, extra: Partial<Effect> = {}): Effect => { const [amount, size, color, angle, soft] = FIRST[kind]; return { id: uid('fx'), kind, color, amount: anim(amount), size: anim(size), angle, soft, ...extra }; };
export const newGroup = (width: number, height: number): Content => ({ type: 'group', width, height });

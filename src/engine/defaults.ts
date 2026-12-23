import { anim } from './anim.ts';
import type {
  Asset, AudioClip, Camera, Character, Content, Layer, Look, Project, Scene, Transform,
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
  x: anim(width / 2), y: anim(height / 2), zoom: anim(1), rotation: anim(0),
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

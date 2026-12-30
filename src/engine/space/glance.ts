import type { Space } from './index.ts';

/** Pictures of action that were drawn ahead of time, for playing only. What is delivered is always drawn anew. */
export const glance = { on: false, all: new WeakMap<object, Map<number, CanvasImageSource>>() };
export const at100 = (frame: number) => Math.round(frame * 100);
export const glanced = (s: Space, frame: number): CanvasImageSource | undefined => (glance.on ? glance.all.get(s)?.get(at100(frame)) : undefined);

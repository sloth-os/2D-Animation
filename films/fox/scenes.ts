import type { Director } from '../director.ts';

export type Speak = (scene: string | number, key: string, at: number) => Promise<number>;
export interface Options { value: (n: string) => string | undefined; has: (n: string) => boolean }
export async function build(_d: Director, _speak: Speak, _o: Options) { /* The scenes follow. */ }

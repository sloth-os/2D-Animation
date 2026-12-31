import type { Director } from '../director.ts';

export type Speak = (scene: string | number, key: string, at: number, who?: string) => Promise<number>;
/** The film itself. */
export async function build(d: Director, _speak: Speak, _o: { value: (n: string) => string | undefined; has: (n: string) => boolean }) {
  await d.h.flush();
  d.h.close();
}

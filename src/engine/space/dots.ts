import type { Look } from './bring.ts';

/** A picture as its dots, in a page or beside it. */
export const lookHere: Look = async (bytes, mime) => { const b = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime })), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(b, 0, 0); b.close(); return x.getImageData(0, 0, c.width, c.height); };

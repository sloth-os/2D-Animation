/** Is the index of an MP4 ahead of its pictures? Then a page can play it while it is still arriving. */
export async function quickStart(read: (from: number, to: number) => Promise<Uint8Array>): Promise<boolean | undefined> {
  for (let at = 0, i = 0; i < 16; i++) {
    const b = await read(at, at + 16); if (b.length < 8) return undefined;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = String.fromCharCode(...b.subarray(4, 8)); let size = v.getUint32(0);
    if (tag === 'moov') return true; if (tag === 'mdat') return false;
    if (size === 1 && b.length >= 16) size = Number(v.getBigUint64(8)); if (size < 8) return undefined; at += size;
  }
  return undefined;
}

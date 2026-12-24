/** Vector pictures drawn as large as they are shown, so that a close-up or a 4K export finds no pixels in them. Sizes go up in steps, and the ones used last are kept. */
export class Sharp<T extends { width: number; height: number }> {
  private made = new Map<string, T>();
  private room: number;
  /** `room` is how many pixels may be kept. */
  constructor(room = 96e6) { this.room = room; }
  /** The picture for a place `across` output pixels wide. `base` is the picture at its own size, `paint` draws it at another. */
  at(id: string, base: T, across: number, paint: (width: number, height: number) => T | null): T {
    const most = Math.min(8192 / Math.max(base.width, base.height), Math.sqrt(4e7 / (base.width * base.height))), need = across / base.width; if (!(need > 1.05) || most <= 1.05) return base;
    const k = Math.min(most, [1.5, 2, 3, 4, 6, 8, 12, 16].find((s) => s >= need * 0.98) ?? 24), key = `${id}@${k}`; let out = this.made.get(key);
    if (out) this.made.delete(key); else { const fresh = paint(Math.round(base.width * k), Math.round(base.height * k)); if (!fresh) return base; out = fresh; }
    this.made.set(key, out); let sum = 0; for (const v of this.made.values()) sum += v.width * v.height;
    for (const [old, v] of this.made) { if (sum <= this.room || old === key) break; this.made.delete(old); sum -= v.width * v.height; }
    return out;
  }
  clear() { this.made.clear(); }
}

/** The same SVG, told to be another size. */
export function resized(svg: string, width: number, height: number) {
  return svg.replace(/<svg\b[^>]*>/i, (tag) => {
    const size = (name: string) => parseFloat(new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, 'i').exec(tag)?.[1] ?? ''), w = size('width'), h = size('height'), box = /\sviewBox\s*=/i.test(tag) || !(w > 0 && h > 0) ? '' : ` viewBox="0 0 ${w} ${h}"`;
    return tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/^<svg/i, `<svg width="${width}" height="${height}"${box}`);
  });
}

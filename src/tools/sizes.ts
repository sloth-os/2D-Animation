/** Letters as large as the longest version of the code allows. */
export function codeSize(texts: string[], w: number, h: number, numbered: boolean) {
  const rows = Math.max(3, ...texts.map((t) => t.split('\n').length)), cols = Math.max(24, ...texts.flatMap((t) => t.split('\n').map((l) => l.length))) + (numbered ? 4.5 : 0) + 3.5, size = Math.max(8, Math.min(w / (cols * 0.605), h / (rows * 1.55 + 3.6), Math.min(w, h) * 0.075));
  return { size: Math.round(size * 10) / 10, width: Math.round(Math.min(w, Math.max(size * cols * 0.605, w * 0.55))), height: Math.round(Math.min(h, size * (rows * 1.55 + 3.6))) };
}
export function deviceSize(device: string, w: number, h: number) { const ratio = { browser: 1.62, window: 1.55, laptop: 1.55, tablet: 1.36, phone: 0.48, none: w / h }[device] ?? 1.6, k = Math.min(w, h * ratio); return { width: Math.round(k), height: Math.round(k / ratio) }; }

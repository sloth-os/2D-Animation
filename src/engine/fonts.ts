/** Families that look alike on most computers, so a film does not change much from one to the next. */
export const FONTS: Record<string, string> = {
  rounded: '"Nunito", "Quicksand", "Arial Rounded MT Bold", "Hiragino Maru Gothic ProN", "Trebuchet MS", sans-serif',
  sans: '"Inter", "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  comic: '"Comic Neue", "Comic Sans MS", "Chalkboard SE", cursive',
  mono: '"JetBrains Mono", Menlo, Consolas, monospace',
};

/** The letters a name stands for: the studio's own, or some that came with the film. */
export const family = (name: string) => FONTS[name] ?? (/^font-[\w-]+$/.test(name) ? `"${name}", ${FONTS.sans}` : FONTS.sans);

/** About how wide a line is, where there is no canvas to measure it with. */
export function guessWidth(text: string, size: number, weight = 700, font = 'sans'): number {
  if (font === 'mono') return [...text].length * size * 0.605;
  let w = 0;
  for (const c of text) w += /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1 : /[iljI.,:;'!|]/.test(c) ? 0.29 : /[ftr()[\]\- ]/.test(c) ? 0.36 : /[mwMW@%]/.test(c) ? 0.9 : /[A-Z]/.test(c) ? 0.7 : /[0-9]/.test(c) ? 0.61 : 0.58;
  return w * size * (font === 'serif' ? 0.93 : 1) * (1 + (weight - 600) * 0.00022);
}

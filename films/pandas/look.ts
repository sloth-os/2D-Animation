import type { Director } from '../director.ts';

/** How the film looks, and who is in it. Everything here is our own: two pandas, their grove, and the way they are drawn. */
export const STYLE = 'hand-drawn 2D anime action film, strong tapered black ink outlines, flat cel shading in two tones, painted gouache backgrounds, dramatic rim light, high contrast, limited palette of ink black, bone white, jade green, violet and one red accent. Drawn animation, never 3D, never photographic. No text, no letters, no watermark';
export const BAO = 'BAO, a young giant panda who stands and fights upright like a human martial artist: compact, lean and quick, white fur with black round ears, black eye patches, black arms and black legs, bright amber eyes, a long torn red scarf that streams behind him, cream cloth wrapped around his forearms, a dark teal sleeveless jacket tied with a rope belt, short loose dark trousers, bare paws';
export const KURO = 'KURO, a towering older giant panda who stands and fights upright like a human warrior: twice as broad as BAO, ash-grey and black fur, a pale scar across his blind white left eye, his other eye glowing violet, a long tattered charcoal coat with a high collar open over his chest, heavy dark iron bracers, a tied-back tuft of black fur';

/** Model sheets and places. Shots are made to match them, so the pandas stay the same from shot to shot. */
export const SHEETS: Record<string, string> = {
  bao: `Character model sheet on a plain pale grey background: ${BAO}. One full-body fighting stance on the left, one full-body back view in the middle, one large close-up of his determined face on the right. The same character three times`,
  kuro: `Character model sheet on a plain pale grey background: ${KURO}. One full-body looming stance on the left, one full-body back view in the middle, one large close-up of his cold scarred face on the right. The same character three times`,
  court: 'The wide stone courtyard of a ruined mountain temple in heavy rain at dusk: broken pillars, a cracked great stone gate, burnt giant bamboo behind it, wet flagstones that mirror a bruised violet and green sky. Low camera, nobody in the picture',
};
export async function sheets(d: Director, names: string[] = Object.keys(SHEETS)) { for (const n of names) await d.set(n, SHEETS[n]); }

/** The still that a shot starts from, and what happens in it. Without a still it follows the pictures in `like`. */
export interface Shot { seconds: number; still?: string; like?: string[]; move: string }
const DRAWN = 'Hand-drawn 2D anime fight animation of the highest quality, drawn on twos with snappy timing: long held poses, then explosive moves with smear frames and motion lines. Solid weight, clear silhouettes, consistent characters with exactly two arms and two legs each, no morphing. Sound: only the noises of the fight and the rain, no music and no voices.';
export const drawn = (move: string) => `${move} ${DRAWN}`;

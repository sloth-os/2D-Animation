/** What the small films with the character sets share: scenes, figures with a shade under their feet, and the way out. */
import { writeFileSync } from 'node:fs';
import { spans } from '../../src/engine/film.ts';
import type { Director } from '../director.ts';
import { tidy } from './sets.ts';

export type Cue = Record<string, unknown>;
export const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
export function stage(d: Director) {
  const t = d.do; let first = true;
  return {
    async scene(name: string, seconds: number, place: string) { const id = first ? d.h.store.project.scenes[0].id : ((await t('add_scene', { name, seconds, transition: 'fade', transition_seconds: 0.4 })).id as string); if (first) await t('update_scene', { scene: id, name, seconds }); first = false; await t('add_media', { scene: id, asset: d.known(place)!, name: 'Place', fill_picture: true }); return id; },
    /** Puts a set into a scene and directs it. */
    async figure(s: string, set: string, place: Cue, cues: Cue[]) {
      // A soft spot of shade goes with the feet, or lies under a figure that sits.
      const wide = (place.height as number) * (place.pose ? 0.86 : 0.56), shade = `Shade of ${set}`; await t('add_shape', { scene: s, shape: 'ellipse', name: shade, x: place.x, y: (place.y as number) - (place.pose ? 14 : 4), width: wide, height: wide * 0.13, fill: '#0a1024', opacity: 0.4 });
      let x = place.x; const keys: Cue[] = []; for (const q of cues) if (q.move_to_x != null) { keys.push({ at: q.at, x, ease: 'linear' }, { at: (q.at as number) + (q.move_seconds as number), x: q.move_to_x }); x = q.move_to_x; } if (keys.length) await t('animate', { scene: s, layer: shade, keys });
      await t('place_set', { scene: s, set, name: set, ...place }); await t('direct_puppet', { scene: s, layer: set, cues });
    },
    /** Lets each shade go where its figure goes, and sounds its steps, after the studio has sent figures on their way. */
    async shades(s: string) {
      const p = d.h.store.project, all = p.scenes.find((q) => q.id === s)!; for (const l of all.layers.filter((q) => q.content.type === 'puppet' && q.transform.x.keys.length)) {
        await t('animate', { scene: s, layer: `Shade of ${l.name}`, keys: l.transform.x.keys.map((k) => ({ at: k.frame / p.fps, x: k.value, ease: k.ease })) });
        for (const [i, k] of l.transform.x.keys.entries()) { const b = l.transform.x.keys[i + 1]; if (b && Math.abs(b.value - k.value) > 1) await t('add_sound', { scene: s, effect: 'footsteps', at: k.frame / p.fps, volume: 0.3, seconds: (b.frame - k.frame) / p.fps }); }
      }
    },
    camera: (s: string, keys: [number, number, number, number][]) => t('animate', { scene: s, layer: 'camera', keys: keys.map(([at, x, y, zoom]) => ({ at, x, y, zoom, ease: 'inOut' })) }),
    sound: (s: string, effect: string, at: number, volume = 0.5, seconds?: number) => t('add_sound', { scene: s, effect, at, volume, ...(seconds && { seconds }) }),
    /** Only what plays stays in the film. Then single frames, or the video. */
    async finish(height: number) {
      tidy(d); const film = d.h.store.project, all = spans(film), frames = value('frames'), out = value('render');
      if (frames) for (const at of (value('at') ?? '1').split(',').map(Number)) { const f = Math.round(at * film.fps), i = all.findLastIndex((s) => f >= s.start), r = await d.h.renderFrame(i, f - all[i].start, 960); writeFileSync(`${frames}-${at}.jpg`, Buffer.from((r as { data: string }).data, 'base64')); }
      if (out) await d.h.render(out, height); await d.h.flush(); d.h.close(); process.exit(0);
    },
  };
}

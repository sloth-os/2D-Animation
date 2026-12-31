import { newClip } from '../engine/defaults.ts';
import { filmLength } from '../engine/film.ts';
import { mouthFromAudio, mouthFromText } from '../engine/lipsync.ts';
import { voiceLevel } from '../engine/mix.ts';
import type { Asset, Pcm } from '../engine/types.ts';
import type { Store } from '../state/store.ts';
import { mediaLayer } from '../tools/film-tools.ts';
import type { Job } from './jobs.ts';

/** Put finished material where it was asked for: under a line, in a scene, under the film. */
export function placeResult(store: Store, job: Job, assets: Asset[], sound: (id: string) => Pcm | null) {
  const asset = assets[0], p = store.project;
  if (!asset || !job.place || p.id !== job.filmId) return;
  const place = job.place;
  if (place.type === 'speech' && place.tongue) voiceTongue(store, place.tongue, place.clipId, asset, sound(asset.id), job.words);
  else if (place.type === 'speech') voiceLine(store, place.clipId, asset, sound(asset.id), job.words);
  else if (place.type === 'scene') {
    if (!p.scenes.some((s) => s.id === place.sceneId)) return;
    store.update(`Place ${asset.name}`, (d) => {
      const scene = d.scenes.find((s) => s.id === place.sceneId)!, layer = mediaLayer(p, asset, { fill_picture: place.fill });
      if (place.fill) scene.layers.unshift(layer as never); else scene.layers.push(layer as never);
    });
  } else {
    const scene = p.scenes.find((s) => s.id === place.sceneId), room = scene ? scene.duration : filmLength(p), length = Math.round((asset.seconds ?? 10) * p.fps);
    store.update(`Place ${asset.name}`, (d) => { d.audio.push(newClip({ name: asset.name, track: 'music', sceneId: scene?.id ?? null, start: 0, duration: Math.max(1, Math.min(room, length)), volume: 0.6, fadeOut: Math.round(p.fps), source: { type: 'asset', assetId: asset.id } })); });
  }
}

/** Give a line its recording in another language. The first recording and the timing of the film stay as they are. */
export function voiceTongue(store: Store, code: string, clipId: string, asset: Asset, pcm: Pcm | null, words?: Job['words']) {
  const p = store.project, own = p.tongues?.find((t) => t.code === code)?.lines[clipId]; if (!own) return; const seconds = asset.seconds ?? 2;
  store.update(`Voice a line in ${code}`, (d) => { const t = d.tongues!.find((x) => x.code === code)!; t.dub = true; t.lines[clipId] = { text: own.text, assetId: asset.id, duration: Math.max(1, Math.ceil(seconds * p.fps)), mouth: words?.length ? mouthFromText(own.text, seconds, words, code) : pcm ? mouthFromAudio(pcm, own.text, code) : mouthFromText(own.text, seconds, undefined, code), ...(pcm && { volume: voiceLevel(pcm) }) }; });
}
/** Give a line its recording: the line takes the recording's length and the mouth follows the voice. */
export function voiceLine(store: Store, clipId: string, asset: Asset, pcm: Pcm | null, words?: Job['words']) {
  const p = store.project, clip = p.audio.find((c) => c.id === clipId);
  if (!clip) return;
  const seconds = asset.seconds ?? clip.duration / p.fps, duration = Math.max(1, Math.ceil(seconds * p.fps));
  store.update(`Voice ${clip.name}`, (d) => {
    const c = d.audio.find((x) => x.id === clipId)!;
    c.source = { type: 'asset', assetId: asset.id }; c.duration = duration; c.offset = 0;
    // A loudness somebody chose stays.
    if (pcm && c.volume === 1) c.volume = voiceLevel(pcm);
    c.mouth = words?.length ? mouthFromText(c.text, seconds, words, p.language) : pcm ? mouthFromAudio(pcm, c.text, p.language) : mouthFromText(c.text, seconds, undefined, p.language);
    const scene = d.scenes.find((s) => s.id === c.sceneId), end = c.start + duration + Math.round(p.fps * 0.25);
    if (scene && end > scene.duration) scene.duration = end;
  });
}

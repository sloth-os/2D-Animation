import { spans } from './film.ts';
import { isShown, layerCorners } from './render.ts';
import type { Project } from './types.ts';

export interface Issue { level: 'problem' | 'note'; scene?: string; text: string }

/** What a careful assistant editor would point out before the film is exported. */
export function checkFilm(project: Project): Issue[] {
  const out: Issue[] = [], fps = project.fps, at = (f: number) => `${(f / fps).toFixed(1)}s`;
  const all = spans(project), has = new Set(project.assets.map((a) => a.id));
  project.scenes.forEach((scene, index) => {
    const add = (level: Issue['level'], text: string) => out.push({ level, scene: `${index + 1}. ${scene.name}`, text });
    if (!scene.layers.length) add('problem', 'The scene is empty.');
    if (scene.duration < fps * 0.5) add('note', `The scene lasts only ${at(scene.duration)}.`);
    for (const layer of scene.layers) {
      const c = layer.content;
      if (layer.start >= scene.duration) add('problem', `"${layer.name}" starts after the scene ends.`);
      if ((c.type === 'image' || c.type === 'video') && !has.has(c.assetId)) add('problem', `"${layer.name}" has no material.`);
      if (c.type === 'character' && !project.characters.some((x) => x.id === c.characterId)) add('problem', `"${layer.name}" has no character.`);
      if (c.type === 'drawing' && !c.cels.some((x) => x.strokes.length)) add('note', `Drawing layer "${layer.name}" is blank.`);
      if (c.type === 'character') {
        for (const cue of c.actions) if (cue.frame >= scene.duration) { add('note', `"${layer.name}" has an action at ${at(cue.frame)}, after the scene ends.`); break; }
      }
      if (c.type !== 'character' && c.type !== 'text') continue;
      const end = Math.min(layer.end ?? scene.duration, scene.duration), from = layer.start;
      let seen = false, sampled = false;
      for (let f = from; f < end; f += Math.max(1, Math.floor((end - from) / 12))) {
        if (!isShown(layer, f)) continue;
        const q = layerCorners(project, scene, layer, f);
        if (!q) continue;
        sampled = true;
        const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
        if (Math.max(...xs) > 0 && Math.min(...xs) < project.width && Math.max(...ys) > 0 && Math.min(...ys) < project.height) { seen = true; break; }
      }
      if (sampled && !seen) add('problem', `"${layer.name}" is never inside the picture.`);
    }
    for (const prop of ['x', 'y', 'zoom'] as const) if (scene.camera[prop].keys.some((k) => k.frame > scene.duration)) { add('note', 'The camera has keys after the scene ends.'); break; }
  });
  const lines = project.audio.filter((c) => c.track === 'dialogue');
  for (const clip of project.audio) {
    const index = project.scenes.findIndex((s) => s.id === clip.sceneId), scene = index >= 0 ? `${index + 1}. ${project.scenes[index].name}` : undefined;
    if (clip.sceneId && index < 0) out.push({ level: 'problem', text: `Sound "${clip.name}" belongs to a scene that is gone.` });
    if (clip.source.type === 'asset' && !has.has(clip.source.assetId)) out.push({ level: 'problem', scene, text: `Sound "${clip.name}" has no recording.` });
    if (index >= 0 && clip.track === 'dialogue' && clip.start + clip.duration > project.scenes[index].duration) out.push({ level: 'problem', scene, text: `The line "${clip.text.slice(0, 40)}" runs ${at(clip.start + clip.duration - project.scenes[index].duration)} past the end of the scene.` });
    if (clip.track === 'dialogue') for (const other of lines) if (other !== clip && other.id > clip.id && other.sceneId === clip.sceneId && clip.start < other.start + other.duration && other.start < clip.start + clip.duration) out.push({ level: 'note', scene, text: `Two lines overlap: "${clip.text.slice(0, 30)}" and "${other.text.slice(0, 30)}".` });
  }
  const silent = lines.filter((c) => c.source.type === 'silent').length;
  if (silent) out.push({ level: 'note', text: `${silent} ${silent === 1 ? 'line has' : 'lines have'} no voice yet: record ${silent === 1 ? 'it' : 'them'}, or generate ${silent === 1 ? 'it' : 'them'} with mm-gateway.${project.captions ? '' : ' Captions are off, so nobody can follow what is said.'}` });
  if (!project.audio.length) out.push({ level: 'note', text: 'The film has no sound.' });
  if (all.length && all[all.length - 1].end / fps > 900) out.push({ level: 'note', text: 'The film is over 15 minutes long. Exporting it in one go needs a lot of memory.' });
  return out;
}

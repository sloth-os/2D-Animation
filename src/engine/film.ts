import type { AudioClip, Project } from './types.ts';

export interface Span { index: number; start: number; end: number }

/** Where every scene sits on the film's timeline. A transition overlaps the previous scene. */
export function spans(project: Project): Span[] {
  const out: Span[] = [];
  let cursor = 0;
  project.scenes.forEach((scene, index) => {
    const start = index === 0 ? 0 : cursor - overlap(project, index);
    out.push({ index, start, end: start + scene.duration });
    cursor = start + scene.duration;
  });
  return out;
}

/** Frames shared with the previous scene: never more than half of either scene, so three never meet. */
export function overlap(project: Project, index: number): number {
  const scene = project.scenes[index], before = project.scenes[index - 1];
  if (!before || !scene || scene.transition.type === 'cut') return 0;
  return Math.max(0, Math.min(Math.round(scene.transition.frames),
    Math.floor(scene.duration / 2), Math.floor(before.duration / 2)));
}

export function filmLength(project: Project): number {
  const all = spans(project);
  return all.length ? all[all.length - 1].end : 0;
}

/** The scene (and the one leaving, during a transition) at a film frame. */
export function locate(project: Project, frame: number) {
  const all = spans(project);
  if (!all.length) return null;
  frame = Math.max(0, Math.min(frame, all[all.length - 1].end - 1));
  let current = all[0];
  for (const span of all) if (frame >= span.start) current = span;
  const shared = overlap(project, current.index);
  const local = frame - current.start;
  const leaving = shared > 0 && local < shared ? all[current.index - 1] : null;
  return {
    index: current.index, local,
    leaving: leaving && { index: leaving.index, local: frame - leaving.start, progress: (local + 1) / (shared + 1) },
  };
}

/** Film frame at which a clip starts, or null when its scene is gone. */
export function clipStart(project: Project, clip: AudioClip, all = spans(project)): number | null {
  if (!clip.sceneId) return clip.start;
  const index = project.scenes.findIndex((s) => s.id === clip.sceneId);
  return index < 0 ? null : all[index].start + clip.start;
}

export function timecode(frame: number, fps: number): string {
  const total = Math.max(0, frame) / fps;
  const m = Math.floor(total / 60), s = Math.floor(total % 60), f = Math.floor(Math.max(0, frame) % fps);
  return `${m}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
}

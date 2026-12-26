import { cut, cutTo } from '../engine/cut.ts';
import { CLOSENESS, follow, followed, type Closeness } from '../engine/follow.ts';
import { canHold } from '../engine/hold.ts';
import { fail, findLayer, findScene, inScene, json, SCENE, sec, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

export const cameraTools: Tool[] = [
  tool({
    name: 'follow_with_camera', title: 'Let the camera follow', description: 'Work out the camera of a scene by itself. It frames whoever moves, speaks, or takes something and gives it away, stays still while they stay, and moves once when they go on. It never shows what lies beyond the edge of the scenery. It writes ordinary camera keys, which can be changed afterwards with animate. Use it last: when somebody is directed anew, call it again. Tilt and shake stay as they are.',
    parameters: S.obj({
      scene: SCENE, who: S.list(S.str('Layer name or id of a character, puppet or character set'), 'Only these. By default whoever does something at the time'),
      close: S.one([...CLOSENESS], 'wide shows much of the place, medium the whole figure, close from the head to the waist. Default medium'),
      cuts: S.bool('Cut from view to view instead of moving there, as an edited film does: near for whoever speaks, both when something changes hands, the whole way when somebody walks. Good for talk. Default false'),
      from: S.num('Seconds. By default the whole scene', 0), until: S.num('Seconds', 0), open_wide: S.bool('Begin with a view of the whole place. Default true for a whole scene'),
    }, ['scene']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), fps = p.fps, who = (a.who ?? []).map((n: string) => { const l = findLayer(s, n), called = l.name; return canHold(l) ? l : fail(`"${called}" is no figure. The camera follows characters, puppets and character sets. Aim it at anything else with animate.`); });
      const from = Math.min(s.duration - 1, Math.round((a.from ?? 0) * fps)), to = Math.min(s.duration, a.until != null ? Math.round(a.until * fps) : s.duration); if (to - from < fps / 2) fail('Give it at least half a second.');
      if (!s.layers.some(canHold)) fail('There is nobody in this scene whom the camera could follow.');
      const how = { who, close: a.close as Closeness | undefined, from, to, opens: a.open_wide ?? !from }, r = a.cuts ? cut(p, s, how) : followed(p, s, how); if (!r) return fail('Nobody whom the camera could follow is in the picture then.');
      store.update('Let the camera follow', (d) => { const c = inScene(d, s.id).camera; if (r.cuts) cutTo(c, r.stays, from, to, s.duration); else follow(c, r.stays, from, to); });
      return json({ stays: r.stays.map((q) => ({ from: sec(q.from, fps), until: sec(q.to, fps), on: q.who.length ? q.who : 'the whole place', x: Math.round(q.view.x), y: Math.round(q.view.y), zoom: Math.round(q.view.zoom * 100) / 100 })) });
    },
  }),
];

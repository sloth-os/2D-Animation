import { cut, cutTo } from '../engine/cut.ts';
import { CLOSENESS, follow, followed, type Closeness } from '../engine/follow.ts';
import { pictureOf, type Detail } from '../engine/details.ts';
import { canHold } from '../engine/hold.ts';
import { apply, invert, layerCorners } from '../engine/render.ts';
import { fail, findLayer, findScene, inScene, json, SCENE, sec, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

export const cameraTools: Tool[] = [
  tool({
    name: 'follow_with_camera', title: 'Let the camera follow', description: 'Work out the camera of a scene by itself. It frames whoever moves, speaks, or takes something and gives it away, stays still while they stay, and moves once when they go on. It never shows what lies beyond the edge of the scenery. It writes ordinary camera keys, which can be changed afterwards with animate. Use it last: when somebody is directed anew, call it again. Tilt and shake stay as they are.',
    parameters: S.obj({
      scene: SCENE, who: S.list(S.str('Layer name or id of a character, puppet or character set'), 'Only these. By default whoever does something at the time'),
      close: S.one([...CLOSENESS], 'wide shows much of the place, medium the whole figure, close from the head to the waist. Default medium'),
      cuts: S.bool('Cut from view to view instead of moving there, as an edited film does: near for whoever speaks, both when something changes hands, the whole way when somebody walks. Good for talk. Default false'),
      details: S.bool('When it cuts: also look at the things that the lines speak of, such as a cake or a window. Objects go by their layer’s name, and what is painted into a picture by the names from name_details. Default true'),
      from: S.num('Seconds. By default the whole scene', 0), until: S.num('Seconds', 0), open_wide: S.bool('Begin with a view of the whole place. Default true for a whole scene'),
    }, ['scene']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), fps = p.fps, who = (a.who ?? []).map((n: string) => { const l = findLayer(s, n), called = l.name; return canHold(l) ? l : fail(`"${called}" is no figure. The camera follows characters, puppets and character sets. Aim it at anything else with animate.`); });
      const from = Math.min(s.duration - 1, Math.round((a.from ?? 0) * fps)), to = Math.min(s.duration, a.until != null ? Math.round(a.until * fps) : s.duration); if (to - from < fps / 2) fail('Give it at least half a second.');
      if (!s.layers.some(canHold)) fail('There is nobody in this scene whom the camera could follow.');
      const how = { who, close: a.close as Closeness | undefined, from, to, opens: a.open_wide ?? !from }, r = a.cuts ? cut(p, s, { ...how, details: a.details ?? true }) : followed(p, s, how); if (!r) return fail('Nobody whom the camera could follow is in the picture then.');
      store.update('Let the camera follow', (d) => { const c = inScene(d, s.id).camera; if (r.cuts) cutTo(c, r.stays, from, to, s.duration); else follow(c, r.stays, from, to); });
      return json({ stays: r.stays.map((q) => ({ from: sec(q.from, fps), until: sec(q.to, fps), on: q.who.length ? q.who : 'the whole place', x: Math.round(q.view.x), y: Math.round(q.view.y), zoom: Math.round(q.view.zoom * 100) / 100 })) });
    },
  }),
  tool({
    name: 'name_details', title: 'Name what is in a picture', description: 'Say what is painted into a placed picture and where: a window, a door, a tree. follow_with_camera then shows it when a line speaks of it. The names belong to the picture, so they count in every scene that shows it. Look at the scene first, and give each box as it lies in that picture of the scene, in pixels of the film. A name that is there already gets the new box.',
    parameters: S.obj({
      scene: SCENE, layer: S.str('Layer name or id of the picture'), at: S.num('The time of the picture you looked at, in seconds. Default 0', 0),
      details: S.list(S.obj({ name: S.str('What the lines call it. Several names are parted by commas: "Window, Light"'), x: S.num('Its middle'), y: S.num('Its middle'), width: S.num(undefined, 1), height: S.num(undefined, 1) }, ['name', 'x', 'y', 'width', 'height'])),
      forget: S.list(S.str(), 'Names to take away'),
    }, ['scene', 'layer']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), l = findLayer(s, a.layer), asset = pictureOf(p, l), f = Math.min(s.duration - 1, Math.round((a.at ?? 0) * p.fps)); if (!asset) return fail(`"${l.name}" is no picture. An object of its own goes by its layer's name.`);
      const c = layerCorners(p, s, l, f); if (!c) return fail(`"${l.name}" is not to be seen then.`); const [o, r, , b] = c, back = invert([r[0] - o[0], r[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]]), first = (n: string) => n.split(',')[0].trim().toLowerCase(), round = (v: number) => Math.round(v * 1000) / 1000;
      const fresh = (a.details ?? []).map((d: { name: string; x: number; y: number; width: number; height: number }) => {
        const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => apply(back, d.x + (u * d.width) / 2, d.y + (v * d.height) / 2)), x = Math.max(0, Math.min(...q.map((t) => t[0]))), y = Math.max(0, Math.min(...q.map((t) => t[1]))), width = Math.min(1, Math.max(...q.map((t) => t[0]))) - x, height = Math.min(1, Math.max(...q.map((t) => t[1]))) - y;
        if (!d.name.trim() || width < 0.002 || height < 0.002) fail(`"${d.name}" does not lie on that picture.`); return { name: d.name.trim(), x: round(x), y: round(y), width: round(width), height: round(height) };
      }), gone = new Set([...fresh.map((d: Detail) => first(d.name)), ...(a.forget ?? []).map(first)]), details = [...(asset.details ?? []).filter((d) => !gone.has(first(d.name))), ...fresh]; if (details.length > 60) fail('Sixty details for a picture are the most.');
      store.update('Name details', (d) => { const x = d.assets.find((q) => q.id === asset.id)!; if (details.length) x.details = details; else delete x.details; });
      return json({ picture: asset.name, details });
    },
  }),
];

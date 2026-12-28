import { cut, cutTo } from '../engine/cut.ts';
import { CLOSENESS, follow, followed, type Closeness } from '../engine/follow.ts';
import { pictureOf, type Detail } from '../engine/details.ts';
import { canHold } from '../engine/hold.ts';
import { apply, invert, layerCorners } from '../engine/render.ts';
import { fail, findLayer, findScene, inScene, json, SCENE, sec, tool, type Tool } from './film-tools.ts';
import { ruled, wanted } from '../review/find.ts';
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
    name: 'look_at_picture', title: 'Look at a picture with a ruler', readOnly: true, description: 'See a placed picture alone and as it was painted, with a ruler on it, and the lines that are spoken before it. Use it to find what the lines speak of, such as a window or a door, and give the places to name_details. Look again at a part to see where something small ends.',
    parameters: S.obj({ scene: SCENE, layer: S.str('Layer name or id of the picture'), part: S.list(S.num(), 'Only this part, enlarged: left, top, right, bottom on the ruler of the whole picture', 4) }, ['scene', 'layer']),
    run: async (a, { store, sight }) => {
      const p = store.project, l = findLayer(findScene(p, a.scene), a.layer), asset = pictureOf(p, l), seen = asset?.kind === 'image' ? sight?.image(asset.id) : null; if (!sight) return fail('Pictures cannot be drawn here.'); if (!asset || !seen) return fail(`"${l.name}" is no picture that can be looked at.`);
      const long = Math.max(seen.width, seen.height) / 1000, [x0, y0, x1, y1] = a.part ?? [0, 0, 1000, 1000], u = (v: number, size: number) => Math.min(1, Math.max(0, (v * long) / size)), part = { l: u(x0, seen.width), t: u(y0, seen.height), r: u(x1, seen.width), b: u(y1, seen.height) }; if (part.r - part.l < 0.01 || part.b - part.t < 0.01) return fail('This part does not lie on the picture.');
      const sheet = await ruled(sight.kit, seen, part), { lines, own } = wanted(p, asset.id), whole = !a.part, step = Math.max((part.r - part.l) * seen.width, (part.b - part.t) * seen.height) / long / 1000;
      return { text: [`"${asset.name}" on a sheet of 1000 by 1000, with a ruler from 0 to 1000 to the right and down. The picture ends at ${Math.round(sheet.right)}, ${Math.round(sheet.bottom)}.`, ...(whole ? [] : [`This is a part. A place (x, y) on it is (${Math.round((part.l * seen.width) / long)} + ${step.toFixed(3)} x, ${Math.round((part.t * seen.height) / long)} + ${step.toFixed(3)} y) on the ruler of the whole picture.`]), `Named already: ${asset.details?.map((d) => d.name).join('; ') || 'nothing'}.`, ...(lines.length ? ['Lines spoken before it:', ...lines.slice(0, 40).map((q) => `- ${JSON.stringify(q)}`), `Name what they speak of with name_details, in the words of the lines, closely framed. Leave out who or what is a layer of its own: ${own.join(', ') || 'nothing'}.`] : ['No line is spoken before it yet.'])].join('\n'), images: [sheet.picture] };
    },
  }),
  tool({
    name: 'name_details', title: 'Name what is in a picture', description: 'Say what is painted into a placed picture and where: a window, a door, a tree. follow_with_camera then shows it when a line speaks of it. The names belong to the picture, so they count in every scene that shows it. Look at the picture first with look_at_picture, and give each box as it reads on its ruler. A box can also be given by its middle and size, as it lies in the scene, in pixels of the film. A name that is there already gets the new box.',
    parameters: S.obj({
      scene: SCENE, layer: S.str('Layer name or id of the picture'), at: S.num('For a box in pixels of the film: the time of the picture you looked at, in seconds. Default 0', 0),
      details: S.list(S.obj({ name: S.str('What the lines call it. Several names are parted by commas: "Window, Light"'), box: S.list(S.num(), 'left, top, right, bottom on the ruler of look_at_picture for the whole picture, 0 to 1000', 4), x: S.num('Or its middle in the scene'), y: S.num('Its middle in the scene'), width: S.num(undefined, 1), height: S.num(undefined, 1) }, ['name'])),
      forget: S.list(S.str(), 'Names to take away'),
    }, ['scene', 'layer']),
    run: (a, { store }) => {
      const p = store.project, s = findScene(p, a.scene), l = findLayer(s, a.layer), asset = pictureOf(p, l), f = Math.min(s.duration - 1, Math.round((a.at ?? 0) * p.fps)); if (!asset) return fail(`"${l.name}" is no picture. An object of its own goes by its layer's name.`);
      const c = layerCorners(p, s, l, f); if (!c && (a.details ?? []).some((d: { box?: number[] }) => !d.box)) return fail(`"${l.name}" is not to be seen then.`); const [o, r, , b] = c ?? [[0, 0], [1, 0], [1, 1], [0, 1]], W = asset.width ?? 1, H = asset.height ?? 1, long = Math.max(W, H) / 1000, back = invert([r[0] - o[0], r[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]]), first = (n: string) => n.split(',')[0].trim().toLowerCase(), round = (v: number) => Math.round(v * 1000) / 1000;
      const fresh = (a.details ?? []).map((d: { name: string; box?: number[]; x?: number; y?: number; width?: number; height?: number }) => {
        if (!d.box && [d.x, d.y, d.width, d.height].some((v) => v === undefined)) fail(`Say where "${d.name}" is: with box, or with x, y, width and height.`);
        const { x: mx = 0, y: my = 0, width: mw = 0, height: mh = 0 } = d, q = d.box ? [[(d.box[0] * long) / W, (d.box[1] * long) / H], [(d.box[2] * long) / W, (d.box[3] * long) / H]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => apply(back, mx + (u * mw) / 2, my + (v * mh) / 2)), x = Math.max(0, Math.min(...q.map((t) => t[0]))), y = Math.max(0, Math.min(...q.map((t) => t[1]))), width = Math.min(1, Math.max(...q.map((t) => t[0]))) - x, height = Math.min(1, Math.max(...q.map((t) => t[1]))) - y;
        if (!d.name.trim() || width < 0.002 || height < 0.002) fail(`"${d.name}" does not lie on that picture.`); return { name: d.name.trim(), x: round(x), y: round(y), width: round(width), height: round(height) };
      }), gone = new Set([...fresh.map((d: Detail) => first(d.name)), ...(a.forget ?? []).map(first)]), details = [...(asset.details ?? []).filter((d) => !gone.has(first(d.name))), ...fresh]; if (details.length > 60) fail('Sixty details for a picture are the most.');
      store.update('Name details', (d) => { const x = d.assets.find((q) => q.id === asset.id)!; if (details.length) x.details = details; else delete x.details; });
      return json({ picture: asset.name, details });
    },
  }),
];

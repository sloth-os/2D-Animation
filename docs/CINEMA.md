# A film camera for drawn films

In a drawn film a moving camera is dear. When it goes round somebody, every picture of them has to be drawn anew, and so has the place behind them. That is why so many drawn scenes are filmed from one spot, and why the great shots that are not took months.

Here the camera lives in real depth, and what it sees is drawn: ink lines, flat colour, and backgrounds that are paintings. It zooms, focuses, flies, shakes in a hand and whips from shot to shot, and no picture of it costs anything.

![Six pictures from Five Lessons: a hall with two people, a street at dusk seen from above, somebody behind a sharp face in a forest, a kick in the air in front of a pine, a duel before a huge moon, and two people who walk into a sunrise](cinema.webp)

*Five Lessons* ([films/lessons](../films/lessons)) is a film of 78 seconds. Its five backgrounds are five paintings, asked for once each, for $0.23 together. Everything else, the 27 shots, the people, the titles and the music, was worked out by the studio. Open it under **Films** to see how each shot is made, and change it.

```bash
node films/lessons/film.ts --render lessons.mp4
```

## What the camera can do

| | |
|---|---|
| Frame | Say how large they are, from *distant* to *only the eyes*, and where: in the middle, on a third with room before the face, or anywhere. When two share a shot, both heads stay in it |
| Lenses | 8 to 400 mm. Zooms, and dolly zooms in which somebody stays as large while the place swells or shrinks behind them |
| Focus | Who is sharp, how open the lens is, and to whom the focus wanders, when and how fast. Ink and paint blur by their distance |
| Glass | Wide lenses that bow lines, and blur in whatever rushes past, but not in what the camera runs along with |
| Move | Orbit, circle, push, rise, lean, wait and take time, at five paces. Or fly past any number of places, in the scene or alongside somebody |
| Hold | On a stand, barely moving, in a hand, on a shoulder, by somebody who runs, or on a drone. The same shake every time the film is made |
| Be somebody | Through a fighter's eyes, strapped to their chest, or behind their fist |
| Cut | Cuts, glides, and whip pans that smear one picture into the next |
| Keep out of trouble | It steps aside for pillars and people, keeps to one side of a talk or a fight, and stands further back before anybody is cut off |

## A director

Pick a style and the whole scene is shot: *classic*, *handheld*, *kinetic*, *epic*, *one take* or *suspense*. It knows who does what and when, so it cuts on blows, holds on faces, and goes round people when time slows. Ask for another version, change single shots, or shoot only a part.

It also looks at shots that you made. It says when somebody leaves the picture or is hidden, when a cut jumps over the line between two people or looks like a mistake, when a shot is too short to be read, when the focus lies on nobody, and when the camera stands in a wall.

## Fly into a painting

One painted background becomes a place. Say where its horizon lies, and for a room or a street where its far end is. Then people stand in it, throw shadows on it and take on its light, and the camera walks in, turns round and looks back.

- **Cut out** what stands by itself. People walk behind a tree and before it. Draw a line loosely round it, and its real edge is found, with the sky between its branches. What it hid is painted in from pieces of the painting itself: clouds go on as clouds, and planks as planks. No model is asked for it.
- **The sky** and the hills in it stay far away while the camera flies down a street or round a terrace. A moon that is cut out is one moon, wherever the camera turns.
- From where the painter stood, everything looks exactly as it was painted.

In the editor: **Place**, **In a painting**, then **Draw on the painting**.

## Hold it yourself

**Shots**, **Hold the camera yourself** opens a quick view of the scene. Walk with the keys, look with the mouse or by turning a phone, record, and the shot is in the film, drawn. On the **map from above** you see everybody, their ways and what the camera sees, and drag the camera where you want it.

Cameras come in from Blender, Unreal, Maya and others as .glb, and from Nuke and Houdini as .chan, and go out the same way. What went out and came back lay within 2 millimetres.

## For the crew and for scripts

`direct_camera` shoots a scene in a style or judges it, `enter_painting` opens a painting, `exchange_camera` takes cameras in and out, and every shot in `stage_fight` and `change_fight` takes the words above:

```json
{"at": 6, "view": "front", "on": "Mei", "shows": "chest", "lens": 70, "focus": {"on": "Mei", "open": 1.4, "to": "Master", "wait": 1.1, "over": 0.7}}
{"at": 3.4, "view": "front", "on": "Mei", "shows": "chest", "lens": 24, "zoom_to": 95, "dolly_zoom": true, "over": 2.4}
{"at": 0, "view": "free", "held": "drone", "path": [{"after": 0, "at": [0.6, 6.5, 26], "on": "Master"}, {"after": 3, "at": [2, 0.7, 2.6], "on": "Mei"}]}
```

## Beside the leading tools

The others are described from their makers' manuals and were not run here. *Not named* means that the pages read do not speak of it.

| | This studio | Harmony | TVPaint | A 3D program such as Unreal |
|---|---|---|---|---|
| Camera moves over flat layers in depth | Yes | Yes, in X, Y and Z | Yes, place, turn and zoom on flat pictures | Yes |
| Goes round a drawn person without new drawings | Yes, in the action layer | Of 3D models that are brought in | No | Yes, of 3D models |
| Turns one painting into a place | Yes | By hand, layer by layer | By hand | By hand, thrown on models |
| Focus with a lens, on somebody by name | Yes | A blur by distance, set by hand | Not named | Yes, and closer to a real lens |
| Shake of a hand, a shoulder, a drone | Yes | Not named | Not named | Yes |
| Frames people by itself, and keeps them in the picture | Yes | Not named | Not named | Follows and aims; framing with rigs |
| Shoots a whole scene in a style, and judges shots | Yes | Not named | Not named | Not named |
| Several cameras seen side by side, lens and film data of real cameras | No | Several, one at a time | Not named | Yes |
| Used by studios for years | No | Yes | Yes | Yes |

A big studio gets there with people: painters throw paintings on simple 3D shapes and film them with handheld cameras, as was told of *Arcane*. It looks better than this, and it takes a team and weeks. This takes a list of shots.

## What was tested

- 39 automated tests for the camera and the paintings, among all the others.
- By eye: every kind of move, the six styles on a fight and on a quiet scene, and *Five Lessons* at every half second.
- By hand in a browser on the public site: a camera was recorded, moved on the map, and a scene was shot in a style. A horizon was moved and a piece cut out of a painting. Five Lessons played at 8 to 13 pictures a second there, and more slowly the first time round than the second.
- A picture of 960 dots across takes about a second in a 3D place. Lens effects add 0.1 to 0.9 seconds. Painted places are quicker, but a painting with trees cut out needs two or three seconds when it is first opened.

## What is missing

- No studio has used it. The film here is ours.
- **All of this is in the action layer.** Scenes of flat puppets have [the camera that follows](CAMERA.md), which does not go round anybody.
- **A painting has one side.** What the painter did not see is the painting again, mirrored. It is good for a turn in the air and for soft backgrounds. For a long look back, ask for a second painting.
- The wrinkles of a face and the folds of a coat are simpler than an animator's, and in a very near shot that shows.
- Blur in motion is made of copies laid over each other. At the edge of a large body that crosses the picture you can see them.
- One camera is seen at a time, and there is no list of real cameras and lenses.

Sources, read in December 2026: the manuals of [Harmony](https://docs.toonboom.com), [TVPaint](https://doc.tvpaint.com) and [Unreal Engine](https://dev.epicgames.com); [Anime News Network](https://www.animenewsnetwork.com) on why camera moves are rare in drawn series; [RedShark News](https://www.redsharknews.com) on *Arcane*.

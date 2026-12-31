# Physics

Things fall, roll, swing, float, break and burn by themselves, and the studio draws and sounds them. You place things and say how it should end.

![A kicked wall, a limp fall, a pendulum wave, a ball that plays a melody, a tank, two double pendulums with graphs, a race, breaking glass and a blast](physics.webp)

All of these pictures are from [One Push](../films/push/film.ts), a film of 65 seconds. Open it under **Films**.

## Use it

Under **Add**, **Physics**, choose a ready scene, or start with a few things and place them by hand. There are 16: Newton's cradle, a wrecking ball, a tank, dominoes, pendulums, a double pendulum, breaking glass, a blast, jelly, a glass that is filled, an hourglass, a volcano, a marble race, a bell curve, a car on rough ground, and planets. Everything can be changed afterwards.

- **Things** are balls, boxes, rods, gears, lines and outlines of any shape, made of one of 14 materials. A material sets the weight, the bounce, the grip, the colour, the sound and how easily it breaks.
- **What holds them** is a pin, rod, rope, spring, slide, wheel, pulley or gear, with or without a motor and with a load at which it tears.
- **Water, honey, sand, snow and jelly** push solid things and are pushed by them.
- **What happens** is let go, pushed, blown up, magnets on or off, time slowed down, at the second you say or when two things meet.

To let a title fall, select it and press **Let the layer fall**. Each letter falls by its true outline, so an O rolls.

## Say how it ends

A race is worth watching when number 4 wins, and a die when it shows six. On the page **Ending**, choose who gets there first or last, what comes to rest where, what the die shows, or what hits or misses what. The studio tries the scene again and again with things a few millimetres apart, and keeps the first try that ends so. Nothing is steered on the way.

`physics_music` builds a run in which one ball, let go once, plays a melody. Five old melodies are there, and you can write your own notes. In the tests every bounce falls within 13 thousandths of a second of its note.

## Fighters and physics

A figure from **Action in depth** pushes physics with every limb: a kick goes through a wall. **Goes limp** hands a body over to physics when it is hit. It falls over crates and takes them along. The fall is kept as a recorded movement of that figure, so the film can go on from there.

## For science films

Arrows for speed and force, bars for energy, paths, names, a grid of metres, a clock, and graphs of height, speed, turn, energy, force or place against time. The looks **Blueprint** and **Chalk** suit them.

## Take it further

- **Turn into keys**, on the page **Look**, writes the movement of letters, balls and boxes as ordinary keys, to change by hand.
- **Save the script** writes a file for After Effects. There choose File, Scripts, Run Script File. Every thing, piece, letter, rope and jelly becomes a shape layer with keys, under one that carries the camera. For a whole film: `node server/main.ts after-effects FILE.2dfilm DIR`, and a delivery to an editing room holds these files as well.
- Water, sand, smoke and fire are not in that file. Deliver them as a see-through ProRes 4444 film.

## For tools and scripts

```json
{"tool": "stage_physics", "scene": 1, "ready": "race"}
{"tool": "physics_ending", "scene": 1, "wish": "first", "who": "m4", "goal": [-0.4, 2.8], "goal_size": [1.9, 0.75]}
{"tool": "layers_to_physics", "scene": 2, "layers": ["Title"], "at": 2}
{"tool": "figures_meet_physics", "scene": 3, "limp": [{"who": "Master", "at": 1.6, "push": [4.8, -2]}]}
{"tool": "physics_music", "scene": 4, "melody": "mountain"}
```

`change_physics` changes anything in a layer, `get_physics` tells what happens in it and when, and `physics_to_keys` writes keys.

## How it works

- **Solid things** are solved in small steps with soft contacts, so that piles stand and a heavy weight hangs from a light chain. A chain with a weight 266 times that of a link keeps its length.
- **Water, sand, snow and jelly** are particles that share a grid with the solid things. A pool is filled as it lies at rest.
- **Breaking** cuts a thing round the place where it was hit, and every piece goes on as a solid thing.
- **Smoke and fire** are worked out on a grid, and drawn as flat shapes with an outline.
- **The same everywhere.** The engine uses only arithmetic that is exact on every computer, so a film looks the same at home and on a server.
- **Checks.** The tests hold it against the formulas for bounces, slopes, swings and falls. Water lifts a box by 0.97 to 1.01 of the weight of the water it pushes away.

## Next to other tools

Read on their own pages in December 2026. "Not named" means that the pages we read do not speak of it.

| | This studio | Newton 4, $249.99 | Cavalry |
| --- | --- | --- | --- |
| Solid things | Yes | Yes | Yes |
| What holds them together | Nine kinds | Seven kinds | Yes |
| Soft bodies | Yes | By joining layers | Yes |
| Water | Drops that splash, pour and carry things | Lift and drag, without drops | Not named |
| Honey, sand, snow | Yes | Not named | Not named |
| Things that break | Yes | Not named | Not named |
| Blasts | With fire and smoke | Yes | Not named |
| Something starts when two things meet | Yes | Yes | Yes |
| Choose the ending | Yes | Not named | Not named |
| Sound of every hit | Yes | Not named | Not named |
| Figures that go limp and stay editable | Yes | Not named | Not named |
| Movement as keys | Yes | Yes | Not named; kept in a cache |
| In After Effects | By a script | At home there | Not named |

Pages read: [Newton](https://aescripts.com/newton/), [its questions and answers](https://aescripts.com/knowledgebase/index/view/faq/newton-frequently-asked-questions), and [Cavalry's Forge Dynamics](https://cavalry.studio/docs/nodes/shapes/forge-dynamics/forge-dynamics-shape/).

## Where it falls short

- **It is flat.** Things move in two dimensions. For water in depth and at the scale of a feature film, Houdini is the tool.
- **The After Effects script has not been run in After Effects.** We have no copy. A stand-in that knows the same names runs it in the tests, and the pictures match ours to within half a dot.
- **Water is coarse.** What weighs almost as much as water, such as ice, rises slowly. More fineness helps and takes longer.
- **It is worked out before it plays.** A wrecking ball took about three seconds in a browser, eight seconds of a tank about 13. After that it is kept.
- **Only fighters of an action layer go limp.** Flat characters and cut-out puppets do not.
- **Outlines are taken once,** when a layer is let go. A thing that changes its shape on the way keeps the outline it had.

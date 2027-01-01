# Painted places, powers, things in hands and gestures

![Twelve pictures from Special Delivery](stage.webp)

An action scene in a feature film needs more than people who fight. It needs a place that the camera can race through, effects that somebody commands, and things that are worth fighting for. All of it is drawn here for every picture, from any side, and none of it needs a video model.

## A place made of painted pieces

One painting is the background, see **In a painting** on the **Place** page. Before it stand pieces that were painted alone and cut out, each at its own distance. When the camera moves, near ones rush past and far ones hardly move.

- **A strip goes on without an end.** One painting of a row of houses is a whole town. Every other one is mirrored, so the joints do not show.
- **Two leaning strips are a roof.** One painting of tiles, leaning 40 degrees towards us and once more away from us, is a whole roof that the camera can fly over, round and under. It begins and ends where you say.
- **One stem is a forest.** A painting of bamboo that fills its picture from edge to edge can stand on top of itself and becomes as tall as a tree. Spread 150 of them out, and a camera runs through the wood.
- **Air** lies over whatever is far away, in any colour, and the lower edge of a piece can fade into it.

With the tools it is `enter_painting` with `pieces`. By hand it is **Place**, **Painted pieces in it**.

## Roofs, steps and slopes

Say where the ground is higher, and people run, land and fall on it. **Running jump** and **Somersault out of a run** take them over a gap without stopping, and the camera goes up and down with the roofs. By hand it is **Place**, **Roofs, steps and slopes**; with the tools it is `heights` in the setting of `stage_fight` and `change_fight`.

## Fire, water, light and paper birds

Thirteen kinds: fire, water, smoke, ink, light, lightning, wind, stone, paper birds, leaves, petals, snow and sparks. Nine ways they come: a bolt, a steady jet, a burst, round somebody, up from the ground, along the ground, a wheel before them, behind a hand or foot, or everywhere in the air. They are flat shapes with clean edges, drawn anew every second picture like effects in a hand drawn film. They go behind and before people, fire and light shine on them, and each brings its sound.

It is on the page **Powers and things**, and the tool is `command_powers`.

## Shade and a bright edge

People of this kind have a second, darker flat colour on the side away from the light, and the hair throws its shape on the forehead. Robes have it beside every fold. Both follow the light of the scene, so they go round as the camera does, and with the light behind somebody the shade grows wide. A thin bright edge stands for a low sun, leaves or lamps behind them. By hand it is **Shade** under the look of a person; with the tools it is `shade`, `edge_light` and `edge_strength` in `drawn`.

## Things in hands

Twelve things: a parcel, a letter, a cake, a cup, a lantern, an umbrella, a book, a ball, a basket, bread, a flower and a fan. Say who has it from which second on. Arms hold it by themselves, in one hand, in both, on the back or on the head. With `flies` it is thrown and caught at that second. The tool is `give_things`.

## Gestures for the quiet scenes

Most of a film is not a fight. Sixteen gestures say with the body what a face alone cannot: wave, point, bow, cheer, laugh aloud, shrug, stamp a foot, look round, stretch, let the shoulders hang, hands on the hips, cross the arms, hold out both hands, reach up, sit on the ground, and sit on an edge with the legs hanging. They are beats like any other. Whoever waves goes on looking where they look, and stands quietly afterwards.

## The film that tests it

*Special Delivery* is a film of one minute and 48 seconds: a post girl, somebody who runs on the roofs, and a parcel. Six scenes, 43 shots, a chase over four roofs and a fight in a bamboo forest. Fifteen paintings and nineteen spoken lines were bought once, for $1.38 together. Everything that moves was drawn by the studio, and the music is played by arithmetic. `films/parcel` holds all of it: `play.ts` says what happens, second by second.

## What was tested

Every kind of effect in every form is drawn, ends again and is the same each time. Things come into hands, and what is thrown flies higher than both hands. A piece hides who is behind it and not who is before it. Feet stand on the roof after a jump. A roof leans, ends where it should, and fades. Shade lies away from the light, and changes sides when the camera goes to the other side.

## What is missing

- A strip is flat. A camera that goes close along a row of houses sees that they have no sides.
- People do not climb, swing from a rope or hang on an edge yet.
- People throw no shade on each other, nor an arm on the chest behind it.
- Effects do not push people or things. For that, use [physics](PHYSICS.md).
- Two people do not hold one thing together, and do not pull at it.

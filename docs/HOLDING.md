# Hands that hold things

A figure takes a mug from a table, carries it across the room and hands it to somebody who drinks from it. No drawing is made for that: the arm finds its way by itself.

![A lantern, a mug and a present, in the hands of Sammy and Roise](holding.webp)

## In short

- **Any layer can be held:** a drawn object, a picture, a drawing, a shape, even another figure.
- **Any figure with a skeleton can hold it:** a [character set](SETS.md), or a [single drawing that was brought to life](RIGGING.md). The ready-made characters of the library cannot yet.
- **It costs nothing.** [The test film](../films/cast/hands.ts) shows a lantern, a mug and a present in three scenes, 35 seconds long, and bought no drawing.
- **It has to be within reach.** Arms give a little, but a figure does not bend down or step closer by itself. The studio says how many pixels are missing.

## Use it

In the editor, select the object. Under **In a hand** on the right, pick who holds it, with which hand and how, **from the playhead on**. Go to a later moment and pick somebody else, or nobody. Drag the object on the stage to hold it at another place.

For tools and scripts, each cue says who has it from that moment on:

```json
{"tool": "add_prop", "scene": 1, "kind": "mug", "name": "Mug", "x": 1500, "y": 655}
{"tool": "hold_object", "scene": 1, "layer": "Mug", "cues": [{"at": 1.4, "by": "Sammy"}, {"at": 5.9, "by": "Roise"}, {"at": 7.6, "by": "Roise", "way": "mouth"}, {"at": 9, "by": "nobody", "to_x": 700, "to_y": 800}]}
```

| `way` | Where it is kept |
| --- | --- |
| `low` | Hangs down, and goes along with the arm in a walk |
| `front` | Before the body |
| `out` | Held out to somebody |
| `high` | Raised |
| `mouth` | At the mouth, with its rim leaning to it |

`hand` is `left`, `right` or `both`. Without it, the free hand that is nearest to us is taken. `turns` says what the object does in the hand: `level` like a cup, `swing` like a lantern, or `hand` like a stick. The lantern, the mug, the candy cane, the present, the balloon and other objects of the library know this already.

## How it works

Read [hold.ts](../src/engine/hold.ts).

- **The object keeps its own place** in the scene. That is where it lies before it is taken and after it is put down.
- **A hold is a list of moments.** The hand starts on its way before each of them and settles after it, for `takes` seconds.
- **The arm is worked out backwards**, from where the hand has to be to the elbow. The elbow hangs, as elbows do.
- **Two hands meet halfway** between the shoulders, nearer to the one with the shorter arm.
- **The object is drawn between the parts of the figure:** before the body and behind the fingers, and behind the body when the figure turns away.
- **The other arm goes on acting.** Who carries a mug on the right waves with the left.

## Where it falls short

- **No bending down.** What lies on the ground is out of reach of a standing figure. Put it on a table, or let it start in the hand.
- **The fingers do not close round it.** A set shows a fist or a flat hand before it, and a single drawing its own hand.
- **Raised with both hands**, a large thing covers the face of a figure with short arms, such as Roise.
- **On a single drawing**, a raised arm tears at the edges, as it does without anything in it.
- **It saves little on the Christmas film.** Of its 43 parts, a set could already play 8. With holding there is about one more, the glass lantern in both paws. What it brings is new scenes.

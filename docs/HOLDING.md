# Hands that hold things

A figure takes a mug from a table, carries it across the room and hands it to somebody who drinks from it. No drawing is made for that: the arm finds its way by itself.

![A lantern, a mug and a present, in the hands of Sammy and Roise](holding.webp)

## In short

- **Any layer can be held:** a drawn object, a picture, a drawing, a shape, even another figure.
- **Everybody can hold it:** the ready-made characters of the library, a [character set](SETS.md), or a [single drawing that was brought to life](RIGGING.md). They also pass things to each other.
- **They bend down** for what lies on the ground, and stand up again with it. **Ready-made animals** on four legs, and the rooster, take things in the mouth and lower their heads for them.
- **It costs nothing.** [One film](../films/cast/hands.ts) shows Sammy and Roise with a lantern, a mug and a present, [another](../films/cast/ground.ts) shows them pick things up from the ground, and [a third](../scripts/make-hold.ts) shows the ready-made characters. None of them bought a drawing.
- **They walk up to it by themselves.** Say that the one who takes it comes, or that the one who has it brings it. Without that, everybody stays where they are, and the studio says how many pixels are missing.
- **Nobody has to be placed for it.** In [this film](../films/cast/fetch.ts) the script only says who takes what and when.

![Roise lifts a present out of the snow, Sammy picks up a candy cane, and puts a present down under the tree](holding-ground.webp)

![A dog brings a candy cane, a mug is handed on, and a boy lifts a present out of the snow](holding-cast.webp)

![Sammy fetches a mug from the bench and brings it to Roise](holding-fetch.webp)

## Use it

In the editor, select the object. Under **In a hand** on the right, pick who holds it, with which hand and how, **from the playhead on**. Go to a later moment and pick somebody else, or nobody. Drag the object on the stage to hold it at another place. When somebody is too far away, press **Let … walk there**.

For tools and scripts, each cue says who has it from that moment on:

```json
{"tool": "add_prop", "scene": 1, "kind": "mug", "name": "Mug", "x": 1500, "y": 655}
{"tool": "hold_object", "scene": 1, "layer": "Mug", "cues": [{"at": 1.4, "by": "Sammy"}, {"at": 5.9, "by": "Roise"}, {"at": 7.6, "by": "Roise", "way": "mouth"}, {"at": 9, "by": "nobody", "to_x": 700, "to_y": 800}]}
```

With `walks`, a cue lets a figure go there first. `taker` is the one who takes the object. `giver` is the one who has it, and who brings it to somebody or to the place where it is put down:

```json
{"tool": "hold_object", "scene": 1, "layer": "Mug", "cues": [{"at": 3.4, "by": "Sammy", "walks": "taker"}, {"at": 7.6, "by": "Roise", "walks": "giver"}]}
```

| `way` | Where it is kept |
| --- | --- |
| `low` | Hangs down, and goes along with the arm in a walk |
| `front` | Before the body |
| `out` | Held out to somebody |
| `high` | Raised |
| `mouth` | At the mouth, with its rim leaning to it |

`hand` is `left`, `right` or `both`. An animal that uses its mouth has no choice. Without it, the free hand that is nearest to us is taken. `turns` says what the object does in the hand: `level` like a cup, `swing` like a lantern, or `hand` like a stick. The lantern, the mug, the candy cane, the present, the balloon and other objects of the library know this already.

## How it works

Read [hold.ts](../src/engine/hold.ts), and [go.ts](../src/engine/go.ts) for the way there.

- **The object keeps its own place** in the scene. That is where it lies before it is taken and after it is put down.
- **A hold is a list of moments.** The hand starts on its way before each of them and settles after it, for `takes` seconds.
- **The arm is worked out backwards**, from where the hand has to be to the elbow. The elbow hangs, as elbows do.
- **Two hands meet halfway** between the shoulders, nearer to the one with the shorter arm.
- **A figure bends as little as will do.** Its knees and back share the way down, and it stands up again with the object. An animal stretches its neck.
- **A drawn body is squeezed, not cut.** The hips of a figure with a skeleton sink, its trunk leans at the waist, and its head looks at the object. What would go through the ground, such as the hem of a long coat, gathers above it.
- **The object is drawn between the parts of the figure:** before the body and behind the fingers, and behind the body when the figure turns away.
- **The place to stand is found by trying.** The studio lets the figure stand at 16 distances and measures how far it has to bend and what its arms still miss. Of the places from which it reaches, it takes one that is neither too close nor at the full length of the arms.
- **A figure leaves as late as it can**, and never before its last way or its last hold is over. It walks if there is time. If not, it hurries, and then runs. If even that is too slow, it takes the object later, what follows waits, and the studio says so.
- **The walk is an ordinary one.** Its keys, steps and turns can be moved and changed by hand afterwards.
- **The other arm goes on acting.** Who carries a mug on the right waves with the left.

## Where it falls short

- **The way is a straight line.** A figure walks past others and through furniture that stands between it and the object, and it does not go up or down the picture. A shade that was drawn under its feet does not follow by itself. The camera does, when you [ask it to](CAMERA.md).
- **A drawn figure squats more than it kneels.** Its legs get shorter and wider, and no knee touches the ground. Small creases can show at the collar.
- **Ready-made characters are seen from one side.** What the far hand holds low is hidden by the body, so the near hand is taken unless you say otherwise.
- **The fingers do not close round it.** A set shows a fist or a flat hand before it, and a single drawing its own hand.
- **Raised with both hands**, a large thing covers the face of a figure with short arms, such as Roise.
- **On a single drawing**, a raised arm tears at the edges, as it does without anything in it.
- **It saves little on the Christmas film.** Of its 43 parts, a set could already play 8. With holding there is about one more, the glass lantern in both paws. What it brings is new scenes.
